const pool = require('../db');
const config = require('../config');
const { TRANSACTION_SCOPE } = require('./scope');
const { budgetStatus, rolloverOut, envelopePlan } = require('./budgetMath');
const { badRequest, notFound, conflict } = require('../utils/errors');
const { parseId, parseOptionalId } = require('../utils/ids');
const { todayInVietnam, periodRange, previousPeriodRange, parseDateOnly, monthRange, PERIODS } = require('../utils/dates');

let walletService = null;
function wallets() {
    if (!walletService) walletService = require('./walletService');
    return walletService;
}

const DEFAULT_ENVELOPE_PERIODS = 6;
const MAX_ENVELOPE_PERIODS = 12;
// Đơn vị date_trunc của Postgres tương ứng kỳ ngân sách (tuần tính từ thứ Hai, khớp startOfWeek)
const PERIOD_UNITS = { WEEKLY: 'week', MONTHLY: 'month', QUARTERLY: 'quarter', YEARLY: 'year' };

/** Tiền đã chi của một danh mục trong khoảng ngày (theo phạm vi ví người dùng thấy). */
async function spentIn(userId, { categoryId, walletId = null, from, to }, client = null) {
    const db = client || pool;
    const params = [userId, categoryId, from, to];
    let sql = `SELECT COALESCE(SUM(t.amount), 0) AS spent
               FROM transactions t
               WHERE ${TRANSACTION_SCOPE} AND t.deleted_at IS NULL AND t.type = 'EXPENSE'
                 AND t.category_id = $2 AND t.transaction_date BETWEEN $3 AND $4`;
    if (walletId) {
        params.push(walletId);
        sql += ` AND t.wallet_id = $${params.length}`;
    }
    const { rows } = await db.query(sql, params);
    return Number(rows[0].spent);
}

/** Kỳ đang áp dụng của ngân sách: kỳ chứa hôm nay, hoặc kỳ chứa ngày bắt đầu nếu chưa tới. */
function activeAnchor(budget, onDate = todayInVietnam()) {
    const start = parseDateOnly(budget.start_date);
    if (!start) return onDate;
    return onDate >= start ? onDate : start;
}

function mapBudget(row) {
    return {
        budget_id: row.budget_id,
        user_id: row.user_id,
        wallet_id: row.wallet_id === null ? null : Number(row.wallet_id),
        wallet_name: row.wallet_name || null,
        category_id: Number(row.category_id),
        category_name: row.category_name,
        period: row.period,
        amount: Number(row.amount),
        currency: row.currency,
        start_date: row.start_date,
        alert_threshold: Number(row.alert_threshold),
        rollover: row.rollover,
        is_active: row.is_active
    };
}

/** Gắn thêm số liệu kỳ hiện tại, cảnh báo và rollover cho một ngân sách. */
async function decorate(budget, onDate = todayInVietnam(), client = null) {
    const anchor = activeAnchor(budget, onDate);
    const range = periodRange(budget.period, anchor);
    const prevRange = previousPeriodRange(budget.period, anchor);

    const spent = await spentIn(budget.user_id, {
        categoryId: budget.category_id,
        walletId: budget.wallet_id,
        from: range.start,
        to: range.end
    }, client);

    let rolloverIn = 0;
    if (budget.rollover) {
        const prevSpent = await spentIn(budget.user_id, {
            categoryId: budget.category_id,
            walletId: budget.wallet_id,
            from: prevRange.start,
            to: prevRange.end
        }, client);
        rolloverIn = rolloverOut({ amount: budget.amount, spent: prevSpent });
    }

    const status = budgetStatus({
        amount: budget.amount,
        spent,
        rollover_in: rolloverIn,
        alert_threshold: budget.alert_threshold
    });

    const base = mapBudget(budget);

    return {
        ...base,
        period_start: range.start,
        period_end: range.end,
        previous_period: prevRange,
        rollover_in: rolloverIn,
        rollover_out: rolloverOut({ amount: budget.amount, spent, rollover_in: rolloverIn }),
        ...status,
        warning_message: status.level === 'EXCEEDED'
            ? `Đã vượt ngân sách ${base.category_name} ${Math.abs(status.remaining).toLocaleString('vi-VN')} ${base.currency}`
            : (status.level === 'WARNING'
                ? `Đã dùng ${status.percent_used}% ngân sách ${base.category_name}`
                : null)
    };
}

async function list(userId, query = {}) {
    const params = [userId];
    let where = 'b.user_id = $1';
    if (query.period) {
        params.push(String(query.period).toUpperCase());
        where += ` AND b.period = $${params.length}`;
    }
    if (String(query.include_inactive || '') !== 'true') where += ' AND b.is_active = TRUE';

    const { rows } = await pool.query(
        `SELECT b.*, c.name AS category_name, c.type AS category_type, w.name AS wallet_name
         FROM budgets b
         JOIN categories c ON c.category_id = b.category_id
         LEFT JOIN wallets w ON w.wallet_id = b.wallet_id
         WHERE ${where}
         ORDER BY b.period, c.name`,
        params
    );

    const budgets = [];
    for (const row of rows) {
        budgets.push(await decorate(row, query.on_date || todayInVietnam()));
    }

    const alerts = budgets.filter((budget) => budget.alert);
    return {
        budgets,
        alerts,
        alert_count: alerts.length,
        totals: {
            budgeted: Number(budgets.reduce((sum, budget) => sum + budget.limit, 0).toFixed(2)),
            spent: Number(budgets.reduce((sum, budget) => sum + budget.spent, 0).toFixed(2))
        }
    };
}

function validateBudgetPayload(data, { partial = false } = {}) {
    const period = data.period === undefined ? 'MONTHLY' : String(data.period).toUpperCase();
    if (!PERIODS.includes(period)) throw badRequest(`Kỳ ngân sách phải là: ${PERIODS.join(', ')}`);

    const amount = data.amount === undefined ? null : Number(data.amount);
    if (!partial && !(amount > 0)) throw badRequest('Số tiền ngân sách phải lớn hơn 0');

    const threshold = data.alert_threshold === undefined ? 80 : Number(data.alert_threshold);
    if (!(threshold >= 1 && threshold <= 100)) throw badRequest('Ngưỡng cảnh báo phải trong khoảng 1-100');

    return { period, amount, threshold };
}

async function create(userId, data) {
    const categoryId = parseId(data.category_id);
    if (!categoryId) throw badRequest('Thiếu danh mục ngân sách');
    const { rows: categoryRows } = await pool.query('SELECT * FROM categories WHERE category_id = $1', [categoryId]);
    if (categoryRows.length === 0) throw notFound('Không tìm thấy danh mục');
    if (categoryRows[0].type !== 'EXPENSE') throw badRequest('Chỉ đặt ngân sách cho danh mục chi tiêu');

    const { period, amount, threshold } = validateBudgetPayload(data);
    const walletId = parseOptionalId(data.wallet_id);
    if (walletId) await wallets().assertWalletAccess(userId, walletId);

    try {
        const { rows } = await pool.query(
            `INSERT INTO budgets
               (user_id, wallet_id, category_id, period, amount, currency, start_date, alert_threshold, rollover)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
            [
                userId, walletId, categoryId, period, amount,
                String(data.currency || config.defaultCurrency).toUpperCase(),
                data.start_date || todayInVietnam(),
                threshold,
                data.rollover === true || String(data.rollover) === 'true'
            ]
        );
        const decorated = await decorate({ ...rows[0], category_name: categoryRows[0].name });
        return { message: 'Đã tạo ngân sách', budget: decorated };
    } catch (err) {
        // 23505: unique_violation - đã có ngân sách cho danh mục + kỳ + ngày bắt đầu này
        if (err.code === '23505') throw conflict('Đã có ngân sách cho danh mục này trong cùng kỳ');
        throw err;
    }
}

async function update(userId, budgetId, data) {
    const id = parseId(budgetId);
    if (!id) throw badRequest('ID ngân sách không hợp lệ');

    const { rows } = await pool.query('SELECT * FROM budgets WHERE budget_id = $1 AND user_id = $2', [id, userId]);
    if (rows.length === 0) throw notFound('Không tìm thấy ngân sách');

    const fields = [];
    const params = [];
    const push = (column, value) => {
        params.push(value);
        fields.push(`${column} = $${params.length}`);
    };

    if (data.amount !== undefined) {
        if (!(Number(data.amount) > 0)) throw badRequest('Số tiền ngân sách phải lớn hơn 0');
        push('amount', Number(data.amount));
    }
    if (data.period !== undefined) {
        const period = String(data.period).toUpperCase();
        if (!PERIODS.includes(period)) throw badRequest(`Kỳ ngân sách phải là: ${PERIODS.join(', ')}`);
        push('period', period);
    }
    if (data.alert_threshold !== undefined) {
        const threshold = Number(data.alert_threshold);
        if (!(threshold >= 1 && threshold <= 100)) throw badRequest('Ngưỡng cảnh báo phải trong khoảng 1-100');
        push('alert_threshold', threshold);
    }
    if (data.rollover !== undefined) push('rollover', data.rollover === true || String(data.rollover) === 'true');
    if (data.is_active !== undefined) push('is_active', data.is_active === true || String(data.is_active) === 'true');
    if (data.start_date !== undefined) push('start_date', data.start_date);
    if (data.currency !== undefined) push('currency', String(data.currency).toUpperCase());

    if (fields.length === 0) throw badRequest('Không có thông tin nào để cập nhật');

    params.push(id);
    const updated = await pool.query(
        `UPDATE budgets SET ${fields.join(', ')}, updated_at = NOW() WHERE budget_id = $${params.length} RETURNING *`,
        params
    );
    const decorated = await decorate(updated.rows[0]);
    return { message: 'Đã cập nhật ngân sách', budget: decorated };
}

async function remove(userId, budgetId) {
    const id = parseId(budgetId);
    if (!id) throw badRequest('ID ngân sách không hợp lệ');
    const { rowCount } = await pool.query('DELETE FROM budgets WHERE budget_id = $1 AND user_id = $2', [id, userId]);
    if (rowCount === 0) throw notFound('Không tìm thấy ngân sách');
    return { message: 'Đã xóa ngân sách' };
}

/** Cảnh báo ngân sách sau khi thêm/sửa một giao dịch chi (>= ngưỡng hoặc vượt). */
async function warningsForTransaction(userId, { categoryId, walletId, date }) {
    const { rows } = await pool.query(
        `SELECT b.*, c.name AS category_name FROM budgets b
         JOIN categories c ON c.category_id = b.category_id
         WHERE b.user_id = $1 AND b.category_id = $2 AND b.is_active = TRUE
           AND (b.wallet_id IS NULL OR b.wallet_id = $3)`,
        [userId, categoryId, walletId || null]
    );

    const warnings = [];
    for (const row of rows) {
        const decorated = await decorate(row, date || todayInVietnam());
        if (decorated.alert) {
            warnings.push({
                budget_id: decorated.budget_id,
                category_id: decorated.category_id,
                category_name: decorated.category_name,
                level: decorated.level,
                percent_used: decorated.percent_used,
                remaining: decorated.remaining,
                limit: decorated.limit,
                message: decorated.warning_message
            });
        }
    }
    return warnings;
}

/** Tổng hợp cảnh báo của mọi ngân sách đang hoạt động. */
async function alerts(userId, query = {}) {
    const result = await list(userId, { ...query, include_inactive: 'false' });
    return {
        alert_count: result.alert_count,
        alerts: result.alerts.map((budget) => ({
            budget_id: budget.budget_id,
            category_id: budget.category_id,
            category_name: budget.category_name,
            period: budget.period,
            level: budget.level,
            percent_used: budget.percent_used,
            spent: budget.spent,
            limit: budget.limit,
            remaining: budget.remaining,
            message: budget.warning_message
        }))
    };
}

/**
 * Tiền đã chi gom theo đầu kỳ (một truy vấn cho mỗi ngân sách).
 * @returns {Map<string, number>} khoá là ngày đầu kỳ 'YYYY-MM-DD' theo startOfWeek/startOfMonth/startOfQuarter
 */
async function spentByPeriodStart(userId, { categoryId, walletId = null, from, to, unit }) {
    const params = [unit, userId, categoryId, from, to];
    let sql = `SELECT to_char(date_trunc($1, t.transaction_date), 'YYYY-MM-DD') AS bucket,
                      COALESCE(SUM(t.amount), 0) AS spent
               FROM transactions t
               WHERE ${TRANSACTION_SCOPE} AND t.deleted_at IS NULL AND t.type = 'EXPENSE'
                 AND t.category_id = $3 AND t.transaction_date BETWEEN $4 AND $5`;
    if (walletId) {
        params.push(walletId);
        sql += ` AND t.wallet_id = $${params.length}`;
    }
    sql += ' GROUP BY 1';

    const { rows } = await pool.query(sql, params);
    const map = new Map();
    rows.forEach((row) => map.set(String(row.bucket), Number(row.spent)));
    return map;
}

/**
 * Ngân sách chuyển tiếp (envelope): phần chưa dùng của nhiều kỳ trước cộng dồn vào kỳ đang xem.
 * Chỉ áp dụng cho ngân sách đang hoạt động và đã bật rollover.
 */
async function envelopes(userId, query = {}) {
    const range = monthRange(query.month);
    const anchor = range.end;
    const periods = Math.min(Math.max(Number(query.periods) || DEFAULT_ENVELOPE_PERIODS, 1), MAX_ENVELOPE_PERIODS);

    const { rows } = await pool.query(
        `SELECT b.*, c.name AS category_name, w.name AS wallet_name
         FROM budgets b
         JOIN categories c ON c.category_id = b.category_id
         LEFT JOIN wallets w ON w.wallet_id = b.wallet_id
         WHERE b.user_id = $1 AND b.is_active = TRUE AND b.rollover = TRUE
         ORDER BY c.name`,
        [userId]
    );

    const envelopes = [];
    for (const row of rows) {
        const budget = mapBudget(row);
        const startDate = parseDateOnly(budget.start_date);
        const current = periodRange(budget.period, activeAnchor(budget, anchor));

        const pastRanges = [];
        let cursor = current.start;
        for (let index = 0; index < periods; index += 1) {
            const previous = previousPeriodRange(budget.period, cursor);
            pastRanges.unshift(previous);
            cursor = previous.start;
        }

        const spentMap = await spentByPeriodStart(userId, {
            categoryId: budget.category_id,
            walletId: budget.wallet_id,
            from: pastRanges[0].start,
            to: current.end,
            unit: PERIOD_UNITS[budget.period] || 'month'
        });

        const pastSpent = pastRanges.map((item) => (startDate && item.end < startDate ? 0 : (spentMap.get(item.start) || 0)));
        const currentSpent = spentMap.get(current.start) || 0;

        const plan = envelopePlan({
            amount: budget.amount,
            past_spent: pastSpent,
            current_spent: currentSpent,
            alert_threshold: budget.alert_threshold
        });

        envelopes.push({
            ...budget,
            period_start: current.start,
            period_end: current.end,
            past_periods: pastRanges.map((item, index) => ({ ...item, spent: pastSpent[index] })),
            carry_in: plan.carry_in,
            limit: plan.current.limit,
            spent: plan.current.spent,
            remaining: plan.current.remaining,
            percent_used: plan.current.percent_used,
            level: plan.current.level,
            alert: plan.current.alert,
            rollover_out: plan.current.rollover_out,
            warning_message: plan.current.level === 'EXCEEDED'
                ? `Đã vượt hạn mức ${budget.category_name} ${Math.abs(plan.current.remaining).toLocaleString('vi-VN')} ${budget.currency}`
                : (plan.current.level === 'WARNING'
                    ? `Đã dùng ${plan.current.percent_used}% hạn mức ${budget.category_name}`
                    : null)
        });
    }

    const totals = envelopes.reduce((acc, item) => ({
        base: Number((acc.base + item.amount).toFixed(2)),
        carry_in: Number((acc.carry_in + item.carry_in).toFixed(2)),
        limit: Number((acc.limit + item.limit).toFixed(2)),
        spent: Number((acc.spent + item.spent).toFixed(2)),
        remaining: Number((acc.remaining + item.remaining).toFixed(2))
    }), { base: 0, carry_in: 0, limit: 0, spent: 0, remaining: 0 });

    return {
        month: range.month,
        period: range,
        periods,
        envelope_count: envelopes.length,
        alert_count: envelopes.filter((item) => item.alert).length,
        envelopes,
        totals
    };
}

module.exports = { list, create, update, remove, alerts, warningsForTransaction, decorate, spentIn, envelopes, activeAnchor };
