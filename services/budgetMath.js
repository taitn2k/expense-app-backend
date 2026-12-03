// Tính trạng thái ngân sách - hàm thuần, không truy vấn DB (dễ test).
// Quy ước: limit = amount + rollover_in; rollover_out chỉ mang phần còn dư (không mang số âm).

/** @returns {{limit:number, spent:number, remaining:number, percent_used:number, level:'OK'|'WARNING'|'EXCEEDED', alert:boolean, exceeded:boolean}} */
function budgetStatus({ amount, spent, rollover_in = 0, alert_threshold = 80 } = {}) {
    const base = Number(amount) || 0;
    const carry = Number(rollover_in) || 0;
    const limit = Number((base + carry).toFixed(2));
    const used = Number(spent) || 0;
    const threshold = Number(alert_threshold) || 80;

    const percent = limit > 0 ? Number(((used / limit) * 100).toFixed(2)) : (used > 0 ? 100 : 0);
    const exceeded = used > limit;
    const level = exceeded ? 'EXCEEDED' : (percent >= threshold ? 'WARNING' : 'OK');

    return {
        limit,
        spent: Number(used.toFixed(2)),
        remaining: Number((limit - used).toFixed(2)),
        percent_used: percent,
        level,
        alert: level !== 'OK',
        exceeded
    };
}

/** Phần ngân sách còn lại của kỳ, chuyển sang kỳ sau khi bật rollover (chỉ phần dương). */
function rolloverOut({ amount, spent, rollover_in = 0 } = {}) {
    const status = budgetStatus({ amount, spent, rollover_in, alert_threshold: 100 });
    return Math.max(0, Number((status.limit - status.spent).toFixed(2)));
}

/**
 * Chuỗi chuyển tiếp nhiều kỳ (envelope): phần chưa dùng của kỳ trước cộng dồn sang kỳ sau.
 * @param {{amount:number, spent_by_period?:number[], carry_cap?:number}} input
 * @returns {{base_amount:number, carry_in:number, steps:Array<{index:number, limit:number, spent:number, carried_out:number}>}}
 */
function envelopeChain({ amount, spent_by_period = [], carry_cap = 0 } = {}) {
    const base = Number(amount) || 0;
    const cap = Number(carry_cap) || 0; // 0 = không giới hạn phần mang sang
    let carry = 0;
    const steps = [];

    spent_by_period.forEach((spent, index) => {
        const limit = Number((base + carry).toFixed(2));
        const used = Number(spent) || 0;
        let carriedOut = Math.max(0, Number((limit - used).toFixed(2)));
        if (cap > 0) carriedOut = Math.min(carriedOut, cap);

        steps.push({ index: index + 1, limit, spent: Number(used.toFixed(2)), carried_out: carriedOut });
        carry = carriedOut;
    });

    return { base_amount: base, carry_in: Number(carry.toFixed(2)), steps };
}

/**
 * Hạn mức của kỳ đang xem sau khi cộng dồn phần chưa dùng của các kỳ trước.
 * @param {{amount:number, past_spent?:number[], current_spent?:number, alert_threshold?:number, carry_cap?:number}} input
 */
function envelopePlan({ amount, past_spent = [], current_spent = 0, alert_threshold = 80, carry_cap = 0 } = {}) {
    const chain = envelopeChain({ amount, spent_by_period: past_spent, carry_cap });
    const status = budgetStatus({
        amount,
        spent: current_spent,
        rollover_in: chain.carry_in,
        alert_threshold
    });

    return {
        ...chain,
        current: {
            ...status,
            rollover_in: chain.carry_in,
            rollover_out: rolloverOut({ amount, spent: current_spent, rollover_in: chain.carry_in })
        }
    };
}

module.exports = { budgetStatus, rolloverOut, envelopeChain, envelopePlan };
