// Tính toán báo cáo - hàm thuần, nhận dữ liệu đã tổng hợp từ SQL.
const { monthsBetween, startOfMonth } = require('../utils/dates');

function round(value, digits = 2) {
    return Number(Number(value || 0).toFixed(digits));
}

function percentChange(current, previous) {
    const cur = Number(current) || 0;
    const prev = Number(previous) || 0;
    // A percentage change from zero has no finite mathematical value.
    if (prev === 0) return cur === 0 ? 0 : null;
    return round(((cur - prev) / Math.abs(prev)) * 100);
}

/**
 * Dự báo chi tiêu cuối tháng theo tốc độ chi trung bình mỗi ngày.
 * @param {{spentSoFar:number, daysElapsed:number, daysInMonth:number}} input
 */
function forecastMonthEnd({ spentSoFar = 0, daysElapsed = 1, daysInMonth = 30 } = {}) {
    const total = Math.max(1, Number(daysInMonth) || 30);
    const elapsed = Math.min(Math.max(1, Number(daysElapsed) || 1), total);
    const spent = Number(spentSoFar) || 0;
    const dailyAverage = round(spent / elapsed);
    return {
        spent_so_far: round(spent),
        daily_average: dailyAverage,
        days_elapsed: elapsed,
        days_in_month: total,
        days_left: total - elapsed,
        projected_expense: round(dailyAverage * total)
    };
}

/** So sánh hai kỳ: trả về số liệu từng kỳ và % thay đổi. */
function compareTotals(current = {}, previous = {}) {
    const curIncome = Number(current.income) || 0;
    const curExpense = Number(current.expense) || 0;
    const prevIncome = Number(previous.income) || 0;
    const prevExpense = Number(previous.expense) || 0;
    return {
        current: { income: round(curIncome), expense: round(curExpense), net: round(curIncome - curExpense) },
        previous: { income: round(prevIncome), expense: round(prevExpense), net: round(prevIncome - prevExpense) },
        change: {
            income_percent: percentChange(curIncome, prevIncome),
            expense_percent: percentChange(curExpense, prevExpense),
            net_percent: percentChange(curIncome - curExpense, prevIncome - prevExpense),
            income_diff: round(curIncome - prevIncome),
            expense_diff: round(curExpense - prevExpense)
        }
    };
}

/** Top khoản chi theo danh mục, kèm tỉ trọng trên tổng chi. */
function topExpenses(rows = [], limit = 5) {
    const total = rows.reduce((sum, row) => sum + Number(row.total_amount || 0), 0);
    return rows
        .map((row) => ({
            category_id: Number(row.category_id),
            name: row.name,
            total_amount: round(row.total_amount),
            share_percent: total > 0 ? round((Number(row.total_amount) / total) * 100) : 0
        }))
        .sort((a, b) => b.total_amount - a.total_amount)
        .slice(0, Math.max(1, Number(limit) || 5))
        .map((row, index) => ({ rank: index + 1, ...row }));
}

/** Chuỗi theo tháng, tự bù các tháng không có giao dịch bằng 0. */
function monthlySeries(rows = [], from, to) {
    const months = monthsBetween(from, to);
    const byMonth = new Map(rows.map((row) => [String(row.month).slice(0, 7), row]));
    return months.map((month) => {
        const row = byMonth.get(month) || {};
        const income = round(row.income);
        const expense = round(row.expense);
        return {
            month,
            income,
            expense,
            net: round(income - expense),
            transaction_count: Number(row.transaction_count || 0)
        };
    });
}

/** Điểm bắt đầu tháng của một mốc thời gian (dùng cho dự báo). */
function monthStartOf(dateStr) {
    return startOfMonth(dateStr);
}

module.exports = { forecastMonthEnd, compareTotals, topExpenses, monthlySeries, percentChange, monthStartOf, round };
