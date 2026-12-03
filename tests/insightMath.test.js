const insightMath = require('../services/insightMath');

describe('Gợi ý tài chính theo luật', () => {
    test('tỉ lệ tiết kiệm thấp sinh gợi ý WARN kèm số tiền cần để dành thêm', () => {
        const result = insightMath.buildInsights({
            month: '2026-03',
            totals: { income: 10000000, expense: 9500000 },
            previous: { income: 10000000, expense: 9000000 }
        });

        const insight = result.insights.find((item) => item.code === 'SAVINGS_RATE_LOW');
        expect(insight).toBeTruthy();
        expect(insight.level).toBe('WARN');
        expect(insight.amount).toBe(1500000); // cần 20% thu nhập = 2.000.000, đang để dành 500.000
        expect(result.totals.savings_rate).toBe(5);
        expect(result.counts.WARN).toBe(1);
    });

    test('tỉ lệ tiết kiệm cao sinh gợi ý GOOD', () => {
        const result = insightMath.buildInsights({
            totals: { income: 10000000, expense: 7000000 },
            previous: { income: 10000000, expense: 7000000 }
        });

        expect(result.totals.savings_rate).toBe(30);
        expect(result.insights.some((item) => item.code === 'SAVINGS_RATE_GOOD')).toBe(true);
        expect(result.counts.GOOD).toBe(1);
    });

    test('danh mục tăng 3 tháng liên tiếp sinh gợi ý tiết kiệm theo năm', () => {
        const result = insightMath.buildInsights({
            category_trends: [{
                category_id: 1,
                name: 'Cà phê',
                months: [
                    { month: '2026-01', total_amount: 500000 },
                    { month: '2026-02', total_amount: 700000 },
                    { month: '2026-03', total_amount: 900000 }
                ]
            }]
        });

        const insight = result.insights.find((item) => item.code === 'CATEGORY_RISING');
        expect(insight).toBeTruthy();
        expect(insight.amount).toBe(3240000); // 900.000 x 30% x 12 tháng
        expect(result.annual_savings_potential).toBe(3240000);
    });

    test('chuỗi không tăng đều thì không sinh gợi ý xu hướng', () => {
        const result = insightMath.buildInsights({
            category_trends: [{
                category_id: 1,
                name: 'Cà phê',
                months: [
                    { month: '2026-01', total_amount: 500000 },
                    { month: '2026-02', total_amount: 700000 },
                    { month: '2026-03', total_amount: 650000 }
                ]
            }]
        });

        expect(result.insights.some((item) => item.code === 'CATEGORY_RISING')).toBe(false);
        expect(result.annual_savings_potential).toBe(0);
    });

    test('vượt ngân sách là ALERT và được xếp trước WARN', () => {
        const result = insightMath.buildInsights({
            totals: { income: 10000000, expense: 9500000 },
            previous: { income: 10000000, expense: 9000000 },
            budgets: [{
                category_id: 1,
                category_name: 'Ăn uống',
                limit: 1000000,
                spent: 1200000,
                percent_used: 120,
                level: 'EXCEEDED'
            }]
        });

        expect(result.insights[0].code).toBe('BUDGET_EXCEEDED');
        expect(result.insights[0].level).toBe('ALERT');
        expect(result.insights[0].amount).toBe(200000);
        expect(result.counts.ALERT).toBe(1);
        expect(result.alert_count).toBe(1);
    });

    test('ngân sách sắp chạm ngưỡng là WARN', () => {
        const result = insightMath.buildInsights({
            budgets: [{
                category_id: 1,
                category_name: 'Đi lại',
                limit: 1000000,
                spent: 850000,
                percent_used: 85,
                level: 'WARNING',
                remaining: 150000
            }]
        });

        expect(result.insights[0].code).toBe('BUDGET_WARNING');
        expect(result.insights[0].level).toBe('WARN');
    });

    test('chi tiêu tăng trên 20% sinh cảnh báo EXPENSE_UP', () => {
        const result = insightMath.buildInsights({
            totals: { income: 0, expense: 1500000 },
            previous: { income: 0, expense: 1000000 }
        });

        const insight = result.insights.find((item) => item.code === 'EXPENSE_UP');
        expect(insight).toBeTruthy();
        expect(insight.amount).toBe(500000);
    });

    test('danh mục chiếm từ 30% tổng chi được nêu tên', () => {
        const result = insightMath.buildInsights({
            categories: [{ category_id: 1, name: 'Mua sắm', total_amount: 4000000, share_percent: 40 }]
        });

        const insight = result.insights.find((item) => item.code === 'CATEGORY_DOMINANT');
        expect(insight).toBeTruthy();
        expect(insight.title).toContain('Mua sắm');
    });

    test('không có dữ liệu thì trả về danh sách rỗng', () => {
        const result = insightMath.buildInsights({});

        expect(result.insights).toEqual([]);
        expect(result.counts).toEqual({ ALERT: 0, WARN: 0, GOOD: 0, INFO: 0 });
        expect(result.totals.savings_rate).toBe(0);
    });
});
