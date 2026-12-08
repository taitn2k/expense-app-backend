const reportMath = require('../services/reportMath');

describe('Tính toán báo cáo', () => {
    test('dự báo cuối tháng theo tốc độ chi trung bình', () => {
        const result = reportMath.forecastMonthEnd({ spentSoFar: 3000000, daysElapsed: 10, daysInMonth: 30 });
        expect(result.daily_average).toBe(300000);
        expect(result.projected_expense).toBe(9000000);
        expect(result.days_left).toBe(20);
    });

    test('dự báo không chia cho 0 khi chưa qua ngày nào', () => {
        const result = reportMath.forecastMonthEnd({ spentSoFar: 0, daysElapsed: 0, daysInMonth: 31 });
        expect(result.days_elapsed).toBe(1);
        expect(result.projected_expense).toBe(0);
    });

    test('so sánh kỳ này với kỳ trước', () => {
        const compare = reportMath.compareTotals({ income: 2000000, expense: 1500000 }, { income: 1000000, expense: 1000000 });
        expect(compare.current.net).toBe(500000);
        expect(compare.previous.net).toBe(0);
        expect(compare.change.income_percent).toBe(100);
        expect(compare.change.expense_percent).toBe(50);
        expect(compare.change.expense_diff).toBe(500000);
    });

    test('kỳ trước bằng 0 thì phần trăm không xác định khi có phát sinh', () => {
        const compare = reportMath.compareTotals({ income: 500000, expense: 0 }, { income: 0, expense: 0 });
        expect(compare.change.income_percent).toBeNull();
        expect(compare.change.expense_percent).toBe(0);
    });

    test('top chi tiêu sắp xếp giảm dần và tính tỉ trọng', () => {
        const rows = [
            { category_id: 1, name: 'Ăn uống', total_amount: 300000 },
            { category_id: 2, name: 'Đi lại', total_amount: 100000 },
            { category_id: 3, name: 'Học tập', total_amount: 600000 }
        ];
        const top = reportMath.topExpenses(rows, 2);
        expect(top).toHaveLength(2);
        expect(top[0].name).toBe('Học tập');
        expect(top[0].rank).toBe(1);
        expect(top[0].share_percent).toBe(60);
        expect(top[1].share_percent).toBe(30);
    });

    test('biểu đồ tháng tự bù tháng trống', () => {
        const series = reportMath.monthlySeries(
            [
                { month: '2026-01', income: 5000000, expense: 3000000, transaction_count: 4 },
                { month: '2026-03', income: 0, expense: 500000, transaction_count: 1 }
            ],
            '2026-01-01',
            '2026-03-31'
        );
        expect(series.map((item) => item.month)).toEqual(['2026-01', '2026-02', '2026-03']);
        expect(series[1]).toEqual({ month: '2026-02', income: 0, expense: 0, net: 0, transaction_count: 0 });
        expect(series[0].net).toBe(2000000);
        expect(series[2].net).toBe(-500000);
    });

    test('percentChange xử lý số âm và số 0', () => {
        expect(reportMath.percentChange(0, 0)).toBe(0);
        expect(reportMath.percentChange(50, -100)).toBe(150);
        expect(reportMath.percentChange(100, 200)).toBe(-50);
        expect(reportMath.percentChange(1, 0)).toBeNull();
    });
});
