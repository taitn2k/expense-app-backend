const splitBillMath = require('../services/billSplitMath');

describe('Chia hóa đơn', () => {
    test('chia đều và phân bổ phần lẻ để tổng chia khớp số tiền', () => {
        const result = splitBillMath.calculate({
            bill_name: 'Ăn tối', total_amount: 100, mode: 'EQUAL', participants: ['An', 'Bình']
        });

        expect(result.my_share).toBe(33.34);
        expect(result.participants).toEqual([
            { name: 'An', share: 33.33 },
            { name: 'Bình', share: 33.33 }
        ]);
        expect(result.my_share + result.participants.reduce((sum, person) => sum + person.share, 0)).toBe(100);
    });

    test('chấp nhận người tham gia làm người thanh toán', () => {
        const result = splitBillMath.calculate({
            bill_name: 'Ăn tối', total_amount: 100, mode: 'EQUAL', participants: ['An', 'Bình'], payer: 'An'
        });

        expect(result.payer).toBe('An');
        expect(result.my_share).toBe(33.34);
    });

    test('từ chối người thanh toán không có trong hóa đơn', () => {
        expect(() => splitBillMath.calculate({
            bill_name: 'Ăn tối', total_amount: 100, mode: 'EQUAL', participants: ['An'], payer: 'Bình'
        })).toThrow('Người thanh toán phải là bạn hoặc người tham gia hóa đơn');
    });

    test('chia theo món, gom các món mỗi người thành phần chi hoặc khoản cho vay', () => {
        const result = splitBillMath.calculate({
            bill_name: 'Ăn trưa', total_amount: 180000, mode: 'ITEMS', participants: ['An', 'Bình'],
            items: [
                { person: 'Tôi', label: 'Món chính', amount: 100000 },
                { person: 'An', label: 'Nước', amount: 30000 },
                { person: 'An', label: 'Tráng miệng', amount: 20000 },
                { person: 'Bình', label: 'Món phụ', amount: 30000 }
            ]
        });

        expect(result.my_share).toBe(100000);
        expect(result.participants).toEqual([{ name: 'An', share: 50000 }, { name: 'Bình', share: 30000 }]);
    });

    test('từ chối khi tổng các món không khớp hóa đơn', () => {
        expect(() => splitBillMath.calculate({
            bill_name: 'Ăn trưa', total_amount: 100000, mode: 'ITEMS', participants: ['An'],
            items: [{ person: 'An', label: 'Món ăn', amount: 90000 }]
        })).toThrow('Tổng các món phải bằng tổng hóa đơn');
    });

    test('từ chối tên người nhận không có trong danh sách', () => {
        expect(() => splitBillMath.calculate({
            bill_name: 'Ăn trưa', total_amount: 100000, mode: 'ITEMS', participants: ['An'],
            items: [{ person: 'Bình', label: 'Món ăn', amount: 100000 }]
        })).toThrow('không có trong danh sách');
    });
});
