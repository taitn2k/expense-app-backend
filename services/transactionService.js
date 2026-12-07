const pool = require('../db');
const config = require('../config');
const { TRANSACTION_SCOPE } = require('./scope');
const walletService = require('./walletService');
const { badRequest, notFound } = require('../utils/errors');
const { parseId, parseOptionalId } = require('../utils/ids');
const { todayInVietnam } = require('../utils/dates');
const { parsePagination, parseSort, parseAmountRange, money } = require('../utils/query');
const activityLog = require('./activityLog');

const TYPES = ['INCOME', 'EXPENSE'];

/** Danh mục có tồn tại và đúng loại thu/chi? */
async function assertCategory(client, categoryId, type) {
    const db = client || pool;
    const { rows } = await db.query('SELECT * FROM categories WHERE category_id = $1', [categoryId]);
    if (rows.length === 0) throw notFound('Không tìm thấy danh mục');
    if (String(rows[0].type).toUpperCase() !== type) {
        throw badRequest(`Danh mục "${rows[0].name}" không thuộc loại ${type === 'INCOME' ? 'thu nhập' : 'chi tiêu'}`);
    }
    return rows[0];
}

/** Điều kiện lọc danh sách giao dịch (lọc/tìm kiếm/phân trang phía server). */
function buildFilters(userId, query = {}) {
    const params = [userId];
    const conditions = [TRANSACTION_SCOPE, 't.deleted_at IS NULL'];

    if (query.type) {
        params.push(String(query.type).toUpperCase());
        conditions.push(`t.type = $${params.length}`);
    }
    const categoryId = parseOptionalId(query.category_id);
    if (categoryId) {
        params.push(categoryId);
        conditions.push(`t.category_id = $${params.length}`);
    }
    const walletId = parseOptionalId(query.wallet_id);
    if (walletId) {
        params.push(walletId);
        conditions.push(`t.wallet_id = $${params.length}`);
    }
    if (query.from) {
        params.push(query.from);
        conditions.push(`t.transaction_date >= $${params.length}`);
    }
    if (query.to) {
        params.push(query.to);
        conditions.push(`t.transaction_date <= $${params.length}`);
    }
    const amount = parseAmountRange(query);
    if (amount.min !== null) {
        params.push(amount.min);
        conditions.push(`t.amount >= $${params.length}`);
    }
    if (amount.max !== null) {
        params.push(amount.max);
        conditions.push(`t.amount <= $${params.length}`);
    }
    if (query.q) {
        params.push(`%${String(query.q).trim()}%`);
        conditions.push(`(t.note ILIKE $${params.length} OR c.name ILIKE $${params.length}
            OR w.name ILIKE $${params.length} OR actor.full_name ILIKE $${params.length})`);
    }
    if (query.client_ref) {
        params.push(query.client_ref);
        conditions.push(`t.client_ref = $${params.length}`);
    }

    return { params, where: conditions.join(' AND ') };
}

async function list(userId, query = {}) {
    const { page, limit, offset } = parsePagination(query);
    const { column, order } = parseSort(query);
    const { params, where } = buildFilters(userId, query);

    const { rows } = await pool.query(
        `SELECT t.*, c.name AS category_name, c.type AS category_type, w.name AS wallet_name,
                actor.full_name AS created_by_name
         FROM transactions t
         JOIN categories c ON t.category_id = c.category_id
         LEFT JOIN wallets w ON w.wallet_id = t.wallet_id
         LEFT JOIN users actor ON actor.user_id = t.user_id
         WHERE ${where}
         ORDER BY ${column} ${order}, t.transaction_id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
    );

    const totals = await pool.query(
        `SELECT COUNT(*)::int AS total,
                COALESCE(SUM(CASE WHEN t.type = 'INCOME' THEN t.amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' THEN t.amount ELSE 0 END), 0) AS expense
         FROM transactions t
         JOIN categories c ON t.category_id = c.category_id
         LEFT JOIN wallets w ON w.wallet_id = t.wallet_id
         LEFT JOIN users actor ON actor.user_id = t.user_id
         WHERE ${where}`,
        params
    );

    const { rows: balanceRows } = await pool.query('SELECT COALESCE(balance, 0) AS balance FROM users WHERE user_id = $1', [userId]);
    const total = Number(totals.rows[0].total);
    const income = Number(totals.rows[0].income);
    const expense = Number(totals.rows[0].expense);

    return {
        balance: Number(balanceRows[0] ? balanceRows[0].balance : 0),
        transactions: rows.map(mapTransaction),
        summary: { income: money(income), expense: money(expense), net: money(income - expense) },
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
        has_more: offset + rows.length < total
    };
}

function mapTransaction(row) {
    return {
        ...row,
        amount: Number(row.amount),
        wallet_id: row.wallet_id === null ? null : Number(row.wallet_id)
    };
}

async function getById(userId, transactionId, client = null) {
    const db = client || pool;
    const id = parseId(transactionId);
    if (!id) throw badRequest('ID giao dịch không hợp lệ');
    const { rows } = await db.query(
        `SELECT t.*, c.name AS category_name FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE t.transaction_id = $1 AND ${TRANSACTION_SCOPE} AND t.deleted_at IS NULL`,
        [userId, id]
    );
    if (rows.length === 0) throw notFound('Không tìm thấy giao dịch');
    return mapTransaction(rows[0]);
}

/**
 * Thêm giao dịch: cập nhật số dư ví + số dư tổng, trả kèm cảnh báo ngân sách.
 * options.client: tham gia vào transaction đang mở (dùng cho giao dịch định kỳ).
 */
async function create(userId, data, options = {}) {
    const client = options.client || await pool.connect();
    const ownsClient = !options.client;

    try {
        if (ownsClient) await client.query('BEGIN');

        const type = String(data.type || '').toUpperCase();
        if (!TYPES.includes(type)) throw badRequest('Loại giao dịch phải là INCOME hoặc EXPENSE');

        const amount = Number(data.amount);
        if (!(amount > 0)) throw badRequest('Số tiền phải lớn hơn 0');

        const categoryId = parseId(data.category_id);
        if (!categoryId) throw badRequest('Thiếu danh mục giao dịch');
        await assertCategory(client, categoryId, type);

        let walletId = parseOptionalId(data.wallet_id);
        if (walletId) {
            await walletService.assertWalletAccess(userId, walletId);
        } else {
            walletId = await walletService.ensureDefaultWallet(userId, data.currency || config.defaultCurrency, client);
        }
        const wallet = await walletService.assertWalletAccess(userId, walletId);

        // Idempotent theo client_ref (đồng bộ offline không tạo giao dịch trùng)
        const clientRef = data.client_ref ? String(data.client_ref).slice(0, 64) : null;
        if (clientRef) {
            const existing = await client.query(
                'SELECT * FROM transactions WHERE user_id = $1 AND client_ref = $2',
                [userId, clientRef]
            );
            if (existing.rows.length > 0) {
                if (ownsClient) await client.query('COMMIT');
                return { transaction: mapTransaction(existing.rows[0]), duplicated: true, warnings: [] };
            }
            if (!options.skipApproval) {
                const pending = await client.query(
                    `SELECT * FROM expense_approval_requests WHERE requested_by = $1 AND client_ref = $2`,
                    [userId, clientRef]
                );
                if (pending.rows.length > 0) {
                    if (ownsClient) await client.query('COMMIT');
                    return {
                        approval_request: pending.rows[0],
                        pending_approval: pending.rows[0].status === 'PENDING',
                        duplicated: true,
                        warnings: []
                    };
                }
            }
        }

        const date = data.transaction_date || todayInVietnam();
        const currency = String(data.currency || wallet.currency || config.defaultCurrency).toUpperCase();
        const delta = type === 'INCOME' ? amount : -amount;

        const threshold = Number(wallet.approval_threshold || 0);
        const needsApproval = !options.skipApproval && wallet.is_shared
            && Number(wallet.user_id) !== Number(userId)
            && type === 'EXPENSE' && threshold > 0 && amount >= threshold;
        if (needsApproval) {
            const { rows: requestRows } = await client.query(
                `INSERT INTO expense_approval_requests
                   (wallet_id, requested_by, category_id, amount, note, transaction_date, currency, client_ref)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
                [walletId, userId, categoryId, amount, String(data.note || ''), date, currency, clientRef]
            );
            await activityLog.record(client, {
                walletId, actorUserId: userId, action: 'EXPENSE_REQUESTED',
                details: { approval_id: requestRows[0].approval_id, amount, category_id: categoryId }
            });
            if (ownsClient) await client.query('COMMIT');
            return { approval_request: requestRows[0], pending_approval: true, balance: undefined, warnings: [] };
        }

        const { rows } = await client.query(
            `INSERT INTO transactions
               (user_id, category_id, amount, type, note, transaction_date, wallet_id, currency, client_ref)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
            [userId, categoryId, amount, type, String(data.note || ''), date, walletId, currency, clientRef]
        );

        await walletService.applyWalletDelta(client, walletId, delta);
        const balance = await walletService.syncUserBalance(client, userId);
        await activityLog.record(client, {
            walletId, actorUserId: userId, transactionId: rows[0].transaction_id,
            action: 'TRANSACTION_CREATED', details: { amount, type, note: String(data.note || '') }
        });

        if (ownsClient) await client.query('COMMIT');

        // Cảnh báo ngân sách (>= ngưỡng hoặc vượt) cho danh mục vừa chi
        let warnings = [];
        if (type === 'EXPENSE' && !options.skipWarnings) {
            const budgetService = require('./budgetService');
            warnings = await budgetService.warningsForTransaction(userId, { categoryId, walletId, date });
        }

        return { transaction: mapTransaction(rows[0]), balance, warnings, duplicated: false };
    } catch (err) {
        if (ownsClient) await client.query('ROLLBACK');
        throw err;
    } finally {
        if (ownsClient) client.release();
    }
}

async function update(userId, transactionId, data, options = {}) {
    const client = options.client || await pool.connect();
    const ownsClient = !options.client;

    try {
        if (ownsClient) await client.query('BEGIN');

        const id = parseId(transactionId);
        if (!id) throw badRequest('ID giao dịch không hợp lệ');

        const oldRes = await client.query(
            `SELECT * FROM transactions
             WHERE transaction_id = $1 AND deleted_at IS NULL
               AND ((wallet_id IS NULL AND user_id = $2)
                    OR wallet_id IN (SELECT wallet_id FROM wallet_members WHERE user_id = $2))
             FOR UPDATE`,
            [id, userId]
        );
        if (oldRes.rows.length === 0) throw notFound('Không tìm thấy giao dịch');
        const oldTx = oldRes.rows[0];
        const splitExpense = await client.query('SELECT 1 FROM bill_splits WHERE transaction_id = $1 LIMIT 1', [id]);
        if (splitExpense.rows.length > 0) throw badRequest('Giao dịch chia hóa đơn không thể sửa riêng để giữ khớp số dư khoản cho vay');

        const newCategoryId = data.category_id !== undefined ? parseId(data.category_id) : oldTx.category_id;
        const newType = data.type !== undefined ? String(data.type).toUpperCase() : oldTx.type;
        const newAmount = data.amount !== undefined ? Number(data.amount) : Number(oldTx.amount);
        const newNote = data.note !== undefined ? String(data.note) : (oldTx.note || '');
        const newDate = data.transaction_date || oldTx.transaction_date;
        let newWalletId = data.wallet_id !== undefined ? parseOptionalId(data.wallet_id) : oldTx.wallet_id;

        if (!TYPES.includes(newType)) throw badRequest('Loại giao dịch phải là INCOME hoặc EXPENSE');
        if (!(newAmount > 0)) throw badRequest('Số tiền phải lớn hơn 0');
        if (!newCategoryId) throw badRequest('Thiếu danh mục giao dịch');
        await assertCategory(client, newCategoryId, newType);
        if (!newWalletId) newWalletId = await walletService.ensureDefaultWallet(userId, config.defaultCurrency, client);
        await walletService.assertWalletAccess(userId, newWalletId);

        // Hoàn tác ảnh hưởng giao dịch cũ rồi áp dụng giao dịch mới
        const oldDelta = oldTx.type === 'INCOME' ? -Number(oldTx.amount) : Number(oldTx.amount);
        const newDelta = newType === 'INCOME' ? newAmount : -newAmount;

        if (oldTx.wallet_id) await walletService.applyWalletDelta(client, oldTx.wallet_id, oldDelta);
        await walletService.applyWalletDelta(client, newWalletId, newDelta);

        const updated = await client.query(
            `UPDATE transactions
             SET category_id = $1, amount = $2, type = $3, note = $4, transaction_date = $5,
                 wallet_id = $6, updated_at = NOW()
             WHERE transaction_id = $7 RETURNING *`,
            [newCategoryId, newAmount, newType, newNote, newDate, newWalletId, id]
        );
        const balance = await walletService.syncUserBalance(client, userId);
        const activityDetails = {
            before: { amount: Number(oldTx.amount), type: oldTx.type, note: oldTx.note, category_id: oldTx.category_id },
            after: { amount: newAmount, type: newType, note: newNote, category_id: newCategoryId }
        };
        if (oldTx.wallet_id) {
            await activityLog.record(client, {
                walletId: oldTx.wallet_id, actorUserId: userId, transactionId: id,
                action: 'TRANSACTION_UPDATED', details: activityDetails
            });
        }
        if (newWalletId && Number(newWalletId) !== Number(oldTx.wallet_id)) {
            await activityLog.record(client, {
                walletId: newWalletId, actorUserId: userId, transactionId: id,
                action: 'TRANSACTION_UPDATED', details: activityDetails
            });
        }

        if (ownsClient) await client.query('COMMIT');

        let warnings = [];
        if (newType === 'EXPENSE') {
            const budgetService = require('./budgetService');
            warnings = await budgetService.warningsForTransaction(userId, {
                categoryId: newCategoryId,
                walletId: newWalletId,
                date: newDate
            });
        }

        return { message: 'Đã cập nhật giao dịch và số dư', transaction: mapTransaction(updated.rows[0]), balance, warnings };
    } catch (err) {
        if (ownsClient) await client.query('ROLLBACK');
        throw err;
    } finally {
        if (ownsClient) client.release();
    }
}

/** Xoá mềm giao dịch (giữ lại để đồng bộ offline biết đã xoá) và hoàn lại số dư. */
async function remove(userId, transactionId, options = {}) {
    const client = options.client || await pool.connect();
    const ownsClient = !options.client;

    try {
        if (ownsClient) await client.query('BEGIN');

        const id = parseId(transactionId);
        if (!id) throw badRequest('ID giao dịch không hợp lệ');

        const { rows } = await client.query(
            `SELECT * FROM transactions
             WHERE transaction_id = $1 AND deleted_at IS NULL
               AND ((wallet_id IS NULL AND user_id = $2)
                    OR wallet_id IN (SELECT wallet_id FROM wallet_members WHERE user_id = $2))
             FOR UPDATE`,
            [id, userId]
        );
        if (rows.length === 0) throw notFound('Không tìm thấy giao dịch');

        const tx = rows[0];
        const splitExpense = await client.query('SELECT 1 FROM bill_splits WHERE transaction_id = $1 LIMIT 1', [id]);
        if (splitExpense.rows.length > 0) throw badRequest('Giao dịch chia hóa đơn không thể xóa riêng để giữ khớp số dư khoản cho vay');
        const revertDelta = tx.type === 'INCOME' ? -Number(tx.amount) : Number(tx.amount);
        if (tx.wallet_id) await walletService.applyWalletDelta(client, tx.wallet_id, revertDelta);

        await client.query('UPDATE transactions SET deleted_at = NOW(), updated_at = NOW() WHERE transaction_id = $1', [id]);
        const balance = await walletService.syncUserBalance(client, userId);
        if (tx.wallet_id) {
            await activityLog.record(client, {
                walletId: tx.wallet_id, actorUserId: userId, transactionId: id,
                action: 'TRANSACTION_DELETED', details: { amount: Number(tx.amount), type: tx.type, note: tx.note }
            });
        }

        if (ownsClient) await client.query('COMMIT');
        return { message: 'Đã xóa giao dịch và cập nhật lại số dư', balance };
    } catch (err) {
        if (ownsClient) await client.query('ROLLBACK');
        throw err;
    } finally {
        if (ownsClient) client.release();
    }
}

module.exports = { list, create, update, remove, getById, buildFilters, mapTransaction, TYPES };
