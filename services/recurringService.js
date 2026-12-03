const pool = require('../db');
const config = require('../config');
const { nextRunDate, todayInVietnam, parseDateOnly, FREQUENCIES } = require('../utils/dates');
const { badRequest, notFound } = require('../utils/errors');
const { parseId, parseOptionalId } = require('../utils/ids');
const { parsePagination } = require('../utils/query');

const MAX_GENERATED_PER_RUN = 60;
const TYPES = ['INCOME', 'EXPENSE'];

let walletService = null;
function wallets() {
    if (!walletService) walletService = require('./walletService');
    return walletService;
}

function mapRecurring(row) {
    return {
        recurring_id: row.recurring_id,
        user_id: row.user_id,
        wallet_id: row.wallet_id === null ? null : Number(row.wallet_id),
        wallet_name: row.wallet_name || null,
        category_id: Number(row.category_id),
        category_name: row.category_name,
        amount: Number(row.amount),
        type: row.type,
        frequency: row.frequency,
        interval_count: Number(row.interval_count),
        note: row.note,
        currency: row.currency,
        start_date: parseDateOnly(row.start_date),
        end_date: row.end_date ? parseDateOnly(row.end_date) : null,
        next_run_date: parseDateOnly(row.next_run_date),
        is_active: row.is_active,
        last_run_at: row.last_run_at
    };
}

function validatePayload(data, { partial = false } = {}) {
    if (!partial || data.type !== undefined) {
        const type = String(data.type || '').toUpperCase();
        if (!TYPES.includes(type)) throw badRequest('Loại giao dịch định kỳ phải là INCOME hoặc EXPENSE');
    }
    if (!partial || data.amount !== undefined) {
        if (!(Number(data.amount) > 0)) throw badRequest('Số tiền định kỳ phải lớn hơn 0');
    }
    if (!partial || data.frequency !== undefined) {
        const frequency = String(data.frequency || 'MONTHLY').toUpperCase();
        if (!FREQUENCIES.includes(frequency)) throw badRequest(`Tần suất phải là: ${FREQUENCIES.join(', ')}`);
    }
    if (data.interval_count !== undefined) {
        const interval = Number(data.interval_count);
        if (!(interval >= 1 && interval <= 60)) throw badRequest('Chu kỳ lặp phải trong khoảng 1-60');
    }
}

async function list(userId, query = {}) {
    const { page, limit, offset } = parsePagination(query);
    const params = [userId];
    let where = 'r.user_id = $1';
    if (String(query.include_inactive || '') !== 'true') where += ' AND r.is_active = TRUE';

    const { rows } = await pool.query(
        `SELECT r.*, c.name AS category_name, w.name AS wallet_name
         FROM recurring_transactions r
         JOIN categories c ON c.category_id = r.category_id
         LEFT JOIN wallets w ON w.wallet_id = r.wallet_id
         WHERE ${where}
         ORDER BY r.is_active DESC, r.next_run_date
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
    );
    const { rows: countRows } = await pool.query(
        `SELECT COUNT(*)::int AS total FROM recurring_transactions r WHERE ${where}`,
        params
    );

    const total = countRows[0].total;
    return {
        page,
        limit,
        total,
        total_pages: Math.max(1, Math.ceil(total / limit)),
        recurring: rows.map(mapRecurring),
        frequencies: FREQUENCIES
    };
}

async function getById(userId, recurringId, client = null) {
    const db = client || pool;
    const id = parseId(recurringId);
    if (!id) throw badRequest('ID giao dịch định kỳ không hợp lệ');
    const { rows } = await db.query(
        `SELECT r.*, c.name AS category_name FROM recurring_transactions r
         JOIN categories c ON c.category_id = r.category_id
         WHERE r.recurring_id = $1 AND r.user_id = $2`,
        [id, userId]
    );
    if (rows.length === 0) throw notFound('Không tìm thấy giao dịch định kỳ');
    return mapRecurring(rows[0]);
}

async function create(userId, data) {
    validatePayload(data);

    const categoryId = parseId(data.category_id);
    if (!categoryId) throw badRequest('Thiếu danh mục');
    const { rows: categoryRows } = await pool.query('SELECT * FROM categories WHERE category_id = $1', [categoryId]);
    if (categoryRows.length === 0) throw notFound('Không tìm thấy danh mục');

    const type = String(data.type).toUpperCase();
    if (categoryRows[0].type !== type) throw badRequest('Loại giao dịch không khớp với danh mục');

    const walletId = parseOptionalId(data.wallet_id) || await wallets().ensureDefaultWallet(userId, config.defaultCurrency);
    await wallets().assertWalletAccess(userId, walletId);

    const startDate = data.start_date || todayInVietnam();

    const { rows } = await pool.query(
        `INSERT INTO recurring_transactions
           (user_id, wallet_id, category_id, amount, type, frequency, interval_count, note,
            currency, start_date, end_date, next_run_date, is_active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *`,
        [
            userId, walletId, categoryId, Number(data.amount), type,
            String(data.frequency || 'MONTHLY').toUpperCase(), Number(data.interval_count || 1),
            data.note || null, String(data.currency || config.defaultCurrency).toUpperCase(),
            startDate, data.end_date || null,
            // Lần sinh đầu tiên là chính ngày bắt đầu, các lần sau theo tần suất
            startDate,
            data.is_active === undefined ? true : data.is_active === true || String(data.is_active) === 'true'
        ]
    );

    return {
        message: 'Đã tạo giao dịch định kỳ',
        recurring: mapRecurring({ ...rows[0], category_name: categoryRows[0].name })
    };
}

async function update(userId, recurringId, data) {
    validatePayload(data, { partial: true });
    const current = await getById(userId, recurringId);

    const fields = [];
    const params = [];
    const push = (column, value) => {
        params.push(value);
        fields.push(`${column} = $${params.length}`);
    };

    if (data.wallet_id !== undefined) {
        const walletId = parseOptionalId(data.wallet_id);
        if (walletId) await wallets().assertWalletAccess(userId, walletId);
        push('wallet_id', walletId);
    }
    if (data.category_id !== undefined) push('category_id', parseId(data.category_id));
    if (data.amount !== undefined) push('amount', Number(data.amount));
    if (data.type !== undefined) push('type', String(data.type).toUpperCase());
    if (data.frequency !== undefined) push('frequency', String(data.frequency).toUpperCase());
    if (data.interval_count !== undefined) push('interval_count', Number(data.interval_count));
    if (data.note !== undefined) push('note', data.note);
    if (data.currency !== undefined) push('currency', String(data.currency).toUpperCase());
    if (data.end_date !== undefined) push('end_date', data.end_date);
    if (data.next_run_date !== undefined) push('next_run_date', data.next_run_date);
    if (data.is_active !== undefined) push('is_active', data.is_active === true || String(data.is_active) === 'true');

    if (fields.length === 0) throw badRequest('Không có thông tin nào để cập nhật');

    params.push(current.recurring_id, userId);
    const { rows } = await pool.query(
        `UPDATE recurring_transactions SET ${fields.join(', ')}, updated_at = NOW()
         WHERE recurring_id = $${params.length - 1} AND user_id = $${params.length} RETURNING *`,
        params
    );
    return {
        message: 'Đã cập nhật giao dịch định kỳ',
        recurring: mapRecurring({ ...rows[0], category_name: current.category_name })
    };
}

async function remove(userId, recurringId) {
    const current = await getById(userId, recurringId);
    await pool.query('DELETE FROM recurring_transactions WHERE recurring_id = $1 AND user_id = $2', [current.recurring_id, userId]);
    return { message: 'Đã xóa giao dịch định kỳ' };
}

/**
 * Sinh các giao dịch đã tới hạn (cron gọi mỗi ngày).
 * Chạy lại không sinh trùng nhờ UNIQUE (recurring_id, run_date) trong recurring_runs.
 */
async function runDue({ asOf = todayInVietnam(), maxPerRun = MAX_GENERATED_PER_RUN } = {}) {
    const { rows } = await pool.query(
        `SELECT r.*, c.name AS category_name FROM recurring_transactions r
         JOIN categories c ON c.category_id = r.category_id
         WHERE r.is_active = TRUE AND r.next_run_date <= $1
         ORDER BY r.next_run_date`,
        [asOf]
    );

    const details = [];
    let generated = 0;

    for (const recurring of rows) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            let cursor = parseDateOnly(recurring.next_run_date);
            const endDate = recurring.end_date ? parseDateOnly(recurring.end_date) : null;
            let count = 0;

            while (cursor <= asOf && count < maxPerRun && (!endDate || cursor <= endDate)) {
                const runInsert = await client.query(
                    `INSERT INTO recurring_runs (recurring_id, run_date, status)
                     VALUES ($1, $2, 'DONE')
                     ON CONFLICT (recurring_id, run_date) DO NOTHING
                     RETURNING run_id`,
                    [recurring.recurring_id, cursor]
                );

                if (runInsert.rows.length === 0) {
                    // Ngày này đã sinh trước đó (chạy lại cron) - chỉ tiến con trỏ
                    count += 1;
                } else {
                    const transactionService = require('./transactionService');
                    const result = await transactionService.create(recurring.user_id, {
                        category_id: recurring.category_id,
                        wallet_id: recurring.wallet_id,
                        amount: recurring.amount,
                        type: recurring.type,
                        note: recurring.note || `Giao dịch định kỳ #${recurring.recurring_id}`,
                        transaction_date: cursor,
                        currency: recurring.currency
                    }, { client });

                    await client.query(
                        'UPDATE recurring_runs SET transaction_id = $1 WHERE run_id = $2',
                        [result.transaction.transaction_id, runInsert.rows[0].run_id]
                    );
                    generated += 1;
                    count += 1;
                }

                const step = nextRunDate(cursor, recurring.frequency, recurring.interval_count);
                if (!step) break;
                cursor = step;
            }

            const nextDate = endDate && cursor > endDate ? endDate : cursor;
            await client.query(
                `UPDATE recurring_transactions
                 SET next_run_date = $1, last_run_at = NOW(),
                     is_active = CASE WHEN $2::date IS NOT NULL AND $1::date > $2::date THEN FALSE ELSE is_active END,
                     updated_at = NOW()
                 WHERE recurring_id = $3`,
                [nextDate, endDate, recurring.recurring_id]
            );

            await client.query('COMMIT');
            details.push({ recurring_id: recurring.recurring_id, generated: count, next_run_date: nextDate });
        } catch (err) {
            await client.query('ROLLBACK');
            console.error(`Sinh giao dịch định kỳ #${recurring.recurring_id} thất bại:`, err.message);
            await pool.query(
                `INSERT INTO recurring_runs (recurring_id, run_date, status, message)
                 VALUES ($1, $2, 'FAILED', $3) ON CONFLICT (recurring_id, run_date) DO NOTHING`,
                [recurring.recurring_id, asOf, String(err.message).slice(0, 250)]
            );
            details.push({ recurring_id: recurring.recurring_id, generated: 0, error: err.message });
        } finally {
            client.release();
        }
    }

    return { as_of: asOf, processed: rows.length, generated, details };
}

/** Lịch sử các lần sinh giao dịch định kỳ. */
async function listRuns(userId, recurringId, query = {}) {
    const current = await getById(userId, recurringId);
    const { limit, offset, page } = parsePagination(query);
    const { rows } = await pool.query(
        `SELECT rr.*, t.amount, t.type, t.transaction_date
         FROM recurring_runs rr
         LEFT JOIN transactions t ON t.transaction_id = rr.transaction_id
         WHERE rr.recurring_id = $1
         ORDER BY rr.run_date DESC LIMIT $2 OFFSET $3`,
        [current.recurring_id, limit, offset]
    );
    return { recurring_id: current.recurring_id, page, limit, runs: rows };
}

module.exports = { list, create, update, remove, runDue, listRuns, getById, mapRecurring, MAX_GENERATED_PER_RUN };
