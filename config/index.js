const crypto = require('crypto');
require('dotenv').config();

const isTest = process.env.NODE_ENV === 'test';
const isProduction = process.env.NODE_ENV === 'production';

/**
 * Số hop proxy tin cậy phía trước app. Hosting (Render/Railway/Nginx) đều thêm header
 * X-Forwarded-For, cần khai báo để Express lấy đúng IP của client; nếu không, rate-limit
 * sẽ coi mọi người dùng là cùng một IP và chặn oan.
 */
function readTrustProxy(raw, fallback) {
    if (raw === undefined || raw.trim() === '') return fallback;
    const value = raw.trim().toLowerCase();
    if (['false', '0', 'off', 'no'].includes(value)) return false;
    if (['true', 'on', 'yes'].includes(value)) return true;
    const hops = Number(value);
    return Number.isFinite(hops) ? hops : true;
}

/**
 * URL để job keep-alive tự gọi: ưu tiên KEEP_ALIVE_URL, nếu không khai báo thì dùng
 * RENDER_EXTERNAL_URL do Render tự cấp cho service. Rỗng = job không chạy (máy local).
 */
function readKeepAliveUrl() {
    const explicit = (process.env.KEEP_ALIVE_URL || '').trim();
    if (explicit !== '') return explicit;
    const render = (process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
    return render === '' ? '' : `${render}/health`;
}

if (!process.env.JWT_SECRET && !isTest) {
    console.warn('CẢNH BÁO: chưa cấu hình JWT_SECRET trong .env, đang dùng secret ngẫu nhiên cho phiên chạy này');
}

const smtpUser = process.env.SMTP_USER || '';
const smtpPass = process.env.SMTP_PASS || '';

module.exports = {
    isTest,
    env: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 3000),
    // Mặc định bật 1 hop khi deploy (NODE_ENV=production), tắt khi chạy ở máy local
    trustProxy: readTrustProxy(process.env.TRUST_PROXY, isProduction ? 1 : false),

    // Ký JWT: token truy cập ngắn hạn + refresh token dài hạn (bảng refresh_tokens)
    jwtSecret: process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
    accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '30m',
    refreshTokenDays: Number(process.env.REFRESH_TOKEN_DAYS || 30),

    otp: {
        ttlMinutes: 5,
        maxAttempts: 5,
        resendCooldownSeconds: 60
    },

    smtp: { user: smtpUser, pass: smtpPass },
    // Bật chế độ dev khi chưa cấu hình Gmail App Password (OTP in ra console server)
    otpDevMode: String(process.env.OTP_DEV_MODE || '').toLowerCase() === 'true' || !smtpUser || !smtpPass,

    // Chống dò mật khẩu / spam OTP. Trong môi trường test thì tắt để test ổn định.
    rateLimit: {
        enabled: !isTest,
        windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
        max: Number(process.env.RATE_LIMIT_MAX || 300),
        authMax: Number(process.env.RATE_LIMIT_AUTH_MAX || 30)
    },

    defaultCurrency: process.env.BASE_CURRENCY || 'VND',
    maxPageSize: 200,
    defaultPageSize: 20,

    // Cron sinh giao dịch định kỳ (mặc định 00:05 mỗi ngày, giờ Việt Nam qua TZ của tiến trình)
    cron: {
        enabled: String(process.env.RECURRING_CRON_ENABLED || 'true').toLowerCase() !== 'false',
        expression: process.env.RECURRING_CRON || '5 0 * * *'
    },

    // Job tự ping giữ service không ngủ trên hosting gói Free (Render).
    // Mặc định: 10 phút/lần trong khung 07:00-22:50 giờ Việt Nam. Tắt nhanh: KEEP_ALIVE_ENABLED=false.
    keepAlive: {
        enabled: String(process.env.KEEP_ALIVE_ENABLED || 'true').toLowerCase() !== 'false',
        expression: process.env.KEEP_ALIVE_CRON || '*/10 7-22 * * *',
        url: readKeepAliveUrl()
    }
};
