const pool = require('../db');
const config = require('../config');
const { todayInVietnam, parseDateOnly } = require('../utils/dates');
const { badRequest, notFound } = require('../utils/errors');
const { WALLET_SCOPE, TRANSACTION_SCOPE } = require('./scope');

const VERSION = 1;

/** Sao lưu toàn bộ dữ liệu của người dùng thành JSON tải về máy. */
async function exportAll(userId) {
    const [user, wallets, members, transactions, transfers, ledger, budgets, recurring, debts, payments, goals, contributions] =
        await Promise.all([
            pool.query('SELECT user_id, username, email, full_name, role, balance, default_currency, alert_threshold FROM users WHERE user_id = $1', [userId]),
            pool.query(`SELECT w.* FROM wallets w WHERE ${WALLET_SCOPE}`, [userId]),
            pool.query(
                `SELECT m.wallet_id, m.user_id, m.role, u.email FROM wallet_members m
                 JOIN users u ON u.user_id = m.user_id
                 WHERE m.wallet_id IN (SELECT w.wallet_id FROM wallets w WHERE ${WALLET_SCOPE})`,
                [userId]
            ),
            pool.query(
                `SELECT t.*, c.name AS category_name FROM transactions t
                 JOIN categories c ON c.category_id = t.category_id
                 WHERE ${TRANSACTION_SCOPE}`,
                [userId]
            ),
            pool.query('SELECT * FROM transfers WHERE user_id = $1', [userId]),
            pool.query(
                `SELECT e.* FROM ledger_entries e
                 JOIN transfers tf ON tf.transfer_id = e.transfer_id
                 WHERE tf.user_id = $1`,
                [userId]
            ),
            pool.query(
                `SELECT b.*, c.name AS category_name FROM budgets b
                 JOIN categories c ON c.category_id = b.category_id WHERE b.user_id = $1`,
                [userId]
            ),
            pool.query(
                `SELECT r.*, c.name AS category_name FROM recurring_transactions r
                 JOIN categories c ON c.category_id = r.category_id WHERE r.user_id = $1`,
                [userId]
            ),
            pool.query('SELECT * FROM debts WHERE user_id = $1', [userId]),
            pool.query(
                `SELECT p.* FROM debt_payments p JOIN debts d ON d.debt_id = p.debt_id WHERE d.user_id = $1`,
                [userId]
            ),
            pool.query('SELECT * FROM savings_goals WHERE user_id = $1', [userId]),
            pool.query(
                `SELECT g.* FROM goal_contributions g
                 JOIN savings_goals s ON s.goal_id = g.goal_id WHERE s.user_id = $1`,
                [userId]
            )
        ]);

    if (user.rows.length === 0) throw notFound('Không tìm thấy người dùng');

    return {
        version: VERSION,
        app: 'So Thu Chi NT118',
        exported_at: new Date().toISOString(),
        base_currency: config.defaultCurrency,
        user: user.rows[0],
        counts: {
            wallets: wallets.rowCount,
            transactions: transactions.rowCount,
            transfers: transfers.rowCount,
            budgets: budgets.rowCount,
            recurring: recurring.rowCount,
            debts: debts.rowCount,
            goals: goals.rowCount
        },
        data: {
            wallets: wallets.rows,
            wallet_members: members.rows,
            transactions: transactions.rows,
            transfers: transfers.rows,
            ledger_entries: ledger.rows,
            budgets: budgets.rows,
            recurring_transactions: recurring.rows,
            debts: debts.rows,
            debt_payments: payments.rows,
            savings_goals: goals.rows,
            goal_contributions: contributions.rows
        }
    };
}

/** Tìm hoặc tạo danh mục theo tên + loại. */
async function resolveCategory(client, name, type) {
    const safeName = String(name || 'Khác').slice(0, 60);
    const safeType = String(type || 'EXPENSE').toUpperCase() === 'INCOME' ? 'INCOME' : 'EXPENSE';
    const existing = await client.query(
        'SELECT category_id FROM categories WHERE name = $1 AND type = $2 LIMIT 1',
        [safeName, safeType]
    );
    if (existing.rows.length > 0) return existing.rows[0].category_id;
    const inserted = await client.query(
        'INSERT INTO categories (name, type) VALUES ($1, $2) RETURNING category_id',
        [safeName, safeType]
    );
    return inserted.rows[0].category_id;
}

/**
 * Phục hồi dữ liệu từ file sao lưu.
 * Bản ghi đã có (trùng client_ref) được bỏ qua nên phục hồi lại không nhân đôi dữ liệu.
 * @param {'merge'} mode
 */
async function restore(userId, payload, { mode = 'merge' } = {}) {
    if (!payload || typeof payload !== 'object') throw badRequest('File sao lưu không hợp lệ');
    const data = payload.data || payload;
    if (!data || typeof data !== 'object') throw badRequest('File sao lưu thiếu phần data');

    const client = await pool.connect();
    const applied = { wallets: 0, transactions: 0, transfers: 0, budgets: 0, recurring: 0, debts: 0, goals: 0 };
    const skipped = { wallets: 0, transactions: 0, transfers: 0, budgets: 0, recurring: 0, debts: 0, goals: 0 };

    try {
        await client.query('BEGIN');

        // --- Ví ---
        const walletIdMap = new Map();
        for (const wallet of data.wallets || []) {
            const existing = await client.query(
                `SELECT wallet_id FROM wallets WHERE user_id = $1 AND (client_ref = $2 OR name = $3) LIMIT 1`,
                [userId, wallet.client_ref || null, wallet.name]
            );
            if (existing.rows.length > 0) {
                walletIdMap.set(wallet.wallet_id, existing.rows[0].wallet_id);
                skipped.wallets += 1;
                continue;
            }
            const inserted = await client.query(
                `INSERT INTO wallets (user_id, name, type, currency, balance, note, client_ref)
                 VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING wallet_id`,
                [userId, wallet.name, wallet.type || 'CASH', wallet.currency || config.defaultCurrency,
                    Number(wallet.balance || 0), wallet.note || null, wallet.client_ref || null]
            );
            walletIdMap.set(wallet.wallet_id, inserted.rows[0].wallet_id);
            await client.query(
                `INSERT INTO wallet_members (wallet_id, user_id, role) VALUES ($1, $2, 'OWNER')
                 ON CONFLICT (wallet_id, user_id) DO NOTHING`,
                [inserted.rows[0].wallet_id, userId]
            );
            applied.wallets += 1;
        }

        const mapWalletId = (oldId) => walletIdMap.get(oldId) || null;

        // --- Giao dịch ---
        const transactionIdMap = new Map();
        for (const tx of data.transactions || []) {
            if (tx.deleted_at) continue; // không phục hồi giao dịch đã xoá
            const clientRef = tx.client_ref || `backup-${userId}-${tx.transaction_id}`;
            const existing = await client.query(
                'SELECT transaction_id FROM transactions WHERE user_id = $1 AND client_ref = $2',
                [userId, clientRef]
            );
            if (existing.rows.length > 0) {
                transactionIdMap.set(tx.transaction_id, existing.rows[0].transaction_id);
                skipped.transactions += 1;
                continue;
            }
            const categoryId = await resolveCategory(client, tx.category_name, tx.type);
            const inserted = await client.query(
                `INSERT INTO transactions
                   (user_id, category_id, amount, type, note, transaction_date, wallet_id, currency, client_ref)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING transaction_id`,
                [userId, categoryId, Number(tx.amount), tx.type, tx.note || null,
                    parseDateOnly(tx.transaction_date) || todayInVietnam(),
                    mapWalletId(tx.wallet_id), tx.currency || config.defaultCurrency, clientRef]
            );
            transactionIdMap.set(tx.transaction_id, inserted.rows[0].transaction_id);
            applied.transactions += 1;
        }

        // --- Ngân sách ---
        for (const budget of data.budgets || []) {
            const categoryId = await resolveCategory(client, budget.category_name, 'EXPENSE');
            const result = await client.query(
                `INSERT INTO budgets
                   (user_id, wallet_id, category_id, period, amount, currency, start_date, alert_threshold, rollover, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                 ON CONFLICT (user_id, category_id, period, start_date) DO NOTHING RETURNING budget_id`,
                [userId, mapWalletId(budget.wallet_id), categoryId, budget.period || 'MONTHLY',
                    Number(budget.amount), budget.currency || config.defaultCurrency,
                    parseDateOnly(budget.start_date) || todayInVietnam(),
                    Number(budget.alert_threshold || 80), budget.rollover === true, budget.is_active !== false]
            );
            if (result.rows.length > 0) applied.budgets += 1; else skipped.budgets += 1;
        }

        // --- Giao dịch định kỳ ---
        for (const item of data.recurring_transactions || []) {
            const categoryId = await resolveCategory(client, item.category_name, item.type);
            await client.query(
                `INSERT INTO recurring_transactions
                   (user_id, wallet_id, category_id, amount, type, frequency, interval_count, note,
                    currency, start_date, end_date, next_run_date, is_active)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
                [userId, mapWalletId(item.wallet_id), categoryId, Number(item.amount), item.type,
                    item.frequency || 'MONTHLY', Number(item.interval_count || 1), item.note || null,
                    item.currency || config.defaultCurrency,
                    parseDateOnly(item.start_date) || todayInVietnam(),
                    item.end_date ? parseDateOnly(item.end_date) : null,
                    parseDateOnly(item.next_run_date) || todayInVietnam(),
                    item.is_active !== false]
            );
            applied.recurring += 1;
        }

        // --- Nợ / cho vay ---
        for (const debt of data.debts || []) {
            const inserted = await client.query(
                `INSERT INTO debts
                   (user_id, counterparty, direction, principal, interest_rate, interest_type, term_months,
                    currency, start_date, due_date, status, note)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING debt_id`,
                [userId, debt.counterparty, debt.direction, Number(debt.principal),
                    Number(debt.interest_rate || 0), debt.interest_type || 'SIMPLE', Number(debt.term_months || 0),
                    debt.currency || config.defaultCurrency,
                    parseDateOnly(debt.start_date) || todayInVietnam(),
                    debt.due_date ? parseDateOnly(debt.due_date) : null,
                    debt.status || 'OPEN', debt.note || null]
            );
            for (const payment of (data.debt_payments || []).filter((item) => item.debt_id === debt.debt_id)) {
                await client.query(
                    `INSERT INTO debt_payments (debt_id, amount, principal_part, interest_part, wallet_id, paid_at, note)
                     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                    [inserted.rows[0].debt_id, Number(payment.amount), Number(payment.principal_part || 0),
                        Number(payment.interest_part || 0), mapWalletId(payment.wallet_id),
                        parseDateOnly(payment.paid_at) || todayInVietnam(), payment.note || null]
                );
            }
            applied.debts += 1;
        }

        // --- Mục tiêu tiết kiệm ---
        for (const goal of data.savings_goals || []) {
            const inserted = await client.query(
                `INSERT INTO savings_goals (user_id, wallet_id, name, target_amount, currency, target_date, status, note)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING goal_id`,
                [userId, mapWalletId(goal.wallet_id), goal.name, Number(goal.target_amount),
                    goal.currency || config.defaultCurrency,
                    goal.target_date ? parseDateOnly(goal.target_date) : null,
                    goal.status || 'ACTIVE', goal.note || null]
            );
            for (const contribution of (data.goal_contributions || []).filter((item) => item.goal_id === goal.goal_id)) {
                await client.query(
                    `INSERT INTO goal_contributions (goal_id, amount, wallet_id, contributed_at, note)
                     VALUES ($1, $2, $3, $4, $5)`,
                    [inserted.rows[0].goal_id, Number(contribution.amount), mapWalletId(contribution.wallet_id),
                        parseDateOnly(contribution.contributed_at) || todayInVietnam(), contribution.note || null]
                );
            }
            applied.goals += 1;
        }

        // --- Số dư ví/tổng tài sản được tính lại từ dữ liệu đã phục hồi ---
        const walletService = require('./walletService');
        await walletService.syncUserBalance(client, userId);

        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally {
        client.release();
    }

    return {
        message: 'Phục hồi dữ liệu thành công',
        mode,
        applied,
        skipped,
        restored_from: payload.exported_at || null
    };
}

module.exports = { exportAll, restore, VERSION };
