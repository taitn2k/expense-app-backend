const pool = require('../db');
const config = require('../config');
const { TRANSACTION_SCOPE } = require('./scope');
const reportMath = require('./reportMath');
const { parsePagination, parseAmountRange, money } = require('../utils/query');
const { parseId, parseOptionalId } = require('../utils/ids');
const {
    todayInVietnam, monthRange, periodRange, previousPeriodRange, addDays,
    startOfMonth, endOfMonth, daysInMonth, diffDays, monthsBetween
} = require('../utils/dates');

/** Điều kiện lọc chung của báo cáo (bám theo phạm vi ví người dùng thấy). */
function buildFilters(userId, query = {}, { from, to } = {}) {
    const params = [userId];
    const conditions = [TRANSACTION_SCOPE, 't.deleted_at IS NULL'];
    // month=YYYY-MM (app gửi khi chọn tháng ở màn hình báo cáo): lấy trọn tháng đó. Trước đây tham
    // số này bị bỏ qua nên chọn tháng nào cũng ra dữ liệu từ đầu tháng hiện tại tới hôm nay.
    const month = /^\d{4}-\d{2}$/.test(String(query.month || '').trim()) ? monthRange(String(query.month).trim()) : null;
    const rangeFrom = from || query.from || (month ? month.start : startOfMonth(todayInVietnam()));
    const rangeTo = to || query.to || (month ? month.end : todayInVietnam());

    params.push(rangeFrom, rangeTo);
    conditions.push(`t.transaction_date BETWEEN $${params.length - 1} AND $${params.length}`);

    const walletId = parseOptionalId(query.wallet_id);
    if (walletId) {
        params.push(walletId);
        conditions.push(`t.wallet_id = $${params.length}`);
    }
    const categoryId = parseOptionalId(query.category_id);
    if (categoryId) {
        params.push(categoryId);
        conditions.push(`t.category_id = $${params.length}`);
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

    return { params, where: conditions.join(' AND '), from: rangeFrom, to: rangeTo };
}

/** Tổng thu/chi trong một khoảng ngày. */
async function totals(userId, { from, to }, query = {}) {
    const { params, where } = buildFilters(userId, query, { from, to });
    const { rows } = await pool.query(
        `SELECT
           COALESCE(SUM(CASE WHEN t.type = 'INCOME' THEN t.amount ELSE 0 END), 0) AS income,
           COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' THEN t.amount ELSE 0 END), 0) AS expense,
           COUNT(*)::int AS transaction_count
         FROM transactions t WHERE ${where}`,
        params
    );
    const income = Number(rows[0].income);
    const expense = Number(rows[0].expense);
    return { from, to, income: money(income), expense: money(expense), net: money(income - expense), transaction_count: rows[0].transaction_count };
}

/** Báo cáo theo danh mục. */
async function byCategory(userId, query = {}) {
    const { params, where, from, to } = buildFilters(userId, query);
    const typeFilter = query.type ? String(query.type).toUpperCase() : null;
    const categoryParams = [...params];
    let extra = '';
    if (typeFilter) {
        categoryParams.push(typeFilter);
        extra = ` AND t.type = $${categoryParams.length}`;
    }

    const { rows } = await pool.query(
        `SELECT c.category_id, c.name, c.type,
                COALESCE(SUM(t.amount), 0) AS total_amount,
                COUNT(t.transaction_id)::int AS transaction_count,
                COALESCE(AVG(t.amount), 0) AS average_amount,
                COALESCE(MAX(t.amount), 0) AS max_amount
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${where}${extra}
         GROUP BY c.category_id, c.name, c.type
         ORDER BY total_amount DESC`,
        categoryParams
    );

    const items = rows.map((row) => ({
        category_id: Number(row.category_id),
        name: row.name,
        type: row.type,
        total_amount: money(row.total_amount),
        transaction_count: row.transaction_count,
        average_amount: money(row.average_amount),
        max_amount: money(row.max_amount)
    }));
    const income = items.filter((item) => item.type === 'INCOME').reduce((sum, item) => sum + item.total_amount, 0);
    const expense = items.filter((item) => item.type === 'EXPENSE').reduce((sum, item) => sum + item.total_amount, 0);

    return {
        from,
        to,
        items,
        expense_by_category: items.filter((item) => item.type === 'EXPENSE'),
        income_by_category: items.filter((item) => item.type === 'INCOME'),
        total_income: money(income),
        total_expense: money(expense)
    };
}

/** Báo cáo theo tháng trong khoảng ngày (tự bù tháng trống). */
async function monthly(userId, query = {}) {
    const from = query.from || `${todayInVietnam().slice(0, 4)}-01-01`;
    const to = query.to || todayInVietnam();
    const { params, where } = buildFilters(userId, query, { from, to });

    const { rows } = await pool.query(
        `SELECT TO_CHAR(t.transaction_date, 'YYYY-MM') AS month,
                COALESCE(SUM(CASE WHEN t.type = 'INCOME' THEN t.amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' THEN t.amount ELSE 0 END), 0) AS expense,
                COUNT(*)::int AS transaction_count
         FROM transactions t WHERE ${where}
         GROUP BY month ORDER BY month`,
        params
    );

    const series = reportMath.monthlySeries(rows, from, to);
    const best = series.reduce((acc, item) => (item.net > (acc ? acc.net : -Infinity) ? item : acc), null);
    const worst = series.reduce((acc, item) => (item.net < (acc ? acc.net : Infinity) ? item : acc), null);

    return {
        from,
        to,
        months: series,
        average_income: money(series.reduce((sum, item) => sum + item.income, 0) / Math.max(1, series.length)),
        average_expense: money(series.reduce((sum, item) => sum + item.expense, 0) / Math.max(1, series.length)),
        best_month: best,
        worst_month: worst
    };
}

/** So sánh kỳ hiện tại với kỳ liền trước. */
async function compare(userId, query = {}) {
    const period = String(query.period || 'MONTHLY').toUpperCase();
    const anchor = query.on_date || todayInVietnam();
    const current = query.from && query.to
        ? { start: query.from, end: query.to }
        : periodRange(period, anchor);
    const previous = query.from && query.to
        ? (() => {
            const length = diffDays(current.start, current.end) + 1;
            const end = addDays(current.start, -1);
            return { start: addDays(end, -(length - 1)), end };
        })()
        : previousPeriodRange(period, current.start);

    const [currentTotals, previousTotals, currentCategories, previousCategories] = await Promise.all([
        totals(userId, { from: current.start, to: current.end }, query),
        totals(userId, { from: previous.start, to: previous.end }, query),
        byCategory(userId, { ...query, from: current.start, to: current.end }),
        byCategory(userId, { ...query, from: previous.start, to: previous.end })
    ]);

    const previousByName = new Map(previousCategories.items.map((item) => [item.name, item.total_amount]));
    const categoryChanges = currentCategories.items.map((item) => ({
        category_id: item.category_id,
        name: item.name,
        type: item.type,
        current_amount: item.total_amount,
        previous_amount: previousByName.get(item.name) || 0,
        change_percent: reportMath.percentChange(item.total_amount, previousByName.get(item.name) || 0),
        change_amount: money(item.total_amount - (previousByName.get(item.name) || 0))
    })).sort((a, b) => Math.abs(b.change_amount) - Math.abs(a.change_amount));

    return {
        period,
        current_period: { from: current.start, to: current.end, ...reportMath.compareTotals(currentTotals, previousTotals).current },
        previous_period: { from: previous.start, to: previous.end, ...reportMath.compareTotals(currentTotals, previousTotals).previous },
        change: reportMath.compareTotals(currentTotals, previousTotals).change,
        category_changes: categoryChanges.slice(0, 20)
    };
}

/** Top khoản chi lớn nhất trong kỳ. */
async function topExpenses(userId, query = {}) {
    const { params, where, from, to } = buildFilters(userId, query);
    const limit = Math.min(Math.max(Number(query.limit) || 5, 1), 50);

    const { rows } = await pool.query(
        `SELECT c.category_id, c.name, SUM(t.amount) AS total_amount
         FROM transactions t JOIN categories c ON c.category_id = t.category_id
         WHERE ${where} AND t.type = 'EXPENSE'
         GROUP BY c.category_id, c.name
         ORDER BY total_amount DESC LIMIT $${params.length + 1}`,
        [...params, limit]
    );

    const { rows: txRows } = await pool.query(
        `SELECT t.transaction_id, t.amount, t.note, t.transaction_date, c.name AS category_name, w.name AS wallet_name
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         LEFT JOIN wallets w ON w.wallet_id = t.wallet_id
         WHERE ${where} AND t.type = 'EXPENSE'
         ORDER BY t.amount DESC LIMIT $${params.length + 1}`,
        [...params, limit]
    );

    return {
        from,
        to,
        top_categories: reportMath.topExpenses(rows, limit),
        top_transactions: txRows.map((row) => ({
            transaction_id: row.transaction_id,
            amount: money(row.amount),
            note: row.note,
            transaction_date: row.transaction_date,
            category_name: row.category_name,
            wallet_name: row.wallet_name
        }))
    };
}

/** Dự báo chi tiêu cuối tháng/chuỗi tháng dựa trên tốc độ chi hiện tại. */
async function forecast(userId, query = {}) {
    const range = monthRange(query.month);
    const today = todayInVietnam();
    const elapsed = range.month === today.slice(0, 7)
        ? Math.max(1, diffDays(range.start, today) + 1)
        : range.days_in_month;

    const { params, where } = buildFilters(userId, query, { from: range.start, to: range.end });
    const { rows } = await pool.query(
        `SELECT c.name, COALESCE(SUM(t.amount), 0) AS total_amount
         FROM transactions t JOIN categories c ON c.category_id = t.category_id
         WHERE ${where} AND t.type = 'EXPENSE'
         GROUP BY c.name ORDER BY total_amount DESC`,
        params
    );
    const spentRows = await pool.query(
        `SELECT COALESCE(SUM(t.amount), 0) AS spent FROM transactions t WHERE ${where} AND t.type = 'EXPENSE'`,
        params
    );

    const spentSoFar = Number(spentRows.rows[0].spent);
    const projection = reportMath.forecastMonthEnd({
        spentSoFar,
        daysElapsed: elapsed,
        daysInMonth: range.days_in_month
    });

    const byCategory = rows.map((row) => {
        const spent = Number(row.total_amount);
        const forecastValue = reportMath.forecastMonthEnd({
            spentSoFar: spent,
            daysElapsed: elapsed,
            daysInMonth: range.days_in_month
        });
        return {
            name: row.name,
            spent_so_far: money(spent),
            projected_amount: forecastValue.projected_expense
        };
    });

    // Ngân sách hiện có được đối chiếu với dự báo để cảnh báo sớm
    const budgetService = require('./budgetService');
    const budgetResult = await budgetService.list(userId, { include_inactive: 'false' });
    const atRisk = budgetResult.budgets
        .filter((budget) => budget.period === 'MONTHLY')
        .map((budget) => {
            const projected = reportMath.forecastMonthEnd({
                spentSoFar: budget.spent,
                daysElapsed: elapsed,
                daysInMonth: range.days_in_month
            }).projected_expense;
            return {
                budget_id: budget.budget_id,
                category_name: budget.category_name,
                limit: budget.limit,
                projected_expense: projected,
                will_exceed: projected > budget.limit
            };
        })
        .filter((item) => item.will_exceed);

    return { ...projection, month: range.month, by_category: byCategory, budgets_at_risk: atRisk };
}

/** Thống kê tổng quan (giữ nguyên dạng dữ liệu cũ cho app Android). */
async function overview(userId) {
    const { rows: userRows } = await pool.query('SELECT COALESCE(balance, 0) AS balance FROM Users WHERE user_id = $1', [userId]);
    const { rows: txRows } = await pool.query(
        `SELECT COUNT(*)::int AS total_transactions,
                COALESCE(SUM(CASE WHEN type = 'INCOME' THEN amount ELSE 0 END), 0) AS total_income,
                COALESCE(SUM(CASE WHEN type = 'EXPENSE' THEN amount ELSE 0 END), 0) AS total_expense
         FROM transactions WHERE user_id = $1 AND deleted_at IS NULL`,
        [userId]
    );
    const { rows: byCategory } = await pool.query(
        `SELECT c.name, c.type, COALESCE(SUM(t.amount), 0) AS total_amount
         FROM Categories c
         LEFT JOIN Transactions t ON t.category_id = c.category_id AND t.user_id = $1 AND t.deleted_at IS NULL
         GROUP BY c.category_id, c.name, c.type
         ORDER BY total_amount DESC`,
        [userId]
    );

    return {
        total_balance: Number(userRows[0] ? userRows[0].balance : 0),
        total_transactions: Number(txRows[0].total_transactions),
        total_income: Number(txRows[0].total_income),
        total_expense: Number(txRows[0].total_expense),
        by_category: byCategory.map((row) => ({ ...row, total_amount: Number(row.total_amount) }))
    };
}

/** Dòng tiền theo ngày (biểu đồ cột trên app). */
async function cashflow(userId, query = {}) {
    const { params, where, from, to } = buildFilters(userId, query);
    const { rows } = await pool.query(
        `SELECT t.transaction_date::text AS date,
                COALESCE(SUM(CASE WHEN t.type = 'INCOME' THEN t.amount ELSE 0 END), 0) AS income,
                COALESCE(SUM(CASE WHEN t.type = 'EXPENSE' THEN t.amount ELSE 0 END), 0) AS expense
         FROM transactions t WHERE ${where}
         GROUP BY t.transaction_date ORDER BY t.transaction_date`,
        params
    );
    return {
        from,
        to,
        days: rows.map((row) => ({ date: row.date, income: money(row.income), expense: money(row.expense), net: money(row.income - row.expense) }))
    };
}

/** Bảng điều khiển tổng hợp cho màn hình chính. */
async function dashboard(userId, query = {}) {
    const today = todayInVietnam();
    const month = monthRange(query.month || today.slice(0, 7));
    const [monthTotals, monthCategories, top, projection, budgetAlerts, wallets, debts, goals] = await Promise.all([
        totals(userId, { from: month.start, to: month.end }),
        byCategory(userId, { from: month.start, to: month.end }),
        topExpenses(userId, { from: month.start, to: month.end, limit: 3 }),
        forecast(userId, { month: month.month }),
        require('./budgetService').alerts(userId),
        require('./walletService').listWallets(userId),
        require('./debtService').list(userId, { page: 1, limit: 5 }),
        require('./goalService').list(userId, { page: 1, limit: 5 })
    ]);

    return {
        today,
        month: month.month,
        month_totals: monthTotals,
        savings_rate: monthTotals.income > 0
            ? money(((monthTotals.income - monthTotals.expense) / monthTotals.income) * 100)
            : 0,
        top_categories: monthCategories.items.slice(0, 5),
        top_expenses: top.top_categories,
        projection,
        budget_alerts: budgetAlerts.alerts,
        total_balance: wallets.total_balance,
        wallet_count: wallets.wallets.filter((wallet) => !wallet.is_archived).length,
        debt_totals: debts.totals,
        goals_summary: goals.summary
    };
}

module.exports = { overview, byCategory, monthly, compare, topExpenses, forecast, cashflow, dashboard, totals, buildFilters };
