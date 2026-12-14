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

/**
 * Trang /api-docs chỉ mở ngoài production, trừ khi bật rõ bằng SWAGGER_ENABLED=true: ở production
 * nó liệt kê miễn phí toàn bộ endpoint cho người lạ. Tách thành hàm thuần để test được, vì giá trị
 * thật được đọc từ biến môi trường ngay lúc nạp module.
 */
function isSwaggerEnabled(raw, production) {
    return String(raw || '').toLowerCase() === 'true' || !production;
}

/** Các giá trị mẫu/ngắn từng được dùng thật, phải bị từ chối ở production. */
const WEAK_JWT_SECRETS = new Set([
    'nt118_secret_key',
    'doi_thanh_chuoi_bi_mat_ngau_nhien',
    'secret',
    'jwt_secret',
    'changeme',
    'mat_khau_cua_ban'
]);

/**
 * Ở production, từ chối khởi động khi khoá ký JWT yếu hoặc thiếu.
 * Lý do: chữ ký JWT là thứ duy nhất chứng minh danh tính, mà user_id chỉ là số tăng dần. Secret
 * đoán được nghĩa là ai cũng ký được token cho mọi user_id để đọc/sửa/xoá dữ liệu tài chính.
 * Cố tình ném lỗi (service không chạy) thay vì chỉ cảnh báo: chạy tiếp với secret yếu còn tệ hơn.
 */
function assertStrongSecret(rawSecret, { production = isProduction } = {}) {
    if (!production) return;

    const value = String(rawSecret || '').trim();
    if (value === '') {
        throw new Error('Thiếu JWT_SECRET ở production: đặt một chuỗi ngẫu nhiên >= 32 ký tự trong Environment của hosting');
    }
    if (value.length < 32) {
        throw new Error('JWT_SECRET ở production quá ngắn (cần >= 32 ký tự): tạo bằng `node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"`');
    }
    if (WEAK_JWT_SECRETS.has(value.toLowerCase())) {
        throw new Error('JWT_SECRET ở production đang là giá trị mẫu, hãy đổi thành chuỗi ngẫu nhiên >= 32 ký tự');
    }
}

/**
 * Chế độ OTP dev: bật khi khai báo rõ OTP_DEV_MODE=true, hoặc khi thiếu cấu hình Gmail.
 * Tách thành hàm thuần để phần chốt bên dưới và giá trị xuất ra dùng chung một định nghĩa.
 */
function resolveOtpDevMode(rawDevMode, user, pass) {
    return String(rawDevMode || '').toLowerCase() === 'true' || !user || !pass;
}

/**
 * Ở production, từ chối khởi động khi OTP vẫn ở chế độ dev.
 * Lý do: chế độ dev in mã OTP ra log của service, mà chỉ cần đọc log là xác thực được tài khoản và
 * đặt lại mật khẩu của bất kỳ email nào đã đăng ký - tức chiếm tài khoản. Trước đây việc thiếu
 * SMTP_USER/SMTP_PASS chỉ làm hệ thống âm thầm rơi về chế độ dev, không ai biết; giờ nó chặn hẳn.
 */
function assertSmtpConfigured(rawDevMode, { user, pass, production = isProduction } = {}) {
    if (!production) return;

    const explicit = String(rawDevMode || '').toLowerCase() === 'true';
    if (!explicit && user && pass) return;

    const reason = explicit ? 'OTP_DEV_MODE=true' : `thiếu ${!user ? 'SMTP_USER' : 'SMTP_PASS'}`;
    throw new Error(
        `Ở production không được chạy chế độ OTP dev (${reason}): mã OTP sẽ bị ghi ra log của service, `
        + 'ai đọc được log là đăng ký được tài khoản và đặt lại mật khẩu của bất kỳ email nào. '
        + 'Đặt SMTP_USER (Gmail) + SMTP_PASS (App Password 16 ký tự) và OTP_DEV_MODE=false.'
    );
}

const jwtSecret = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');

if (!process.env.JWT_SECRET && !isTest) {
    console.warn('CẢNH BÁO: chưa cấu hình JWT_SECRET trong .env, đang dùng secret ngẫu nhiên cho phiên chạy này');
}
assertStrongSecret(process.env.JWT_SECRET, { production: isProduction });

const smtpUser = process.env.SMTP_USER || '';
const smtpPass = process.env.SMTP_PASS || '';
assertSmtpConfigured(process.env.OTP_DEV_MODE, { user: smtpUser, pass: smtpPass, production: isProduction });

module.exports = {
    assertStrongSecret,
    assertSmtpConfigured,
    resolveOtpDevMode,
    isSwaggerEnabled,
    isTest,
    env: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 3000),
    // Mặc định bật 1 hop khi deploy (NODE_ENV=production), tắt khi chạy ở máy local
    trustProxy: readTrustProxy(process.env.TRUST_PROXY, isProduction ? 1 : false),

    // Ký JWT: token truy cập ngắn hạn + refresh token dài hạn (bảng refresh_tokens)
    jwtSecret,
    accessTokenTtl: process.env.ACCESS_TOKEN_TTL || '30m',
    refreshTokenDays: Number(process.env.REFRESH_TOKEN_DAYS || 30),

    otp: {
        ttlMinutes: 5,
        maxAttempts: 5,
        resendCooldownSeconds: 60,
        // "Hạt tiêu" cho hash OTP: DB chỉ lưu HMAC-SHA256(mã, pepper). Mã chỉ có 6 chữ số nên
        // hash trần bị brute-force trong vài giây; có pepper thì đọc DB cũng không dò ra mã.
        pepper: process.env.OTP_PEPPER || jwtSecret
    },

    smtp: { user: smtpUser, pass: smtpPass },
    // Bật chế độ dev khi chưa cấu hình Gmail App Password (OTP in ra console server)
    otpDevMode: resolveOtpDevMode(process.env.OTP_DEV_MODE, smtpUser, smtpPass),

    // Chống dò mật khẩu / spam OTP. Trong môi trường test thì tắt để test ổn định.
    rateLimit: {
        enabled: !isTest,
        windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000),
        max: Number(process.env.RATE_LIMIT_MAX || 300),
        authMax: Number(process.env.RATE_LIMIT_AUTH_MAX || 30),
        // Hạn mức cho endpoint nặng, tính theo TÀI KHOẢN chứ không theo IP (xem buildUserLimiter)
        reportMax: Number(process.env.REPORT_RATE_MAX || 60),
        exportMax: Number(process.env.EXPORT_RATE_MAX || 20),
        // Cache báo cáo theo tài khoản, đơn vị ms (0 = tắt)
        reportCacheTtlMs: (process.env.REPORT_CACHE_TTL_MS === undefined || process.env.REPORT_CACHE_TTL_MS === '')
            ? 60000
            : Number(process.env.REPORT_CACHE_TTL_MS)
    },

    // Trần tài nguyên của pool PostgreSQL, xem db.js
    db: {
        poolMax: Number(process.env.DB_POOL_MAX || 10),
        idleTimeoutMs: Number(process.env.DB_IDLE_TIMEOUT_MS || 30000),
        connectionTimeoutMs: Number(process.env.DB_CONNECTION_TIMEOUT_MS || 5000),
        statementTimeoutMs: Number(process.env.DB_STATEMENT_TIMEOUT_MS || 30000),
        sslRejectUnauthorized: String(process.env.DB_SSL_REJECT_UNAUTHORIZED || '').toLowerCase() === 'true'
    },

    // Chống giữ kết nối vô hạn (slowloris): xem server.js
    server: {
        headersTimeoutMs: Number(process.env.SERVER_HEADERS_TIMEOUT_MS || 66000),
        keepAliveTimeoutMs: Number(process.env.SERVER_KEEP_ALIVE_TIMEOUT_MS || 65000),
        requestTimeoutMs: Number(process.env.SERVER_REQUEST_TIMEOUT_MS || 120000),
        maxConnections: Number(process.env.SERVER_MAX_CONNECTIONS || 256)
    },

    // Trang /api-docs chỉ mở ngoài production (hoặc khi bật rõ bằng SWAGGER_ENABLED=true),
    // vì ở production nó liệt kê miễn phí toàn bộ endpoint cho người lạ.
    swagger: {
        enabled: isSwaggerEnabled(process.env.SWAGGER_ENABLED, isProduction)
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
