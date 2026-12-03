// Sinh gợi ý tài chính theo luật - hàm thuần, nhận số liệu đã tổng hợp từ SQL.
// Không dùng AI: mỗi gợi ý là một luật rõ ràng (tỉ lệ tiết kiệm, xu hướng danh mục,
// cảnh báo ngân sách, dự báo cuối tháng) nên giải thích được và test được.

const LEVEL_ORDER = { ALERT: 0, WARN: 1, GOOD: 2, INFO: 3 };
const SAVINGS_LOW_PERCENT = 10;
const SAVINGS_GOOD_PERCENT = 20;
const SAVINGS_TARGET_PERCENT = 20;
const DOMINANT_SHARE_PERCENT = 30;
const TREND_MIN_MONTHS = 3;
const TREND_MIN_GROWTH_PERCENT = 20;
const TREND_CUT_RATIO = 0.3;
const EXPENSE_UP_PERCENT = 20;
const EXPENSE_DOWN_PERCENT = 10;
const FORECAST_UP_PERCENT = 10;

function round(value) {
    return Number(Number(value || 0).toFixed(2));
}

function vnd(value) {
    return round(value).toLocaleString('vi-VN');
}

/** Tỉ lệ tiết kiệm = (thu - chi) / thu, tính theo %. */
function savingsRate({ income = 0, expense = 0 } = {}) {
    const earn = Number(income) || 0;
    const spend = Number(expense) || 0;
    if (earn <= 0) return 0;
    return round(((earn - spend) / earn) * 100);
}

function toTotals(source = {}) {
    return {
        income: Number(source.income) || 0,
        expense: Number(source.expense) || 0,
        transaction_count: Number(source.transaction_count) || 0
    };
}

/**
 * @param {Object} input
 * @param {string} [input.month] 'YYYY-MM'
 * @param {{income:number, expense:number}} [input.totals]
 * @param {{income:number, expense:number}} [input.previous]
 * @param {Array} [input.categories] [{category_id, name, total_amount, share_percent}]
 * @param {Array} [input.category_trends] [{category_id, name, months:[{month, total_amount}]}]
 * @param {Array} [input.budgets] [{category_id, category_name, limit, spent, percent_used, level}]
 * @param {{projected_expense:number, spent_so_far:number, days_left:number}} [input.forecast]
 */
function buildInsights(input = {}) {
    const totals = toTotals(input.totals);
    const previous = toTotals(input.previous);
    const insights = [];

    const push = (code, level, title, message, amount = null) => {
        insights.push({ code, level, title, message, amount: amount === null ? null : round(amount) });
    };

    const rate = savingsRate(totals);

    // 1) Tỉ lệ tiết kiệm của tháng
    if (totals.income > 0) {
        const saved = round(totals.income - totals.expense);
        if (rate < SAVINGS_LOW_PERCENT) {
            const target = round(totals.income * (SAVINGS_TARGET_PERCENT / 100));
            push('SAVINGS_RATE_LOW', 'WARN', 'Tỉ lệ tiết kiệm còn thấp',
                `Tháng này bạn chỉ để dành ${rate}% thu nhập. Muốn đạt ${SAVINGS_TARGET_PERCENT}% thì cần để dành thêm ${vnd(target - saved)} đ.`,
                round(target - saved));
        } else if (rate >= SAVINGS_GOOD_PERCENT) {
            push('SAVINGS_RATE_GOOD', 'GOOD', 'Tỉ lệ tiết kiệm tốt',
                `Bạn để dành được ${rate}% thu nhập tháng này (${vnd(saved)} đ). Tiếp tục duy trì nhé!`,
                saved);
        }
    }

    // 2) Chi tiêu tăng/giảm so với tháng trước
    if (previous.expense > 0) {
        const change = round(((totals.expense - previous.expense) / previous.expense) * 100);
        if (change >= EXPENSE_UP_PERCENT) {
            push('EXPENSE_UP', 'WARN', 'Chi tiêu tăng so với tháng trước',
                `Chi tiêu tháng này tăng ${change}% (${vnd(totals.expense - previous.expense)} đ) so với tháng trước.`,
                round(totals.expense - previous.expense));
        } else if (change <= -EXPENSE_DOWN_PERCENT) {
            push('EXPENSE_DOWN', 'GOOD', 'Chi tiêu giảm so với tháng trước',
                `Bạn đã chi ít hơn ${Math.abs(change)}% (${vnd(previous.expense - totals.expense)} đ) so với tháng trước.`,
                round(previous.expense - totals.expense));
        }
    }

    // 3) Danh mục chiếm tỉ trọng lớn
    const categories = Array.isArray(input.categories) ? input.categories : [];
    categories
        .filter((category) => Number(category.share_percent) >= DOMINANT_SHARE_PERCENT)
        .forEach((category) => {
            push('CATEGORY_DOMINANT', 'INFO', `Chi nhiều nhất: ${category.name}`,
                `${category.name} chiếm ${round(category.share_percent)}% tổng chi tháng này (${vnd(category.total_amount)} đ).`,
                category.total_amount);
        });

    // 4) Danh mục tăng liên tục nhiều tháng -> gợi ý cắt giảm
    const trends = Array.isArray(input.category_trends) ? input.category_trends : [];
    trends.forEach((trend) => {
        const months = Array.isArray(trend.months) ? trend.months : [];
        if (months.length < TREND_MIN_MONTHS) return;

        const values = months.map((item) => Number(item.total_amount) || 0);
        const first = values[0];
        const last = values[values.length - 1];
        const rising = values.every((value, index) => index === 0 || value > values[index - 1]);
        if (!rising || !(first > 0) || last < first * (1 + TREND_MIN_GROWTH_PERCENT / 100)) return;

        const annualSaving = round(last * TREND_CUT_RATIO * 12);
        push('CATEGORY_RISING', 'WARN', `${trend.name} tăng liên tục ${months.length} tháng`,
            `${trend.name} tăng từ ${vnd(first)} đ lên ${vnd(last)} đ trong ${months.length} tháng. `
            + `Giảm ${Math.round(TREND_CUT_RATIO * 100)}% khoản này tiết kiệm khoảng ${vnd(annualSaving)} đ mỗi năm.`,
            annualSaving);
    });

    // 5) Cảnh báo ngân sách
    const budgets = Array.isArray(input.budgets) ? input.budgets : [];
    budgets.forEach((budget) => {
        const level = String(budget.level || 'OK').toUpperCase();
        if (level === 'EXCEEDED') {
            push('BUDGET_EXCEEDED', 'ALERT', `Vượt ngân sách ${budget.category_name}`,
                `Đã chi ${vnd(budget.spent)} đ trên hạn mức ${vnd(budget.limit)} đ (${round(budget.percent_used)}%).`,
                round(Number(budget.spent) - Number(budget.limit)));
        } else if (level === 'WARNING') {
            push('BUDGET_WARNING', 'WARN', `Sắp chạm ngân sách ${budget.category_name}`,
                `Đã dùng ${round(budget.percent_used)}% ngân sách ${budget.category_name}, chỉ còn ${vnd(budget.remaining)} đ.`,
                budget.remaining);
        }
    });

    // 6) Dự báo cuối tháng cao hơn tháng trước
    const forecast = input.forecast || {};
    const projected = Number(forecast.projected_expense) || 0;
    if (projected > 0 && previous.expense > 0 && projected > previous.expense * (1 + FORECAST_UP_PERCENT / 100)) {
        push('FORECAST_HIGH', 'INFO', 'Dự báo chi tiêu cuối tháng',
            `Với tốc độ chi hiện tại, tháng này sẽ chi khoảng ${vnd(projected)} đ, cao hơn tháng trước ${vnd(projected - previous.expense)} đ.`,
            projected);
    }

    const sorted = insights
        .slice()
        .sort((a, b) => (LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]) || a.code.localeCompare(b.code));

    const counts = sorted.reduce((acc, item) => {
        acc[item.level] = (acc[item.level] || 0) + 1;
        return acc;
    }, { ALERT: 0, WARN: 0, GOOD: 0, INFO: 0 });

    const annualSavingsPotential = round(sorted
        .filter((item) => item.code === 'CATEGORY_RISING')
        .reduce((sum, item) => sum + Number(item.amount || 0), 0));

    return {
        month: input.month || null,
        totals: {
            ...totals,
            net: round(totals.income - totals.expense),
            savings_rate: rate
        },
        previous: {
            ...previous,
            net: round(previous.income - previous.expense),
            savings_rate: savingsRate(previous)
        },
        insights: sorted,
        counts,
        annual_savings_potential: annualSavingsPotential,
        alert_count: counts.ALERT,
        warning_count: counts.WARN
    };
}

module.exports = { buildInsights, savingsRate, LEVEL_ORDER, round };
