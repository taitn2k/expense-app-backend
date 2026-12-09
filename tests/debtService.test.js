const mockDb = {};
jest.mock('../db', () => mockDb);

const debtService = require('../services/debtService');

const debtRow = {
    debt_id: 4,
    user_id: 2,
    counterparty: 'Ngân hàng',
    direction: 'BORROWED',
    principal: 1000,
    interest_rate: 12,
    interest_type: 'SIMPLE',
    term_months: 0,
    currency: 'VND',
    start_date: '2026-01-01',
    status: 'CLOSED',
    note: null
};

describe('Trạng thái tất toán khoản vay', () => {
    test('khoản còn dư vẫn ở trạng thái đang hoạt động dù dữ liệu cũ ghi CLOSED', () => {
        const debt = debtService.mapDebt(debtRow, []);

        expect(debt.remaining_amount).toBe(1010);
        expect(debt.status).toBe('OPEN');
    });

    test('chỉ chuyển sang lịch sử khi đã trả đủ cả gốc và lãi', () => {
        const partiallyPaid = debtService.mapDebt(debtRow, [
            { amount: 1000, principal_part: 990, interest_part: 10 }
        ]);
        const fullyPaid = debtService.mapDebt(debtRow, [
            { amount: 1010, principal_part: 1000, interest_part: 10 }
        ]);

        expect(partiallyPaid.remaining_amount).toBe(10);
        expect(partiallyPaid.status).toBe('OPEN');
        expect(fullyPaid.remaining_amount).toBe(0);
        expect(fullyPaid.status).toBe('CLOSED');
    });
});
