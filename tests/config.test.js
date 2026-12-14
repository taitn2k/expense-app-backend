const { assertStrongSecret, assertSmtpConfigured, resolveOtpDevMode } = require('../config');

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

describe('Chặn chế độ OTP dev khi chạy production', () => {
    const gmail = 'email@gmail.com';
    const appPassword = 'x'.repeat(16);

    test('thiếu SMTP_USER hoặc SMTP_PASS thì từ chối khởi động', () => {
        expect(() => assertSmtpConfigured('false', { user: '', pass: appPassword, production: true })).toThrow(/SMTP_USER/);
        expect(() => assertSmtpConfigured('false', { user: gmail, pass: '', production: true })).toThrow(/SMTP_PASS/);
        expect(() => assertSmtpConfigured(undefined, { user: '', pass: '', production: true })).toThrow(/SMTP/);
    });

    test('đặt rõ OTP_DEV_MODE=true ở production cũng bị từ chối', () => {
        expect(() => assertSmtpConfigured('true', { user: gmail, pass: appPassword, production: true })).toThrow(/OTP_DEV_MODE/);
    });

    test('đủ SMTP và OTP_DEV_MODE=false thì cho khởi động', () => {
        expect(() => assertSmtpConfigured('false', { user: gmail, pass: appPassword, production: true })).not.toThrow();
        expect(() => assertSmtpConfigured(undefined, { user: gmail, pass: appPassword, production: true })).not.toThrow();
    });

    test('ngoài production thì bỏ qua (máy local vẫn demo được không cần Gmail)', () => {
        expect(() => assertSmtpConfigured('true', { user: '', pass: '', production: false })).not.toThrow();
        expect(() => assertSmtpConfigured('true', { user: '', pass: '', production: undefined })).not.toThrow();
    });

    test('resolveOtpDevMode đúng với cả ba điều kiện', () => {
        expect(resolveOtpDevMode('true', gmail, appPassword)).toBe(true);
        expect(resolveOtpDevMode('TRUE', gmail, appPassword)).toBe(true);
        expect(resolveOtpDevMode('false', '', appPassword)).toBe(true);
        expect(resolveOtpDevMode('false', gmail, '')).toBe(true);
        expect(resolveOtpDevMode('false', gmail, appPassword)).toBe(false);
        expect(resolveOtpDevMode(undefined, gmail, appPassword)).toBe(false);
    });
});
