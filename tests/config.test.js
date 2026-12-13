const { assertStrongSecret } = require('../config');

describe('Chặn secret JWT yếu khi chạy production', () => {
    test('ngoài production thì bỏ qua', () => {
        expect(() => assertStrongSecret('', { production: false })).not.toThrow();
        expect(() => assertStrongSecret('abc', { production: false })).not.toThrow();
    });

    test('production: thiếu secret thì từ chối', () => {
        expect(() => assertStrongSecret('', { production: true })).toThrow(/JWT_SECRET/);
        expect(() => assertStrongSecret(undefined, { production: true })).toThrow(/JWT_SECRET/);
    });

    test('production: secret ngắn hơn 32 ký tự thì từ chối', () => {
        expect(() => assertStrongSecret('nt118_secret_key', { production: true })).toThrow(/32/);
        expect(() => assertStrongSecret('a'.repeat(31), { production: true })).toThrow(/32/);
    });

    test('production: giá trị mẫu trong .env.example thì từ chối', () => {
        expect(() => assertStrongSecret('DOI_THANH_CHUOI_BI_MAT_NGAU_NHIEN', { production: true })).toThrow(/mẫu/);
        expect(() => assertStrongSecret('doi_thanh_chuoi_bi_mat_ngau_nhien_xxx', { production: true })).not.toThrow();
    });

    test('production: chuỗi ngẫu nhiên 64 ký tự hex thì chấp nhận', () => {
        expect(() => assertStrongSecret('9f'.repeat(32), { production: true })).not.toThrow();
    });
});
