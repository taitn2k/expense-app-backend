// Tính lãi và lịch trả nợ - hàm thuần, không truy vấn DB.
// interest_rate là lãi suất %/NĂM. Kỳ trả là tháng.
// SIMPLE  : gốc trả đều mỗi kỳ, lãi tính trên dư nợ giảm dần.
// COMPOUND: trả góp đều (annuity), mỗi kỳ một số tiền bằng nhau.
const { addMonths } = require('../utils/dates');

function round(value) {
    return Number(Number(value || 0).toFixed(2));
}

function monthlyRate(annualRate) {
    return (Number(annualRate) || 0) / 100 / 12;
}

/** Số tiền phải trả mỗi kỳ (chỉ dùng cho COMPOUND / trả góp đều). */
function installmentAmount({ principal, annualRate, termMonths }) {
    const p = Number(principal) || 0;
    const n = Number(termMonths) || 0;
    if (n <= 0) return null;
    const r = monthlyRate(annualRate);
    if (r <= 0) return round(p / n);
    return round((p * r) / (1 - Math.pow(1 + r, -n)));
}

/**
 * Lịch trả nợ theo kỳ tháng.
 * @returns {Array<{period:number, due_date:string, payment:number, interest:number, principal:number, remaining_principal:number}>}
 */
function buildSchedule({ principal, annualRate = 0, termMonths = 0, interestType = 'SIMPLE', startDate, dueDate = null } = {}) {
    const p = Number(principal) || 0;
    const n = Math.max(0, Number(termMonths) || 0);
    const r = monthlyRate(annualRate);
    const type = String(interestType || 'SIMPLE').toUpperCase();
    const schedule = [];

    // Không kỳ hạn: trả một lần vào ngày đến hạn (gốc + lãi đơn theo tháng)
    if (n === 0) {
        const interest = round(p * r * 1);
        schedule.push({
            period: 1,
            due_date: dueDate || startDate,
            payment: round(p + interest),
            interest,
            principal: round(p),
            remaining_principal: 0
        });
        return schedule;
    }

    const fixedPayment = type === 'COMPOUND' ? installmentAmount({ principal: p, annualRate, termMonths: n }) : null;
    const fixedPrincipal = type === 'SIMPLE' ? round(p / n) : null;
    let remaining = p;

    for (let period = 1; period <= n; period += 1) {
        const interest = round(remaining * r);
        let principalPart = fixedPrincipal === null ? round((fixedPayment === null ? 0 : fixedPayment) - interest) : fixedPrincipal;

        if (period === n || principalPart > remaining) principalPart = round(remaining);
        if (principalPart < 0) principalPart = 0;

        remaining = round(remaining - principalPart);
        schedule.push({
            period,
            due_date: addMonths(startDate, period),
            payment: round(principalPart + interest),
            interest,
            principal: principalPart,
            remaining_principal: remaining
        });
    }

    return schedule;
}

/** Số kỳ đã trả xong, suy ra từ số gốc đã trả (không phụ thuộc số lần thanh toán). */
function paidInstallments(schedule = [], paidPrincipal = 0) {
    let cumulative = 0;
    let count = 0;
    for (const item of schedule) {
        cumulative = round(cumulative + item.principal);
        if (cumulative <= Number(paidPrincipal) + 0.005) count += 1;
        else break;
    }
    return count;
}

/**
 * Phân bổ một lần thanh toán theo lịch trả nợ: trả lần lượt từng kỳ (lãi + gốc theo tỉ lệ
 * của kỳ đó), phần vượt quá toàn bộ lịch được tính vào gốc.
 */
function allocatePayment({ schedule = [], paidInstallmentsCount = 0, paidAmount = null, amount }) {
    let remaining = round(amount);
    let interest = 0;
    let principal = 0;
    let extraPrincipal = 0;
    let priorPaid = paidAmount === null ? null : round(paidAmount);

    for (let index = 0; index < schedule.length && remaining > 0; index += 1) {
        const item = schedule[index];
        if (priorPaid === null && index < paidInstallmentsCount) continue;
        if (!(item.payment > 0)) continue;
        const paidInPeriod = priorPaid === null ? 0 : Math.min(priorPaid, item.payment);
        if (priorPaid !== null) priorPaid = round(priorPaid - paidInPeriod);
        const periodBalance = round(item.payment - paidInPeriod);
        if (periodBalance <= 0) continue;
        const part = Math.min(remaining, periodBalance);
        const ratio = part / periodBalance;
        const unpaidInterest = item.interest * (periodBalance / item.payment);
        const unpaidPrincipal = item.principal * (periodBalance / item.payment);
        interest = round(interest + unpaidInterest * ratio);
        principal = round(principal + unpaidPrincipal * ratio);
        remaining = round(remaining - part);
    }

    if (remaining > 0) {
        extraPrincipal = remaining;
        principal = round(principal + remaining);
    }

    return { interest_part: interest, principal_part: principal, extra_principal: extraPrincipal };
}

/** Số kỳ đã thanh toán đủ theo tổng tiền kỳ, kể cả khi trả góp một kỳ nhiều lần. */
function paidPeriodsByAmount(schedule = [], paidAmount = 0) {
    let remaining = round(paidAmount);
    let count = 0;
    for (const item of schedule) {
        if (remaining + 0.005 < item.payment) break;
        remaining = round(remaining - item.payment);
        count += 1;
    }
    return count;
}

/** Tách một khoản thanh toán thành phần lãi (trả trước) và phần gốc. */
function splitPayment({ outstandingPrincipal, outstandingInterest = 0, amount }) {
    const pay = round(amount);
    const interest = Math.min(pay, round(outstandingInterest));
    const principal = round(pay - interest);
    return {
        interest_part: interest,
        principal_part: principal,
        overpaid: principal > Number(outstandingPrincipal)
    };
}

/** Tổng hợp tình trạng một khoản nợ đã có các lần thanh toán. */
function summarizeDebt({ principal, annualRate = 0, termMonths = 0, interestType = 'SIMPLE', startDate, payments = [] }) {
    const schedule = buildSchedule({ principal, annualRate, termMonths, interestType, startDate });
    const totalInterest = round(schedule.reduce((sum, item) => sum + item.interest, 0));
    const totalPayable = round(Number(principal) + totalInterest);

    const paidAmount = round(payments.reduce((sum, item) => sum + Number(item.amount || 0), 0));
    const paidInterest = round(payments.reduce((sum, item) => sum + Number(item.interest_part || 0), 0));
    const paidPrincipal = round(payments.reduce((sum, item) => sum + Number(item.principal_part || 0), 0));

    const outstandingPrincipal = round(Math.max(0, Number(principal) - paidPrincipal));
    const paidPeriods = paidPeriodsByAmount(schedule, paidAmount);
    const nextItem = schedule.find((item) => item.period > paidPeriods) || schedule[schedule.length - 1] || null;

    return {
        schedule,
        total_interest: totalInterest,
        total_payable: totalPayable,
        paid_amount: paidAmount,
        paid_principal: paidPrincipal,
        paid_interest: paidInterest,
        outstanding_principal: outstandingPrincipal,
        remaining_amount: round(Math.max(0, totalPayable - paidAmount)),
        installment_count: schedule.length,
        paid_installments: paidPeriods,
        next_due_date: nextItem ? nextItem.due_date : null,
        next_payment: nextItem ? nextItem.payment : 0,
        progress_percent: totalPayable > 0 ? Number(((Math.min(paidAmount, totalPayable) / totalPayable) * 100).toFixed(2)) : 0
    };
}

module.exports = { installmentAmount, buildSchedule, splitPayment, summarizeDebt, allocatePayment, paidInstallments, paidPeriodsByAmount, round };
