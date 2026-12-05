const { parseSort, likeContains, TRANSACTION_SORTS } = require('../utils/query');

describe('Sắp xếp danh sách giao dịch', () => {
    test('chỉ trả về cột nằm trong danh sách cho phép', () => {
        expect(parseSort({ sort: 'amount', order: 'asc' })).toEqual({ column: 't.amount', order: 'ASC' });
        expect(parseSort({ sort: 'created' }).column).toBe('t.transaction_id');
        expect(parseSort({ sort: 'category' }).column).toBe('c.name');
    });

    test('giá trị sort lạ luôn rơi về cột mặc định', () => {
        const fallback = TRANSACTION_SORTS.date;
        expect(parseSort({}).column).toBe(fallback);
        expect(parseSort({ sort: 't.transaction_date; DROP TABLE users--' }).column).toBe(fallback);
        expect(parseSort({ sort: 'constructor' }).column).toBe(fallback);
        expect(parseSort({ sort: '__proto__' }).column).toBe(fallback);
        expect(parseSort({ sort: 'toString' }).column).toBe(fallback);
    });

    test('cột trả về luôn thuộc bảng cột cho phép, thứ tự chỉ ASC hoặc DESC', () => {
        const allowed = Object.values(TRANSACTION_SORTS);
        ['', 'date', 'amount', 'created', 'category', 'SORT', '1=1', 'amount DESC'].forEach((sort) => {
            const { column } = parseSort({ sort });
            expect(allowed).toContain(column);
        });
        ['asc', 'desc', 'ASC', 'random', 'asc; --', ''].forEach((order) => {
            expect(['ASC', 'DESC']).toContain(parseSort({ order }).order);
        });
    });
});

describe('Từ khoá tìm kiếm cho LIKE', () => {
    test('bọc từ khoá bình thường trong %...%', () => {
        expect(likeContains('tiền')).toBe('%tiền%');
        expect(likeContains('')).toBe('%%');
    });

    test('vô hiệu hoá ký tự đại diện để q="%" không khớp mọi bản ghi', () => {
        expect(likeContains('%')).toBe('%\\%%');
        expect(likeContains('_')).toBe('%\\_%');
        expect(likeContains('a%_\\b')).toBe('%a\\%\\_\\\\b%');
    });

    test('không đổi ký tự khác và chịu được giá trị rỗng', () => {
        expect(likeContains('Trà sữa')).toBe('%Trà sữa%');
        expect(likeContains(null)).toBe('%%');
        expect(likeContains(undefined)).toBe('%%');
    });
});
