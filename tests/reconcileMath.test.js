const { reconcileDelta, adjustmentCategoryName } = require('../services/reconcileMath');

describe('Đối chiếu số dư ví', () => {
    test('thực tế nhiều hơn sổ sách thì sinh khoản thu điều chỉnh', () => {
        const result = reconcileDelta({ book_balance: 1000000, actual_balance: 1250000 });

        expect(result.difference).toBe(250000);
        expect(result.direction).toBe('INCREASE');
        expect(result.adjustment_type).toBe('INCOME');
        expect(result.adjustment_amount).toBe(250000);
        expect(result.matched).toBe(false);
        expect(result.message).toContain('thu điều chỉnh');
    });

    test('thực tế ít hơn sổ sách thì sinh khoản chi điều chỉnh', () => {
        const result = reconcileDelta({ book_balance: 1000000, actual_balance: 800000 });

        expect(result.difference).toBe(-200000);
        expect(result.direction).toBe('DECREASE');
        expect(result.adjustment_type).toBe('EXPENSE');
        expect(result.adjustment_amount).toBe(200000);
        expect(result.message).toContain('chi điều chỉnh');
    });

    test('khớp sổ sách thì không cần điều chỉnh', () => {
        const result = reconcileDelta({ book_balance: 500000, actual_balance: 500000 });

        expect(result.matched).toBe(true);
        expect(result.difference).toBe(0);
        expect(result.adjustment_type).toBeNull();
        expect(result.adjustment_amount).toBe(0);
    });

    test('số dư âm (thẻ tín dụng) vẫn đối chiếu đúng', () => {
        const result = reconcileDelta({ book_balance: -500000, actual_balance: -300000 });

        expect(result.difference).toBe(200000);
        expect(result.adjustment_type).toBe('INCOME');
    });

    test('thiếu dữ liệu thì coi như 0', () => {
        const result = reconcileDelta({});

        expect(result.book_balance).toBe(0);
        expect(result.matched).toBe(true);
    });

    test('tên danh mục điều chỉnh theo loại bút toán', () => {
        expect(adjustmentCategoryName('INCOME')).toBe('Điều chỉnh tăng');
        expect(adjustmentCategoryName('EXPENSE')).toBe('Điều chỉnh giảm');
        expect(adjustmentCategoryName('expense')).toBe('Điều chỉnh giảm');
    });
});
