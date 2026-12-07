const pool = require('../db');
const { TRANSACTION_SCOPE } = require('./scope');
const insightMath = require('./insightMath');
const reportMath = require('./reportMath');
const budgetService = require('./budgetService');
const { monthRange, previousPeriodRange, addMonths, todayInVietnam, monthsBetween } = require('../utils/dates');

const TREND_MONTHS = 3;
const TREND_CATEGORIES = 6;
const TOP_CATEGORIES = 10;

/** Tổng thu/chi của một khoảng ngày (theo phạm vi ví người dùng thấy). */
async function totalsIn(userId, from, to) {
    const { rows } = await pool.query(
        `SELECT COALESCE(SUM(CASE WHEN t.type = 'INCOME' THEN t.amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' THEN t.amount ELSE 0 END), 0) AS expense,
                COUNT(*)::int AS transaction_count
         FROM transactions t
         WHERE ${TRANSACTION_SCOPE} AND t.deleted_at IS NULL AND t.transaction_date BETWEEN $2 AND $3`,
        [userId, from, to]
    );
    return {
        income: Number(rows[0].income),
        expense: Number(rows[0].expense),
        transaction_count: Number(rows[0].transaction_count)
    };
}

/** Chi tiêu theo danh mục trong khoảng ngày, kèm tỉ trọng trên tổng chi. */
async function expenseByCategory(userId, from, to, limit = TOP_CATEGORIES) {
    const { rows } = await pool.query(
        `SELECT t.category_id, c.name, COALESCE(SUM(t.amount), 0) AS total_amount, COUNT(*)::int AS transaction_count
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${TRANSACTION_SCOPE} AND t.deleted_at IS NULL AND t.type = 'EXPENSE'
           AND t.transaction_date BETWEEN $2 AND $3
         GROUP BY t.category_id, c.name
         ORDER BY total_amount DESC
         LIMIT $4`,
        [userId, from, to, limit]
    );

    const total = rows.reduce((sum, row) => sum + Number(row.total_amount), 0);
    return rows.map((row) => ({
        category_id: Number(row.category_id),
        name: row.name,
        total_amount: Number(row.total_amount),
        transaction_count: Number(row.transaction_count),
        share_percent: total > 0 ? Number(((Number(row.total_amount) / total) * 100).toFixed(2)) : 0
    }));
}

/** Chuỗi chi tiêu theo tháng của vài danh mục, đã bù tháng không có giao dịch bằng 0. */
async function categoryTrends(userId, categoryIds, from, to) {
    if (categoryIds.length === 0) return [];

    const { rows } = await pool.query(
        `SELECT t.category_id, c.name, to_char(date_trunc('month', t.transaction_date), 'YYYY-MM') AS month,
                COALESCE(SUM(t.amount), 0) AS total_amount
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${TRANSACTION_SCOPE} AND t.deleted_at IS NULL AND t.type = 'EXPENSE'
           AND t.transaction_date BETWEEN $2 AND $3 AND t.category_id = ANY($4::int[])
         GROUP BY t.category_id, c.name, 3
         ORDER BY 3`,
        [userId, from, to, categoryIds]
    );

    const months = monthsBetween(from, to);
    return categoryIds.map((categoryId) => {
        const mine = rows.filter((row) => Number(row.category_id) === Number(categoryId));
        const name = mine.length > 0 ? mine[0].name : `Danh mục #${categoryId}`;
        return {
            category_id: Number(categoryId),
            name,
            months: months.map((month) => {
                const hit = mine.find((row) => row.month === month);
                return { month, total_amount: hit ? Number(hit.total_amount) : 0 };
            })
        };
    });
}

/** Danh mục làm chi tiêu tăng nhiều nhất so với kỳ trước. */
async function categoryChanges(userId, currentStart, currentEnd, previousStart, previousEnd) {
    const { rows } = await pool.query(
        `SELECT t.category_id, c.name,
                COALESCE(SUM(t.amount) FILTER (WHERE t.transaction_date BETWEEN $2 AND $3), 0) AS current_amount,
                COALESCE(SUM(t.amount) FILTER (WHERE t.transaction_date BETWEEN $4 AND $5), 0) AS previous_amount
         FROM transactions t JOIN categories c ON c.category_id = t.category_id
         WHERE ${TRANSACTION_SCOPE} AND t.deleted_at IS NULL AND t.type = 'EXPENSE'
           AND t.transaction_date BETWEEN $4 AND $3
         GROUP BY t.category_id, c.name
         HAVING COALESCE(SUM(t.amount) FILTER (WHERE t.transaction_date BETWEEN $2 AND $3), 0)
              > COALESCE(SUM(t.amount) FILTER (WHERE t.transaction_date BETWEEN $4 AND $5), 0)
         ORDER BY (COALESCE(SUM(t.amount) FILTER (WHERE t.transaction_date BETWEEN $2 AND $3), 0)
                 - COALESCE(SUM(t.amount) FILTER (WHERE t.transaction_date BETWEEN $4 AND $5), 0)) DESC
         LIMIT 5`,
        [userId, currentStart, currentEnd, previousStart, previousEnd]
    );
    return rows.map((row) => ({
        category_id: Number(row.category_id),
        name: row.name,
        current_amount: Number(row.current_amount),
        previous_amount: Number(row.previous_amount),
        increase_amount: Number(row.current_amount) - Number(row.previous_amount),
        increase_percent: Number(row.previous_amount) > 0
            ? Number((((Number(row.current_amount) - Number(row.previous_amount)) / Number(row.previous_amount)) * 100).toFixed(2))
            : null
    }));
}

/**
 * Gợi ý tài chính cho một tháng: tỉ lệ tiết kiệm, chi tiêu so với tháng trước,
 * danh mục chi nhiều / đang tăng, cảnh báo ngân sách và dự báo cuối tháng.
 */
async function insights(userId, query = {}) {
    const range = monthRange(query.month);
    const previous = previousPeriodRange('MONTHLY', range.start);
    const trendStart = addMonths(range.start, -(TREND_MONTHS - 1));

    const [totals, previousTotals, categories, budgetList, categoryChangesList] = await Promise.all([
        totalsIn(userId, range.start, range.end),
        totalsIn(userId, previous.start, previous.end),
        expenseByCategory(userId, range.start, range.end, TOP_CATEGORIES),
        budgetService.list(userId, { on_date: range.end }),
        categoryChanges(userId, range.start, range.end, previous.start, previous.end)
    ]);

    const trends = await categoryTrends(
        userId,
        categories.slice(0, TREND_CATEGORIES).map((category) => category.category_id),
        trendStart,
        range.end
    );

    const today = todayInVietnam();
    const isCurrentMonth = range.month === today.slice(0, 7);
    const daysElapsed = isCurrentMonth ? Number(today.slice(8, 10)) : range.days_in_month;

    const forecast = reportMath.forecastMonthEnd({
        spentSoFar: totals.expense,
        daysElapsed,
        daysInMonth: range.days_in_month
    });

    const result = insightMath.buildInsights({
        month: range.month,
        totals,
        previous: previousTotals,
        categories,
        category_trends: trends,
        category_changes: categoryChangesList,
        budgets: budgetList.budgets.map((budget) => ({
            category_id: budget.category_id,
            category_name: budget.category_name,
            limit: budget.limit,
            spent: budget.spent,
            percent_used: budget.percent_used,
            remaining: budget.remaining,
            level: budget.level
        })),
        forecast
    });

    return {
        ...result,
        period: { from: range.start, to: range.end, days_in_month: range.days_in_month },
        previous_period: previous,
        forecast,
        top_categories: categories,
        category_trends: trends,
        category_changes: categoryChangesList,
        budget_totals: budgetList.totals
    };
}

module.exports = { insights, totalsIn, expenseByCategory, categoryTrends, categoryChanges, TREND_MONTHS };
