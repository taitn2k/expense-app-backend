const { budgetStatus, rolloverOut, envelopeChain, envelopePlan } = require('../services/budgetMath');

describe('Tính trạng thái ngân sách', () => {
    test('dưới ngưỡng cảnh báo là OK', () => {
        const status = budgetStatus({ amount: 1000000, spent: 500000, alert_threshold: 80 });
        expect(status.level).toBe('OK');
        expect(status.alert).toBe(false);
        expect(status.percent_used).toBe(50);
        expect(status.remaining).toBe(500000);
    });

    test('đạt ngưỡng 80% thì cảnh báo', () => {
        const status = budgetStatus({ amount: 1000000, spent: 800000, alert_threshold: 80 });
        expect(status.level).toBe('WARNING');
        expect(status.alert).toBe(true);
        expect(status.exceeded).toBe(false);
    });

    test('vượt ngân sách là EXCEEDED và remaining âm', () => {
        const status = budgetStatus({ amount: 1000000, spent: 1200000, alert_threshold: 80 });
        expect(status.level).toBe('EXCEEDED');
        expect(status.exceeded).toBe(true);
        expect(status.remaining).toBe(-200000);
        expect(status.percent_used).toBe(120);
    });

    test('rollover cộng vào hạn mức kỳ này', () => {
        const status = budgetStatus({ amount: 1000000, spent: 700000, rollover_in: 200000, alert_threshold: 80 });
        expect(status.limit).toBe(1200000);
        expect(status.percent_used).toBe(58.33);
        expect(status.level).toBe('OK');
    });

    test('rolloverOut chỉ mang phần dư, không mang số âm', () => {
        expect(rolloverOut({ amount: 1000000, spent: 600000 })).toBe(400000);
        expect(rolloverOut({ amount: 1000000, spent: 1300000 })).toBe(0);
    });

    test('ngân sách không chi gì thì phần trăm bằng 0', () => {
        const status = budgetStatus({ amount: 500000, spent: 0 });
        expect(status.percent_used).toBe(0);
        expect(status.level).toBe('OK');
    });
});

describe('Ngân sách chuyển tiếp (envelope)', () => {
    test('cộng dồn phần chưa dùng qua nhiều kỳ', () => {
        const plan = envelopePlan({ amount: 1000000, past_spent: [600000, 900000], current_spent: 700000 });

        expect(plan.steps).toHaveLength(2);
        expect(plan.steps[0].carried_out).toBe(400000);
        expect(plan.steps[1].carried_out).toBe(500000);
        expect(plan.carry_in).toBe(500000);
        expect(plan.current.limit).toBe(1500000);
        expect(plan.current.spent).toBe(700000);
        expect(plan.current.remaining).toBe(800000);
        expect(plan.current.percent_used).toBe(46.67);
        expect(plan.current.level).toBe('OK');
    });

    test('kỳ chi vượt thì không mang gì sang kỳ sau', () => {
        const plan = envelopePlan({ amount: 500000, past_spent: [700000], current_spent: 100000 });

        expect(plan.steps[0].carried_out).toBe(0);
        expect(plan.carry_in).toBe(0);
        expect(plan.current.limit).toBe(500000);
        expect(plan.current.rollover_out).toBe(400000);
    });

    test('giới hạn phần mang sang thì không vượt trần', () => {
        const chain = envelopeChain({ amount: 1000000, spent_by_period: [0], carry_cap: 200000 });
        expect(chain.carry_in).toBe(200000);
    });

    test('không có kỳ trước thì hạn mức bằng chính số tiền ngân sách', () => {
        const plan = envelopePlan({ amount: 800000, past_spent: [], current_spent: 900000 });

        expect(plan.carry_in).toBe(0);
        expect(plan.current.limit).toBe(800000);
        expect(plan.current.level).toBe('EXCEEDED');
    });
});
