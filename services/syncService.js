const pool = require('../db');
const transactionService = require('./transactionService');
const walletService = require('./walletService');
const { TRANSACTION_SCOPE, WALLET_SCOPE } = require('./scope');
const { badRequest } = require('../utils/errors');
const { parseDateOnly, todayInVietnam } = require('../utils/dates');

const OPERATIONS = ['UPSERT_TRANSACTION', 'DELETE_TRANSACTION', 'UPSERT_WALLET'];

function serverTime() {
    return new Date().toISOString();
}

/**
 * Lấy thay đổi từ server kể từ mốc thời gian (đồng bộ offline-first).
 * Trả cả bản ghi đã xoá mềm để app xoá khỏi bộ nhớ đệm.
 */
async function pull(userId, query = {}) {
    const since = parseDateOnly(query.since) ? `${parseDateOnly(query.since)}T00:00:00.000Z` : '1970-01-01T00:00:00.000Z';

    const transactions = await pool.query(
        `SELECT t.*, c.name AS category_name FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${TRANSACTION_SCOPE} AND t.updated_at > $2
         ORDER BY t.updated_at LIMIT 1000`,
        [userId, since]
    );
    const wallets = await pool.query(
        `SELECT w.* FROM wallets w WHERE ${WALLET_SCOPE} AND w.updated_at > $2 ORDER BY w.updated_at LIMIT 500`,
        [userId, since]
    );
    const budgets = await pool.query(
        `SELECT b.*, c.name AS category_name FROM budgets b
         JOIN categories c ON c.category_id = b.category_id
         WHERE b.user_id = $1 AND b.updated_at > $2 LIMIT 500`,
        [userId, since]
    );
    const goals = await pool.query(
        'SELECT * FROM savings_goals WHERE user_id = $1 AND updated_at > $2 LIMIT 500',
        [userId, since]
    );
    const debts = await pool.query(
        'SELECT * FROM debts WHERE user_id = $1 AND updated_at > $2 LIMIT 500',
        [userId, since]
    );
    const categories = await pool.query('SELECT * FROM categories ORDER BY category_id');

    const changed = transactions.rows.filter((row) => !row.deleted_at).map(transactionService.mapTransaction);
    const deleted = transactions.rows.filter((row) => row.deleted_at).map((row) => row.transaction_id);
    const { rows: balanceRows } = await pool.query('SELECT COALESCE(balance, 0) AS balance FROM users WHERE user_id = $1', [userId]);

    return {
        server_time: serverTime(),
        since,
        balance: Number(balanceRows[0] ? balanceRows[0].balance : 0),
        changed: {
            transactions: changed,
            wallets: wallets.rows.map((row) => ({ ...row, balance: Number(row.balance) })),
            budgets: budgets.rows.map((row) => ({ ...row, amount: Number(row.amount) })),
            savings_goals: goals.rows.map((row) => ({ ...row, target_amount: Number(row.target_amount) })),
            debts: debts.rows.map((row) => ({ ...row, principal: Number(row.principal) }))
        },
        deleted: { transactions: deleted },
        categories: categories.rows
    };
}

/**
 * Đẩy các thao tác ghi từ app (đã làm khi offline) lên server.
 * Mỗi thao tác mang client_ref nên gửi lại nhiều lần cũng không tạo dữ liệu trùng.
 * @param {{device_id?: string, operations: Array<{op: string, client_ref?: string, payload?: Object}>}} body
 */
async function push(userId, body = {}) {
    const operations = Array.isArray(body.operations) ? body.operations : [];
    if (operations.length === 0) throw badRequest('Không có thao tác nào để đồng bộ');
    if (operations.length > 200) throw badRequest('Mỗi lần chỉ đồng bộ tối đa 200 thao tác');

    const results = [];

    for (const operation of operations) {
        const op = String(operation.op || '').toUpperCase();
        const payload = operation.payload || {};

        try {
            if (!OPERATIONS.includes(op)) throw badRequest(`Thao tác không hỗ trợ: ${operation.op}`);

            if (op === 'UPSERT_TRANSACTION') {
                const result = await transactionService.create(userId, {
                    ...payload,
                    client_ref: operation.client_ref || payload.client_ref,
                    transaction_date: payload.transaction_date || todayInVietnam()
                });
                results.push({
                    op,
                    client_ref: operation.client_ref || payload.client_ref || null,
                    status: result.pending_approval ? 'PENDING_APPROVAL' : (result.duplicated ? 'SKIPPED' : 'APPLIED'),
                    transaction_id: result.transaction ? result.transaction.transaction_id : null,
                    approval_id: result.approval_request ? result.approval_request.approval_id : null
                });
            } else if (op === 'DELETE_TRANSACTION') {
                const result = await transactionService.remove(userId, payload.transaction_id);
                results.push({ op, client_ref: operation.client_ref || null, status: 'APPLIED', balance: result.balance });
            } else if (op === 'UPSERT_WALLET') {
                const result = await walletService.createWallet(userId, {
                    ...payload,
                    client_ref: operation.client_ref || payload.client_ref
                });
                results.push({
                    op,
                    client_ref: operation.client_ref || payload.client_ref || null,
                    status: result.duplicated ? 'SKIPPED' : 'APPLIED',
                    wallet_id: result.wallet.wallet_id
                });
            }
        } catch (err) {
            results.push({
                op: operation.op,
                client_ref: operation.client_ref || null,
                status: 'FAILED',
                message: err.message
            });
        }
    }

    const syncState = await pull(userId, { since: body.since });

    return {
        server_time: syncState.server_time,
        device_id: body.device_id || null,
        applied: results.filter((item) => item.status === 'APPLIED').length,
        skipped: results.filter((item) => item.status === 'SKIPPED').length,
        pending_approvals: results.filter((item) => item.status === 'PENDING_APPROVAL').length,
        failed: results.filter((item) => item.status === 'FAILED').length,
        results,
        server_state: {
            balance: syncState.balance,
            server_time: syncState.server_time,
            changed: syncState.changed,
            deleted: syncState.deleted,
            categories: syncState.categories
        }
    };
}

module.exports = { pull, push, OPERATIONS };
