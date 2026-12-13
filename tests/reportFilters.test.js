// Bộ lọc khoảng ngày của báo cáo: tham số month=YYYY-MM phải được tôn trọng, vì app dùng nó khi
// người dùng chọn tháng ở màn hình báo cáo (trước đây bị bỏ qua nên luôn ra tháng hiện tại).
const { buildFilters } = require('../services/reportService');

describe('Bộ lọc khoảng ngày của báo cáo', () => {
    test('month lọc trọn tháng đó', () => {
        const { params, where } = buildFilters(7, { month: '2026-11' });
        expect(params[0]).toBe(7);
        expect(params[1]).toBe('2026-11-01');
        expect(params[2]).toBe('2026-11-30');
        expect(where).toContain('t.transaction_date BETWEEN');
    });

    test('tháng Hai năm nhuận lấy đúng ngày cuối', () => {
        const { params } = buildFilters(7, { month: '2028-02' });
        expect(params[1]).toBe('2028-02-01');
        expect(params[2]).toBe('2028-02-29');
    });

    test('from/to truyền thẳng thì thắng month', () => {
        const { params } = buildFilters(7, { month: '2026-11', from: '2026-11-05', to: '2026-11-09' });
        expect(params[1]).toBe('2026-11-05');
        expect(params[2]).toBe('2026-11-09');
    });

    test('month sai định dạng bị bỏ qua, khoảng ngày vẫn hợp lệ', () => {
        const { params } = buildFilters(7, { month: 'thang-11' });
        expect(String(params[1])).toMatch(/^\d{4}-\d{2}-01$/);
        expect(String(params[2])).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(params[2] >= params[1]).toBe(true);
    });
});
