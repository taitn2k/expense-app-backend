// Mô phỏng kế hoạch trả nợ nhiều khoản - hàm thuần, không truy vấn DB.
// Mỗi tháng: cộng lãi vào dư nợ -> trả mức tối thiểu của mọi khoản -> dồn toàn bộ tiền còn lại
// vào khoản ưu tiên. Nhờ vậy, khi một khoản tất toán thì mức trả tối thiểu của nó tự chảy sang
// khoản kế tiếp, đúng cách các công cụ trả nợ (avalanche/snowball) vẫn tính.
// AVALANCHE: lãi suất cao trước -> tổng lãi phải trả thấp nhất.
// SNOWBALL : dư nợ nhỏ nhất trước -> tất toán sớm, dễ tạo động lực.

const STRATEGIES = ['AVALANCHE', 'SNOWBALL'];
const MAX_MONTHS = 600;

function round(value) {
    return Number(Number(value || 0).toFixed(2));
}

function vnd(value) {
    return round(value).toLocaleString('vi-VN');
}

function normalizeDebt(debt = {}, index = 0) {
    const rawId = debt.debt_id !== undefined ? debt.debt_id : debt.id;
    const id = Number(rawId !== undefined && rawId !== null ? rawId : index + 1);
    const balance = debt.balance !== undefined ? debt.balance : debt.outstanding_principal;
    const rate = debt.annual_rate !== undefined ? debt.annual_rate : debt.interest_rate;
    const minimum = debt.monthly_payment !== undefined ? debt.monthly_payment : debt.next_payment;

    return {
        debt_id: Number.isFinite(id) ? id : index + 1,
        name: String(debt.name || debt.counterparty || `Khoản nợ #${index + 1}`),
        balance: round(balance),
        annual_rate: Number(rate) || 0,
        monthly_payment: round(minimum)
    };
}

/** Thứ tự ưu tiên trả nợ theo chiến lược (không sửa mảng đầu vào). */
function orderDebts(debts = [], strategy = 'AVALANCHE') {
    const key = String(strategy || 'AVALANCHE').toUpperCase();
    return debts.map(normalizeDebt).sort((a, b) => {
        if (key === 'SNOWBALL') {
            return (a.balance - b.balance) || (b.annual_rate - a.annual_rate) || (a.debt_id - b.debt_id);
        }
        return (b.annual_rate - a.annual_rate) || (a.balance - b.balance) || (a.debt_id - b.debt_id);
    });
}

function debtResult(debt) {
    return {
        debt_id: debt.debt_id,
        name: debt.name,
        start_balance: debt.start_balance,
        annual_rate: debt.annual_rate,
        monthly_payment: debt.monthly_payment,
        months: debt.months,
        paid: debt.paid,
        interest_paid: debt.interest_paid,
        principal_paid: round(debt.paid - debt.interest_paid)
    };
}

/**
 * Mô phỏng trả nợ theo từng tháng.
 * @param {{debts?:Array, extra?:number, strategy?:string, maxMonths?:number}} input
 * @returns {{feasible:boolean, reason?:string, strategy:string, monthly_budget:number, monthly_minimum:number,
 *            extra_monthly:number, months:number|null, total_interest:number, total_paid:number,
 *            start_total:number, payoff_order:Array, debts:Array, balance_by_month:number[]}}
 */
function simulate({ debts = [], extra = 0, strategy = 'AVALANCHE', maxMonths = MAX_MONTHS } = {}) {
    const key = STRATEGIES.includes(String(strategy || '').toUpperCase())
        ? String(strategy).toUpperCase()
        : 'AVALANCHE';

    const ordered = orderDebts(debts, key);
    const monthlyMinimum = round(ordered.reduce((sum, debt) => sum + debt.monthly_payment, 0));
    const extraMonthly = round(Math.max(0, Number(extra) || 0));
    const monthlyBudget = round(monthlyMinimum + extraMonthly);
    const startTotal = round(ordered.reduce((sum, debt) => sum + debt.balance, 0));

    const state = ordered.map((debt) => ({
        ...debt,
        start_balance: debt.balance,
        interest_paid: 0,
        paid: 0,
        months: 0,
        closed_month: null
    }));

    const empty = {
        strategy: key,
        monthly_budget: monthlyBudget,
        monthly_minimum: monthlyMinimum,
        extra_monthly: extraMonthly,
        start_total: startTotal,
        months: 0,
        total_interest: 0,
        total_paid: 0,
        payoff_order: [],
        debts: state.map(debtResult),
        balance_by_month: []
    };

    if (state.length === 0 || startTotal <= 0) {
        return { feasible: true, ...empty };
    }
    if (monthlyBudget <= 0) {
        return {
            feasible: false,
            reason: 'Cần ít nhất một mức trả tối thiểu hoặc số tiền trả thêm mỗi tháng',
            ...empty,
            months: null
        };
    }

    const max = Math.max(1, Number(maxMonths) || MAX_MONTHS);
    let month = 0;
    let totalInterest = 0;
    let totalPaid = 0;
    const payoffOrder = [];
    const balanceByMonth = [];

    while (state.some((debt) => debt.balance > 0.005) && month < max) {
        month += 1;
        let money = monthlyBudget;

        // 1) Lãi của tháng này nhập vào dư nợ
        for (const debt of state) {
            if (debt.balance <= 0.005) continue;
            const interest = round(debt.balance * (debt.annual_rate / 100 / 12));
            debt.balance = round(debt.balance + interest);
            debt.interest_paid = round(debt.interest_paid + interest);
            totalInterest = round(totalInterest + interest);
        }

        // 2) Trả mức tối thiểu của mọi khoản còn mở
        for (const debt of state) {
            if (money <= 0) break;
            if (debt.balance <= 0.005 || debt.monthly_payment <= 0) continue;
            const pay = round(Math.min(money, debt.monthly_payment, debt.balance));
            debt.balance = round(debt.balance - pay);
            debt.paid = round(debt.paid + pay);
            money = round(money - pay);
        }

        // 3) Dồn hết tiền còn lại vào khoản ưu tiên theo thứ tự chiến lược
        for (const debt of state) {
            if (money <= 0) break;
            if (debt.balance <= 0.005) continue;
            const pay = round(Math.min(money, debt.balance));
            debt.balance = round(debt.balance - pay);
            debt.paid = round(debt.paid + pay);
            money = round(money - pay);
        }

        // 4) Ghi nhận khoản tất toán trong tháng này
        for (const debt of state) {
            if (debt.balance <= 0.005 && debt.closed_month === null) {
                debt.balance = 0;
                debt.closed_month = month;
                debt.months = month;
                payoffOrder.push({ debt_id: debt.debt_id, name: debt.name, month });
            }
        }

        totalPaid = round(totalPaid + (monthlyBudget - money));
        balanceByMonth.push(round(state.reduce((sum, debt) => sum + debt.balance, 0)));
    }

    const feasible = state.every((debt) => debt.balance <= 0.005);

    return {
        feasible,
        reason: feasible
            ? undefined
            : `Với ${vnd(monthlyBudget)} đ mỗi tháng, không thể trả hết nợ trong ${max} tháng`,
        strategy: key,
        monthly_budget: monthlyBudget,
        monthly_minimum: monthlyMinimum,
        extra_monthly: extraMonthly,
        start_total: startTotal,
        months: feasible ? month : null,
        total_interest: totalInterest,
        total_paid: totalPaid,
        payoff_order: payoffOrder,
        debts: state.map(debtResult),
        balance_by_month: balanceByMonth
    };
}

/** Kế hoạch trả nợ kèm so sánh với trường hợp không trả thêm. */
function payoffPlan({ debts = [], extra = 0, strategy = 'AVALANCHE' } = {}) {
    const key = STRATEGIES.includes(String(strategy || '').toUpperCase())
        ? String(strategy).toUpperCase()
        : 'AVALANCHE';

    const plan = simulate({ debts, extra, strategy: key });
    const baseline = simulate({ debts, extra: 0, strategy: key });
    const comparable = plan.feasible && baseline.feasible;

    return {
        strategy: key,
        extra_monthly: round(extra),
        plan,
        baseline,
        saved_months: comparable ? Math.max(0, baseline.months - plan.months) : null,
        saved_interest: comparable ? round(baseline.total_interest - plan.total_interest) : null
    };
}

/** So sánh hai chiến lược trên cùng danh sách nợ. */
function compareStrategies({ debts = [], extra = 0 } = {}) {
    const avalanche = simulate({ debts, extra, strategy: 'AVALANCHE' });
    const snowball = simulate({ debts, extra, strategy: 'SNOWBALL' });
    const comparable = avalanche.feasible && snowball.feasible;

    return {
        extra_monthly: round(extra),
        avalanche,
        snowball,
        better_strategy: comparable
            ? (avalanche.total_interest <= snowball.total_interest ? 'AVALANCHE' : 'SNOWBALL')
            : null,
        interest_difference: comparable
            ? round(Math.abs(avalanche.total_interest - snowball.total_interest))
            : null
    };
}

module.exports = { STRATEGIES, MAX_MONTHS, orderDebts, simulate, payoffPlan, compareStrategies, round };
