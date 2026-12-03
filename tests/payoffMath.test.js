const payoffMath = require('../services/payoffMath');

describe('Mô phỏng trả nợ nhiều khoản', () => {
    const twoDebts = [
        { debt_id: 1, name: 'Thẻ A', balance: 1200000, annual_rate: 24, monthly_payment: 100000 },
        { debt_id: 2, name: 'Thẻ B', balance: 600000, annual_rate: 0, monthly_payment: 100000 }
    ];

    test('avalanche ưu tiên lãi suất cao, snowball ưu tiên dư nợ nhỏ', () => {
        expect(payoffMath.orderDebts(twoDebts, 'AVALANCHE').map((item) => item.debt_id)).toEqual([1, 2]);
        expect(payoffMath.orderDebts(twoDebts, 'SNOWBALL').map((item) => item.debt_id)).toEqual([2, 1]);
    });

    test('không lãi: số tháng bằng tổng nợ chia số tiền trả mỗi tháng', () => {
        const plan = payoffMath.simulate({
            debts: [
                { debt_id: 1, name: 'A', balance: 1200000, annual_rate: 0, monthly_payment: 100000 },
                { debt_id: 2, name: 'B', balance: 600000, annual_rate: 0, monthly_payment: 100000 }
            ]
        });

        expect(plan.feasible).toBe(true);
        expect(plan.monthly_budget).toBe(200000);
        expect(plan.months).toBe(9);
        expect(plan.total_interest).toBe(0);
        expect(plan.total_paid).toBe(1800000);
        expect(plan.payoff_order.map((item) => item.debt_id)).toEqual([2, 1]);
        expect(plan.balance_by_month[plan.balance_by_month.length - 1]).toBe(0);
    });

    test('trả thêm mỗi tháng thì xong sớm hơn và ít lãi hơn', () => {
        const withExtra = payoffMath.payoffPlan({ debts: twoDebts, extra: 100000 });

        expect(withExtra.plan.feasible).toBe(true);
        expect(withExtra.baseline.feasible).toBe(true);
        expect(withExtra.plan.months).toBeLessThan(withExtra.baseline.months);
        expect(withExtra.saved_months).toBeGreaterThan(0);
        expect(withExtra.plan.total_interest).toBeLessThan(withExtra.baseline.total_interest);
        expect(withExtra.saved_interest).toBeGreaterThan(0);
    });

    test('có lãi: tất toán được và gốc trả đúng bằng dư nợ ban đầu', () => {
        const plan = payoffMath.simulate({
            debts: [{ debt_id: 1, name: 'Vay ngân hàng', balance: 12000000, annual_rate: 12, monthly_payment: 1120000 }]
        });

        expect(plan.feasible).toBe(true);
        expect(plan.months).toBe(12);
        expect(plan.total_interest).toBeGreaterThan(700000);
        expect(plan.total_interest).toBeLessThan(900000);
        expect(plan.debts[0].principal_paid).toBe(12000000);
    });

    test('không có tiền trả mỗi tháng thì báo không khả thi', () => {
        const plan = payoffMath.simulate({
            debts: [{ debt_id: 1, name: 'A', balance: 1000000, annual_rate: 0, monthly_payment: 0 }],
            extra: 0
        });

        expect(plan.feasible).toBe(false);
        expect(plan.reason).toContain('mỗi tháng');
        expect(plan.months).toBeNull();
    });

    test('không có nợ thì kế hoạch rỗng nhưng vẫn hợp lệ', () => {
        const plan = payoffMath.simulate({ debts: [] });

        expect(plan.feasible).toBe(true);
        expect(plan.months).toBe(0);
        expect(plan.total_paid).toBe(0);
        expect(plan.payoff_order).toEqual([]);
    });

    test('so sánh hai chiến lược: avalanche tốn ít lãi hơn khi có tiền trả thêm', () => {
        const comparison = payoffMath.compareStrategies({
            debts: [
                { debt_id: 1, name: 'Lãi cao', balance: 2000000, annual_rate: 24, monthly_payment: 200000 },
                { debt_id: 2, name: 'Lãi 0', balance: 1000000, annual_rate: 0, monthly_payment: 200000 }
            ],
            extra: 100000
        });

        expect(comparison.avalanche.feasible).toBe(true);
        expect(comparison.snowball.feasible).toBe(true);
        expect(comparison.better_strategy).toBe('AVALANCHE');
        expect(comparison.interest_difference).toBeGreaterThan(0);
    });

    test('chiến lược lạ được đưa về AVALANCHE', () => {
        const plan = payoffMath.simulate({ debts: twoDebts, strategy: 'KHONG-CO' });
        expect(plan.strategy).toBe('AVALANCHE');
    });
});
