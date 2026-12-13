const pool = require('../db');
const config = require('../config');
const { WALLET_SCOPE } = require('./scope');
const currencyService = require('./currencyService');
const { reconcileDelta, adjustmentCategoryName } = require('./reconcileMath');
const { badRequest, notFound, forbidden, conflict } = require('../utils/errors');
const { parseId } = require('../utils/ids');
const { todayInVietnam } = require('../utils/dates');
const { parsePagination } = require('../utils/query');

const WALLET_TYPES = ['CASH', 'BANK', 'EWALLET', 'CREDIT', 'SAVINGS', 'OTHER'];
const FEE_CATEGORY = 'Phí giao dịch';

function mapWallet(row) {
    return {
        wallet_id: row.wallet_id,
        user_id: row.user_id,
        name: row.name,
        type: row.type,
        currency: row.currency,
        balance: Number(row.balance || 0),
        is_shared: row.is_shared,
        approval_threshold: Number(row.approval_threshold || 0),
        is_archived: row.is_archived,
        note: row.note,
        member_count: Number(row.member_count || 0),
        // Số khoản chi đang chờ chủ ví duyệt: huy hiệu trên thẻ ví ở app đọc số này.
        pending_approvals: Number(row.pending_approvals || 0),
        my_role: row.my_role || (row.user_id ? 'OWNER' : 'MEMBER'),
        balance_in_base: row.rate_to_vnd ? Number((Number(row.balance) * Number(row.rate_to_vnd)).toFixed(2)) : Number(row.balance || 0),
        created_at: row.created_at
    };
}

/** Mọi người dùng luôn có ít nhất một ví mặc định (ví tiền mặt). */
async function ensureDefaultWallet(userId, currency = config.defaultCurrency, client = null) {
    const db = client || pool;
    const { rows } = await db.query(
        'SELECT wallet_id FROM wallets WHERE user_id = $1 AND is_archived = FALSE ORDER BY wallet_id LIMIT 1',
        [userId]
    );
    if (rows.length > 0) return rows[0].wallet_id;

    const inserted = await db.query(
        `INSERT INTO wallets (user_id, name, type, currency, balance)
         VALUES ($1, $2, 'CASH', $3, 0) RETURNING wallet_id`,
        [userId, 'Ví tiền mặt', currency]
    );
    const walletId = inserted.rows[0].wallet_id;
    await db.query(
        `INSERT INTO wallet_members (wallet_id, user_id, role) VALUES ($1, $2, 'OWNER')
         ON CONFLICT (wallet_id, user_id) DO NOTHING`,
        [walletId, userId]
    );
    return walletId;
}

/** Kiểm tra người dùng có quyền dùng ví; trả về bản ghi ví kèm vai trò. */
async function assertWalletAccess(userId, walletId, { ownerOnly = false } = {}) {
    const id = parseId(walletId);
    if (!id) throw badRequest('ID ví không hợp lệ');

    const { rows } = await pool.query(
        `SELECT w.*, COALESCE(m.role, CASE WHEN w.user_id = $1 THEN 'OWNER' END) AS my_role
         FROM wallets w
         LEFT JOIN wallet_members m ON m.wallet_id = w.wallet_id AND m.user_id = $1
         WHERE w.wallet_id = $2 AND (w.user_id = $1 OR m.user_id IS NOT NULL)`,
        [userId, id]
    );
    if (rows.length === 0) throw notFound('Không tìm thấy ví hoặc bạn không có quyền truy cập');

    const wallet = rows[0];
    if (ownerOnly && wallet.user_id !== userId) throw forbidden('Chỉ chủ ví mới thực hiện được thao tác này');
    return wallet;
}

async function listWallets(userId, query = {}) {
    const includeArchived = String(query.include_archived || '') === 'true';
    const where = includeArchived ? WALLET_SCOPE : `${WALLET_SCOPE} AND w.is_archived = FALSE`;

    const { rows } = await pool.query(
        `SELECT w.*,
                COALESCE((SELECT role FROM wallet_members m WHERE m.wallet_id = w.wallet_id AND m.user_id = $1), 'MEMBER') AS my_role,
                (SELECT COUNT(*)::int FROM wallet_members m WHERE m.wallet_id = w.wallet_id) AS member_count,
                -- Chỉ chủ ví mới duyệt được khoản chi nên thành viên luôn thấy 0.
                (SELECT COUNT(*)::int FROM expense_approval_requests r
                  WHERE r.wallet_id = w.wallet_id AND r.status = 'PENDING'
                    AND w.user_id = $1) AS pending_approvals,
                c.rate_to_vnd
         FROM wallets w
         LEFT JOIN currencies c ON c.code = w.currency
         WHERE ${where}
         ORDER BY w.is_archived, w.wallet_id`,
        [userId]
    );

    const wallets = rows.map(mapWallet);
    const rates = await currencyService.rateMap();
    const totalInBase = wallets.reduce(
        (sum, wallet) => sum + currencyService.toBase(wallet.balance, wallet.currency, rates),
        0
    );

    return {
        wallets,
        total_balance: Number(totalInBase.toFixed(2)),
        base_currency: config.defaultCurrency,
        active_wallet_id: wallets.find((wallet) => !wallet.is_archived) ? wallets.find((wallet) => !wallet.is_archived).wallet_id : null
    };
}

async function createWallet(userId, data) {
    const { name, type = 'CASH', currency = config.defaultCurrency, note = null, opening_balance = 0, client_ref = null } = data;
    if (!name) throw badRequest('Tên ví là bắt buộc');
    if (!WALLET_TYPES.includes(String(type).toUpperCase())) throw badRequest('Loại ví không hợp lệ');

    // Idempotent theo client_ref: app offline gửi lại khi có mạng không tạo ví trùng
    if (client_ref) {
        const existing = await pool.query(
            'SELECT * FROM wallets WHERE user_id = $1 AND client_ref = $2',
            [userId, client_ref]
        );
        if (existing.rows.length > 0) {
            return { wallet: mapWallet(existing.rows[0]), duplicated: true };
        }
    }

    const { rows } = await pool.query(
        `INSERT INTO wallets (user_id, name, type, currency, balance, note, client_ref)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
        [userId, name.trim(), String(type).toUpperCase(), String(currency).toUpperCase(), Number(opening_balance) || 0, note, client_ref]
    );
    await pool.query(
        `INSERT INTO wallet_members (wallet_id, user_id, role) VALUES ($1, $2, 'OWNER')
         ON CONFLICT (wallet_id, user_id) DO NOTHING`,
        [rows[0].wallet_id, userId]
    );
    await syncUserBalance(pool, userId);

    return { wallet: mapWallet({ ...rows[0], member_count: 1, my_role: 'OWNER' }) };
}

async function updateWallet(userId, walletId, data) {
    const wallet = await assertWalletAccess(userId, walletId, { ownerOnly: true });
    const fields = [];
    const params = [];

    const push = (column, value) => {
        params.push(value);
        fields.push(`${column} = $${params.length}`);
    };

    if (data.name !== undefined) push('name', String(data.name).trim());
    if (data.type !== undefined) {
        if (!WALLET_TYPES.includes(String(data.type).toUpperCase())) throw badRequest('Loại ví không hợp lệ');
        push('type', String(data.type).toUpperCase());
    }
    if (data.currency !== undefined) push('currency', String(data.currency).toUpperCase());
    if (data.note !== undefined) push('note', data.note);
    if (data.is_archived !== undefined) push('is_archived', data.is_archived === true || String(data.is_archived) === 'true');

    if (fields.length === 0) throw badRequest('Không có thông tin nào để cập nhật');

    params.push(wallet.wallet_id);
    const { rows } = await pool.query(
        `UPDATE wallets SET ${fields.join(', ')}, updated_at = NOW() WHERE wallet_id = $${params.length} RETURNING *`,
        params
    );
    await syncUserBalance(pool, userId);
    return { message: 'Đã cập nhật ví', wallet: mapWallet(rows[0]) };
}

/** Lưu trữ ví (không xoá để giữ lịch sử giao dịch). */
async function archiveWallet(userId, walletId) {
    await assertWalletAccess(userId, walletId, { ownerOnly: true });
    const walletCount = await pool.query(
        'SELECT COUNT(*)::int AS total FROM wallets WHERE user_id = $1 AND is_archived = FALSE',
        [userId]
    );
    if (walletCount.rows[0].total <= 1) throw conflict('Không thể lưu trữ ví cuối cùng, hãy tạo ví khác trước');

    await pool.query('UPDATE wallets SET is_archived = TRUE, updated_at = NOW() WHERE wallet_id = $1', [walletId]);
    await syncUserBalance(pool, userId);
    return { message: 'Đã lưu trữ ví' };
}

/** Xoá ví cùng lịch sử, giao dịch và các bản ghi liên quan không thể khôi phục. */
async function deleteWalletAndHistory(userId, walletId) {
    const wallet = await assertWalletAccess(userId, walletId, { ownerOnly: true });
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const members = await client.query(
            'SELECT COUNT(*)::int AS total FROM wallet_members WHERE wallet_id = $1 AND user_id <> $2',
            [wallet.wallet_id, userId]
        );
        if (wallet.is_shared || members.rows[0].total > 0) {
            throw conflict('Không thể xóa vĩnh viễn lịch sử của ví chia sẻ; bạn có thể lưu trữ ví');
        }

        const remaining = await client.query(
            'SELECT COUNT(*)::int AS total FROM wallets WHERE user_id = $1 AND wallet_id <> $2 AND is_archived = FALSE',
            [userId, wallet.wallet_id]
        );
        if (remaining.rows[0].total === 0) throw conflict('Cần giữ lại ít nhất một ví đang hoạt động. Hãy tạo ví khác trước');

        const splits = await client.query('SELECT bill_split_id FROM bill_splits WHERE wallet_id = $1', [wallet.wallet_id]);
        const splitIds = splits.rows.map((row) => Number(row.bill_split_id));
        const transfers = await client.query(
            'SELECT transfer_id, from_wallet_id, to_wallet_id, amount, fee, exchange_rate, transfer_date FROM transfers WHERE from_wallet_id = $1 OR to_wallet_id = $1',
            [wallet.wallet_id]
        );
        const transferIds = transfers.rows.map((row) => Number(row.transfer_id));

        // Khôi phục phần chuyển khoản ghi trên các ví còn lại trước khi xoá bút toán kép.
        for (const transfer of transfers.rows) {
            const otherWalletId = Number(transfer.from_wallet_id) === Number(wallet.wallet_id)
                ? transfer.to_wallet_id : transfer.from_wallet_id;
            const reverseDelta = Number(transfer.from_wallet_id) === Number(wallet.wallet_id)
                ? -Number((Number(transfer.amount) * Number(transfer.exchange_rate)).toFixed(2))
                : Number(transfer.amount) + Number(transfer.fee);
            await client.query(
                'UPDATE wallets SET balance = COALESCE(balance, 0) + $1, updated_at = NOW() WHERE wallet_id = $2',
                [reverseDelta, otherWalletId]
            );
        }

        const impactedDebts = await client.query(
            `SELECT DISTINCT dp.debt_id FROM debt_payments dp JOIN debts d ON d.debt_id = dp.debt_id
             WHERE dp.wallet_id = $1 AND NOT EXISTS (
                 SELECT 1 FROM bill_splits bs WHERE bs.bill_split_id = d.bill_split_id AND bs.wallet_id = $1
             )`,
            [wallet.wallet_id]
        );
        let splitPaymentCount = 0;
        if (splitIds.length > 0) {
            const paymentCount = await client.query(
                'SELECT COUNT(*)::int AS total FROM debt_payments WHERE debt_id IN (SELECT debt_id FROM debts WHERE bill_split_id = ANY($1::bigint[]))',
                [splitIds]
            );
            splitPaymentCount = paymentCount.rows[0].total;
        }
        const directPayments = await client.query(
            `DELETE FROM debt_payments dp WHERE dp.wallet_id = $1 AND NOT EXISTS (
                SELECT 1 FROM debts d JOIN bill_splits bs ON bs.bill_split_id = d.bill_split_id
                WHERE d.debt_id = dp.debt_id AND bs.wallet_id = $1
             ) RETURNING payment_id`,
            [wallet.wallet_id]
        );
        let billDebtCount = 0;
        if (splitIds.length > 0) {
            const billDebts = await client.query(
                'DELETE FROM debts WHERE bill_split_id = ANY($1::bigint[]) RETURNING debt_id', [splitIds]
            );
            billDebtCount = billDebts.rowCount;
        }
        const impactedDebtIds = impactedDebts.rows.map((row) => Number(row.debt_id));
        if (impactedDebtIds.length > 0) {
            await client.query(
                `UPDATE debts d SET status = CASE WHEN COALESCE((
                    SELECT SUM(dp.principal_part) FROM debt_payments dp WHERE dp.debt_id = d.debt_id
                 ), 0) >= d.principal THEN 'CLOSED' ELSE 'OPEN' END, updated_at = NOW()
                 WHERE d.debt_id = ANY($1::int[])`,
                [impactedDebtIds]
            );
        }

        await client.query(
            `DELETE FROM goal_contributions WHERE wallet_id = $1 OR transaction_id IN (
                SELECT transaction_id FROM transactions WHERE wallet_id = $1 OR transfer_id = ANY($2::int[])
             )`,
            [wallet.wallet_id, transferIds]
        );
        await client.query('DELETE FROM recurring_transactions WHERE wallet_id = $1', [wallet.wallet_id]);
        await client.query('DELETE FROM expense_approval_requests WHERE wallet_id = $1', [wallet.wallet_id]);
        await client.query('DELETE FROM budgets WHERE wallet_id = $1', [wallet.wallet_id]);
        let billSplitCount = 0;
        if (splitIds.length > 0) {
            const deletedSplits = await client.query(
                'DELETE FROM bill_splits WHERE bill_split_id = ANY($1::bigint[]) RETURNING bill_split_id', [splitIds]
            );
            billSplitCount = deletedSplits.rowCount;
        }
        let deletedFeeTransactions = 0;
        for (const transfer of transfers.rows) {
            const feeTransactions = await client.query(
                'DELETE FROM transactions WHERE transfer_id = $1 RETURNING transaction_id', [transfer.transfer_id]
            );
            deletedFeeTransactions += feeTransactions.rowCount;
            if (feeTransactions.rowCount === 0 && Number(transfer.fee) > 0) {
                const sourceWalletId = Number(transfer.from_wallet_id);
                const targetWalletId = Number(transfer.to_wallet_id);
                const legacyFee = await client.query(
                    `DELETE FROM transactions WHERE transaction_id = (
                        SELECT transaction_id FROM transactions
                        WHERE wallet_id = $1 AND amount = $2 AND transaction_date = $3
                          AND note = $4 AND transfer_id IS NULL
                        ORDER BY transaction_id DESC LIMIT 1
                     ) RETURNING transaction_id`,
                    [sourceWalletId, transfer.fee, transfer.transfer_date,
                        `Phí chuyển khoản ví #${sourceWalletId} -> #${targetWalletId}`]
                );
                deletedFeeTransactions += legacyFee.rowCount;
            }
        }
        const deletedTransactions = await client.query(
            'DELETE FROM transactions WHERE wallet_id = $1 OR transfer_id = ANY($2::int[]) RETURNING transaction_id',
            [wallet.wallet_id, transferIds]
        );
        const deletedTransfers = await client.query(
            'DELETE FROM transfers WHERE from_wallet_id = $1 OR to_wallet_id = $1 RETURNING transfer_id',
            [wallet.wallet_id]
        );
        await client.query('DELETE FROM wallets WHERE wallet_id = $1 AND user_id = $2', [wallet.wallet_id, userId]);
        await syncUserBalance(client, userId);
        await client.query('COMMIT');

        return {
            message: 'Đã xóa ví và lịch sử liên quan',
            deleted: {
                transactions: deletedTransactions.rowCount + deletedFeeTransactions,
                transfers: deletedTransfers.rowCount,
                bills: billSplitCount,
                debts: billDebtCount,
                debt_payments: directPayments.rowCount + splitPaymentCount
            }
        };
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

/** Cộng/trừ số dư ví trong một giao dịch DB đang mở. */
async function applyWalletDelta(client, walletId, delta) {
    const { rows } = await client.query(
        'UPDATE wallets SET balance = COALESCE(balance, 0) + $1, updated_at = NOW() WHERE wallet_id = $2 RETURNING balance',
        [Number(delta), walletId]
    );
    return Number(rows[0] ? rows[0].balance : 0);
}

/** Đồng bộ users.balance = tổng giá trị các ví quy về tiền tệ gốc. */
async function syncUserBalance(client, userId) {
    const { rows } = await client.query(
        `UPDATE users u SET balance = COALESCE((
             SELECT SUM(w.balance * COALESCE(c.rate_to_vnd, 1))
             FROM wallets w LEFT JOIN currencies c ON c.code = w.currency
             WHERE w.user_id = u.user_id AND w.is_archived = FALSE
         ), 0), updated_at = NOW()
         WHERE u.user_id = $1
         RETURNING balance`,
        [userId]
    );
    return Number(rows[0] ? rows[0].balance : 0);
}

/** Danh mục dùng cho phí chuyển khoản (tự tạo nếu chưa có). */
async function ensureFeeCategory(client) {
    const existing = await client.query(
        "SELECT category_id FROM categories WHERE name = $1 AND type = 'EXPENSE' LIMIT 1",
        [FEE_CATEGORY]
    );
    if (existing.rows.length > 0) return existing.rows[0].category_id;
    const inserted = await client.query(
        "INSERT INTO categories (name, type) VALUES ($1, 'EXPENSE') RETURNING category_id",
        [FEE_CATEGORY]
    );
    return inserted.rows[0].category_id;
}

async function getWallet(userId, walletId) {
    const wallet = await assertWalletAccess(userId, walletId);
    const rates = await currencyService.rateMap();
    return { wallet: mapWallet({ ...wallet, member_count: 1 }), rate_to_vnd: rates[wallet.currency] || 1 };
}

/**
 * Chuyển khoản nội bộ giữa hai ví - ghi sổ kép (double-entry):
 * mỗi chuyển khoản sinh 1 bút toán DEBIT trên ví nguồn và 1 bút toán CREDIT trên ví đích,
 * tổng giá trị quy về tiền tệ gốc luôn bằng 0. Phí (nếu có) ghi thành một giao dịch chi phí riêng.
 */
async function transfer(userId, data) {
    const fromWalletId = parseId(data.from_wallet_id);
    const toWalletId = parseId(data.to_wallet_id);
    if (!fromWalletId || !toWalletId) throw badRequest('Thiếu ví nguồn hoặc ví đích');
    if (fromWalletId === toWalletId) throw badRequest('Ví nguồn và ví đích phải khác nhau');

    const amount = Number(data.amount);
    if (!(amount > 0)) throw badRequest('Số tiền chuyển phải lớn hơn 0');
    const fee = Number(data.fee || 0);
    if (!(fee >= 0)) throw badRequest('Phí chuyển khoản không được âm');

    const from = await assertWalletAccess(userId, fromWalletId);
    const to = await assertWalletAccess(userId, toWalletId);

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        if (data.client_ref) {
            const existing = await client.query(
                'SELECT * FROM transfers WHERE user_id = $1 AND client_ref = $2',
                [userId, data.client_ref]
            );
            if (existing.rows.length > 0) {
                await client.query('ROLLBACK');
                return { transfer: existing.rows[0], duplicated: true };
            }
        }

        const rates = await currencyService.rateMap();
        const fromRate = rates[from.currency] || 1;
        const toRate = rates[to.currency] || 1;
        const exchangeRate = Number((fromRate / toRate).toFixed(6));
        const creditedAmount = Number((amount * exchangeRate).toFixed(2));
        const debitBase = Number((amount * fromRate).toFixed(2));
        const creditBase = Number((creditedAmount * toRate).toFixed(2));

        if (Number((debitBase - creditBase).toFixed(2)) !== 0) {
            // Bảo vệ bút toán kép: hai vế phải cân bằng trước khi ghi sổ
            throw badRequest('Bút toán không cân bằng, kiểm tra tỷ giá hai ví');
        }

        const transferDate = data.transfer_date || todayInVietnam();
        const inserted = await client.query(
            `INSERT INTO transfers
               (user_id, from_wallet_id, to_wallet_id, amount, fee, from_currency, to_currency,
                exchange_rate, note, transfer_date, client_ref)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             RETURNING *`,
            [
                userId, fromWalletId, toWalletId, amount, fee,
                from.currency, to.currency, exchangeRate,
                data.note || null, transferDate, data.client_ref || null
            ]
        );
        const transferId = inserted.rows[0].transfer_id;

        await applyWalletDelta(client, fromWalletId, -(amount + fee));
        await applyWalletDelta(client, toWalletId, creditedAmount);

        await client.query(
            `INSERT INTO ledger_entries (transfer_id, wallet_id, user_id, direction, amount, currency, signed_amount)
             VALUES ($1, $2, $3, 'DEBIT', $4, $5, $6), ($1, $7, $3, 'CREDIT', $8, $9, $10)`,
            [
                transferId, fromWalletId, userId, amount + fee, from.currency, -debitBase,
                toWalletId, creditedAmount, to.currency, creditBase
            ]
        );

        let feeTransactionId = null;
        if (fee > 0) {
            const feeCategoryId = await ensureFeeCategory(client);
            const feeTx = await client.query(
                `INSERT INTO transactions (user_id, category_id, amount, type, note, transaction_date, wallet_id, currency, transfer_id)
                 VALUES ($1, $2, $3, 'EXPENSE', $4, $5, $6, $7, $8) RETURNING transaction_id`,
                [userId, feeCategoryId, fee, `Phí chuyển khoản ví #${fromWalletId} -> #${toWalletId}`, transferDate, fromWalletId, from.currency, transferId]
            );
            feeTransactionId = feeTx.rows[0].transaction_id;
        }

        await syncUserBalance(client, userId);
        await client.query('COMMIT');

        return {
            message: 'Chuyển khoản thành công',
            transfer: {
                ...inserted.rows[0],
                amount: Number(inserted.rows[0].amount),
                fee: Number(inserted.rows[0].fee),
                credited_amount: creditedAmount,
                exchange_rate: exchangeRate,
                ledger_balanced: true
            },
            fee_transaction_id: feeTransactionId,
            from_wallet_id: fromWalletId,
            to_wallet_id: toWalletId
        };
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }
}

async function listTransfers(userId, query = {}) {
    const { page, limit, offset } = parsePagination(query);
    const params = [userId];
    let where = 'tf.user_id = $1';
    if (query.wallet_id) {
        params.push(parseId(query.wallet_id));
        where += ` AND (tf.from_wallet_id = $${params.length} OR tf.to_wallet_id = $${params.length})`;
    }
    if (query.from) {
        params.push(query.from);
        where += ` AND tf.transfer_date >= $${params.length}`;
    }
    if (query.to) {
        params.push(query.to);
        where += ` AND tf.transfer_date <= $${params.length}`;
    }

    const { rows } = await pool.query(
        `SELECT tf.*, fw.name AS from_wallet_name, tw.name AS to_wallet_name
         FROM transfers tf
         JOIN wallets fw ON fw.wallet_id = tf.from_wallet_id
         JOIN wallets tw ON tw.wallet_id = tf.to_wallet_id
         WHERE ${where}
         ORDER BY tf.transfer_date DESC, tf.transfer_id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
    );
    const { rows: countRows } = await pool.query(
        `SELECT COUNT(*)::int AS total FROM transfers tf WHERE ${where}`,
        params
    );

    return {
        page,
        limit,
        total: countRows[0].total,
        total_pages: Math.max(1, Math.ceil(countRows[0].total / limit)),
        transfers: rows.map((row) => ({
            ...row,
            amount: Number(row.amount),
            fee: Number(row.fee),
            exchange_rate: Number(row.exchange_rate)
        }))
    };
}

/** Sổ cái của một ví (các bút toán kép). */
async function listLedger(userId, walletId, query = {}) {
    const wallet = await assertWalletAccess(userId, walletId);
    const { limit, offset, page } = parsePagination(query);
    const { rows } = await pool.query(
        `SELECT e.*, tf.note AS transfer_note, tf.transfer_date
         FROM ledger_entries e
         JOIN transfers tf ON tf.transfer_id = e.transfer_id
         WHERE e.wallet_id = $1
         ORDER BY e.entry_id DESC LIMIT $2 OFFSET $3`,
        [wallet.wallet_id, limit, offset]
    );
    const sums = await pool.query(
        `SELECT COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN signed_amount ELSE 0 END), 0) AS debits,
                COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN signed_amount ELSE 0 END), 0) AS credits
         FROM ledger_entries WHERE wallet_id = $1`,
        [wallet.wallet_id]
    );
    const debits = Number(sums.rows[0].debits);
    const credits = Number(sums.rows[0].credits);

    // Sổ kép được kiểm tra theo TỪNG chuyển khoản: tổng hai vế (quy về tiền tệ gốc) phải bằng 0.
    // Một ví chỉ có một vế nên net_signed_amount là biến động ròng của ví đó, không phải số dư sổ.
    const unbalanced = await pool.query(
        `SELECT COUNT(*)::int AS total FROM (
             SELECT tf.transfer_id FROM ledger_entries e
             JOIN transfers tf ON tf.transfer_id = e.transfer_id
             WHERE tf.user_id = $1
             GROUP BY tf.transfer_id
             HAVING SUM(e.signed_amount) <> 0
         ) AS lech`,
        [userId]
    );

    return {
        page,
        limit,
        wallet_id: wallet.wallet_id,
        entries: rows.map((row) => ({ ...row, amount: Number(row.amount), signed_amount: Number(row.signed_amount) })),
        net_signed_amount: Number((debits + credits).toFixed(2)),
        debits: Number(debits.toFixed(2)),
        credits: Number(credits.toFixed(2)),
        unbalanced_transfers: Number(unbalanced.rows[0].total),
        balanced: Number(unbalanced.rows[0].total) === 0
    };
}

async function listMembers(userId, walletId) {
    const wallet = await assertWalletAccess(userId, walletId);
    const { rows } = await pool.query(
        `SELECT m.user_id, m.role, m.joined_at, u.email, u.full_name
         FROM wallet_members m JOIN users u ON u.user_id = m.user_id
         WHERE m.wallet_id = $1 ORDER BY m.role, m.user_id`,
        [wallet.wallet_id]
    );
    return { wallet_id: wallet.wallet_id, is_shared: wallet.is_shared, members: rows };
}

/** Chia sẻ ví cho thành viên gia đình theo email (chỉ chủ ví). */
async function addMember(userId, walletId, { email }) {
    const wallet = await assertWalletAccess(userId, walletId, { ownerOnly: true });
    const { rows } = await pool.query('SELECT user_id, email, full_name FROM users WHERE email = $1', [email]);
    if (rows.length === 0) throw notFound('Không tìm thấy người dùng với email này');

    const member = rows[0];
    if (member.user_id === userId) throw badRequest('Bạn đã là chủ ví này');

    await pool.query(
        `INSERT INTO wallet_members (wallet_id, user_id, role) VALUES ($1, $2, 'MEMBER')
         ON CONFLICT (wallet_id, user_id) DO NOTHING`,
        [wallet.wallet_id, member.user_id]
    );
    await pool.query('UPDATE wallets SET is_shared = TRUE, updated_at = NOW() WHERE wallet_id = $1', [wallet.wallet_id]);

    // Giao dịch cũ trong ví chuyển sang phạm vi nhìn thấy của thành viên mới
    return { message: `Đã chia sẻ ví cho ${member.full_name}`, member };
}

async function removeMember(userId, walletId, memberId) {
    const wallet = await assertWalletAccess(userId, walletId, { ownerOnly: true });
    const id = parseId(memberId);
    if (!id) throw badRequest('ID thành viên không hợp lệ');
    if (id === userId) throw badRequest('Không thể tự xoá quyền của chủ ví');

    const { rowCount } = await pool.query(
        'DELETE FROM wallet_members WHERE wallet_id = $1 AND user_id = $2',
        [wallet.wallet_id, id]
    );
    if (rowCount === 0) throw notFound('Người này không phải thành viên của ví');

    const remaining = await pool.query('SELECT COUNT(*)::int AS total FROM wallet_members WHERE wallet_id = $1', [wallet.wallet_id]);
    if (remaining.rows[0].total <= 1) {
        await pool.query('UPDATE wallets SET is_shared = FALSE WHERE wallet_id = $1', [wallet.wallet_id]);
    }
    return { message: 'Đã thu hồi quyền chia sẻ ví' };
}

/** Danh mục dùng cho bút toán điều chỉnh số dư (tự tạo nếu chưa có). */
async function ensureAdjustCategory(type) {
    const name = adjustmentCategoryName(type);
    const existing = await pool.query(
        'SELECT category_id FROM categories WHERE name = $1 AND type = $2 LIMIT 1',
        [name, type]
    );
    if (existing.rows.length > 0) return existing.rows[0].category_id;

    const inserted = await pool.query(
        'INSERT INTO categories (name, type) VALUES ($1, $2) RETURNING category_id',
        [name, type]
    );
    return inserted.rows[0].category_id;
}

/**
 * Đối chiếu số dư ví: so số dư sổ sách với số dư thực tế rồi sinh ĐÚNG MỘT giao dịch điều chỉnh
 * (thu nếu thực tế nhiều hơn, chi nếu ít hơn) để sổ sách khớp với thực tế.
 * dry_run = true: chỉ xem trước, không ghi gì.
 */
async function reconcile(userId, walletId, data = {}) {
    const wallet = await assertWalletAccess(userId, walletId, { ownerOnly: true });
    const actual = Number(data.actual_balance);
    if (!Number.isFinite(actual)) throw badRequest('Số dư thực tế phải là số');

    const reconciliation = reconcileDelta({ book_balance: wallet.balance, actual_balance: actual });
    const dryRun = data.dry_run === true || String(data.dry_run) === 'true';
    const preview = {
        wallet_id: wallet.wallet_id,
        wallet_name: wallet.name,
        currency: wallet.currency,
        ...reconciliation
    };

    if (reconciliation.matched || dryRun) {
        return {
            message: reconciliation.message,
            dry_run: dryRun && !reconciliation.matched,
            wallet: mapWallet(wallet),
            reconciliation: preview,
            adjustment_transaction: null
        };
    }

    const transactionService = require('./transactionService');
    const categoryId = await ensureAdjustCategory(reconciliation.adjustment_type);
    const created = await transactionService.create(userId, {
        category_id: categoryId,
        amount: reconciliation.adjustment_amount,
        type: reconciliation.adjustment_type,
        note: data.note || `Điều chỉnh số dư ví "${wallet.name}" (${reconciliation.book_balance} -> ${reconciliation.actual_balance})`,
        transaction_date: data.transaction_date || todayInVietnam(),
        wallet_id: wallet.wallet_id,
        currency: wallet.currency
    });

    const updated = await getWallet(userId, wallet.wallet_id);
    return {
        message: `Đã điều chỉnh số dư ví "${wallet.name}" ${reconciliation.adjustment_amount.toLocaleString('vi-VN')} ${wallet.currency}`,
        dry_run: false,
        wallet: updated.wallet,
        reconciliation: { ...preview, matched: true },
        adjustment_transaction: created.transaction
    };
}

module.exports = {
    WALLET_TYPES,
    FEE_CATEGORY,
    ensureDefaultWallet,
    assertWalletAccess,
    listWallets,
    getWallet,
    createWallet,
    updateWallet,
    archiveWallet,
    deleteWalletAndHistory,
    applyWalletDelta,
    syncUserBalance,
    transfer,
    listTransfers,
    listLedger,
    listMembers,
    addMember,
    removeMember,
    reconcile,
    mapWallet
};
