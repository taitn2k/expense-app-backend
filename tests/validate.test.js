const { validate, RULES, collectErrors } = require('../middlewares/validate');

function runMiddleware(middleware, req) {
    return new Promise((resolve) => {
        middleware(req, {}, (err) => resolve(err || null));
    });
}

describe('Luật kiểm tra dữ liệu vào', () => {
    test('RULES.required và minLength', () => {
        expect(RULES.required('Email')('')).toBe('Email là bắt buộc');
        expect(RULES.required('Email')('a@b.com')).toBeNull();
        expect(RULES.minLength('Mật khẩu', 4)('12')).toBe('Mật khẩu phải có ít nhất 4 ký tự');
    });

    test('RULES.enumOf không phân biệt hoa thường', () => {
        expect(RULES.enumOf('Loại', ['INCOME', 'EXPENSE'])('income')).toBeNull();
        expect(RULES.enumOf('Loại', ['INCOME', 'EXPENSE'])('SAI')).toContain('chỉ nhận giá trị');
    });

    test('RULES.number / positive / date', () => {
        expect(RULES.number('Số tiền')('abc')).toBe('Số tiền phải là số');
        expect(RULES.positive('Số tiền')(0)).toBe('Số tiền phải lớn hơn 0');
        expect(RULES.date('Ngày')('khong-phai-ngay')).toBe('Ngày không phải ngày hợp lệ');
    });

    test('collectErrors gom lỗi của nhiều trường', () => {
        const errors = collectErrors({ email: 'sai' }, { email: [RULES.required('Email'), RULES.email('Email')] });
        expect(errors).toEqual(['Email không hợp lệ']);
    });

    test('validate trả 400 với chi tiết lỗi và trim chuỗi', async () => {
        const middleware = validate({
            body: { name: [RULES.required('Tên'), RULES.maxLength('Tên', 20)] }
        });

        const bad = await runMiddleware(middleware, { body: { name: 'tên này dài hơn hai mươi ký tự rồi' } });
        expect(bad.status).toBe(400);
        expect(bad.details).toContain('Tên không được vượt quá 20 ký tự');

        const req = { body: { name: '  Ví tiền  ', email: 'A@B.COM' } };
        const ok = await runMiddleware(middleware, req);
        expect(ok).toBeNull();
        expect(req.body.name).toBe('Ví tiền');
        expect(req.body.email).toBe('a@b.com');
    });

    test('validate thêm tiền tố cho lỗi ở query', async () => {
        const middleware = validate({ query: { page: [RULES.int('page')] } });
        const err = await runMiddleware(middleware, { query: { page: 'x' } });
        expect(err.message).toBe('Tham số: page phải là số nguyên');
    });
});
