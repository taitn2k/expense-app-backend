const crypto = require('crypto');
const pool = require('../db');
const config = require('../config');
const { issueOtp, verifyOtp } = require('./otpService');
const { parsePagination } = require('../utils/query');
const { unauthorized, notFound, conflict, badRequest, forbidden } = require('../utils/errors');
const { todayInVietnam } = require('../utils/dates');

const PASSWORD_RESET_PURPOSE = 'RESET_PASSWORD';

function hashToken(token) {
    return crypto.createHash('sha256').update(token).digest('hex');
}

function publicUser(row) {
    if (!row) return null;
    return {
        user_id: row.user_id,
        username: row.username,
        email: row.email,
        full_name: row.full_name,
        role: row.role,
        balance: Number(row.balance || 0),
        default_currency: row.default_currency || config.defaultCurrency,
        alert_threshold: Number(row.alert_threshold || 80),
        is_verified: row.is_verified
    };
}

/** Cấp cặp token: access token (JWT ngắn hạn) + refresh token (lưu hash trong DB). */
async function issueTokens(user, userAgent = null) {
    const jwt = require('jsonwebtoken');
    const accessToken = jwt.sign(
        { user_id: user.user_id, email: user.email, role: user.role },
        config.jwtSecret,
        { expiresIn: config.accessTokenTtl }
    );

    const refreshToken = crypto.randomBytes(48).toString('hex');
    await pool.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent)
         VALUES ($1, $2, NOW() + ($3::int * INTERVAL '1 day'), $4)`,
        [user.user_id, hashToken(refreshToken), config.refreshTokenDays, userAgent ? String(userAgent).slice(0, 255) : null]
    );

    return { accessToken, refreshToken };
}

async function buildAuthPayload(user, userAgent) {
    const { accessToken, refreshToken } = await issueTokens(user, userAgent);
    return {
        token: accessToken,
        access_token: accessToken,
        refresh_token: refreshToken,
        expires_in: config.accessTokenTtl,
        user: publicUser(user)
    };
}

/** Đăng ký (hoặc đăng ký lại khi chưa xác thực): tạo tài khoản và gửi OTP. */
async function register({ email, fullName, password }) {
    const existing = await pool.query('SELECT user_id, is_verified FROM Users WHERE email = $1', [email]);
    if (existing.rows.length > 0 && existing.rows[0].is_verified) {
        throw conflict('Email này đã được đăng ký và xác thực');
    }

    // Chỉ cho đăng ký khi họ tên chưa từng được dùng. Tài khoản cùng email nhưng chưa xác thực là
    // lần đăng ký đang dở của chính người này (đăng ký lại để gửi lại OTP) nên vẫn cho qua.
    const nameTaken = await pool.query(
        'SELECT user_id FROM Users WHERE LOWER(TRIM(full_name)) = LOWER(TRIM($1)) AND email <> $2 LIMIT 1',
        [fullName, email]
    );
    if (nameTaken.rows.length > 0) {
        throw conflict('Tên này đã được sử dụng, vui lòng chọn tên khác');
    }

    const bcrypt = require('bcryptjs');
    const hash = await bcrypt.hash(password, 10);
    const baseUsername =
        email.split('@')[0].replace(/[^a-zA-Z0-9_]/g, '_') +
        '_' +
        Math.floor(100 + Math.random() * 900);

    if (existing.rows.length === 0) {
        await pool.query(
            'INSERT INTO Users (username, email, password_hash, full_name, is_verified) VALUES ($1, $2, $3, $4, FALSE)',
            [baseUsername, email, hash, fullName]
        );
    } else {
        await pool.query(
            'UPDATE Users SET password_hash = $1, full_name = $2, is_verified = FALSE, updated_at = NOW() WHERE email = $3',
            [hash, fullName, email]
        );
    }

    const { channel } = await issueOtp({ email, fullName, purpose: 'REGISTER' });

    return {
        channel,
        message: channel === 'dev'
            ? 'Đã tạo mã OTP (chế độ dev: xem mã trong console của server)'
            : 'Đã gửi mã OTP về email, vui lòng nhập để xác nhận đăng ký'
    };
}

async function verifyRegister({ email, code }) {
    await verifyOtp({ email, code, purpose: 'REGISTER' });
    await pool.query('UPDATE Users SET is_verified = TRUE, updated_at = NOW() WHERE email = $1', [email]);
    return { message: 'Xác nhận email thành công! Bây giờ bạn có thể đăng nhập' };
}

async function login({ email, password, userAgent }) {
    const bcrypt = require('bcryptjs');
    const { rows } = await pool.query('SELECT * FROM Users WHERE email = $1', [email]);
    if (rows.length === 0) {
        throw unauthorized('Sai email hoặc mật khẩu');
    }

    const user = rows[0];
    if (!user.is_verified) {
        throw forbidden('Tài khoản chưa xác nhận OTP qua email');
    }

    const ok = await bcrypt.compare(password, user.password_hash || '');
    if (!ok) {
        throw unauthorized('Sai email hoặc mật khẩu');
    }

    // Mỗi người dùng luôn có ít nhất một ví mặc định
    const walletService = require('./walletService');
    await walletService.ensureDefaultWallet(user.user_id, user.default_currency || config.defaultCurrency);

    return buildAuthPayload(user, userAgent);
}

/** Đổi refresh token lấy access token mới (token cũ bị thu hồi - rotation). */
async function refresh({ refreshToken, userAgent }) {
    if (!refreshToken) throw badRequest('Thiếu refresh token');
    const hash = hashToken(String(refreshToken).trim());

    const { rows } = await pool.query(
        `SELECT rt.token_id, rt.user_id, rt.expires_at, rt.revoked, u.*
         FROM refresh_tokens rt
         JOIN Users u ON u.user_id = rt.user_id
         WHERE rt.token_hash = $1`,
        [hash]
    );

    if (rows.length === 0) throw unauthorized('Refresh token không hợp lệ');
    const record = rows[0];
    if (record.revoked) throw unauthorized('Refresh token đã bị thu hồi');
    if (new Date(record.expires_at).getTime() < Date.now()) throw unauthorized('Refresh token đã hết hạn');
    if (!record.is_verified) throw forbidden('Tài khoản chưa xác nhận OTP qua email');

    const { accessToken, refreshToken: newToken } = await issueTokens(record, userAgent);
    await pool.query(
        'UPDATE refresh_tokens SET revoked = TRUE, replaced_by = $1 WHERE token_id = $2',
        [hashToken(newToken), record.token_id]
    );

    return {
        token: accessToken,
        access_token: accessToken,
        refresh_token: newToken,
        expires_in: config.accessTokenTtl,
        user: publicUser(record)
    };
}

/** Thu hồi một refresh token (đăng xuất thiết bị hiện tại). */
async function logout({ refreshToken, userId }) {
    if (refreshToken) {
        await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = $1', [hashToken(String(refreshToken).trim())]);
    } else if (userId) {
        await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = $1', [userId]);
    }
    return { message: 'Đã đăng xuất' };
}

/** Quên mật khẩu: gửi OTP đặt lại (không tiết lộ email có tồn tại hay không). */
async function forgotPassword({ email }) {
    const { rows } = await pool.query('SELECT user_id, full_name FROM Users WHERE email = $1', [email]);
    if (rows.length === 0) {
        return { message: 'Nếu email tồn tại, mã OTP đặt lại mật khẩu đã được gửi' };
    }

    const { channel } = await issueOtp({
        email,
        fullName: rows[0].full_name,
        purpose: PASSWORD_RESET_PURPOSE
    });

    return {
        channel,
        message: channel === 'dev'
            ? 'Đã tạo mã OTP đặt lại mật khẩu (chế độ dev: xem mã trong console của server)'
            : 'Đã gửi mã OTP đặt lại mật khẩu về email'
    };
}

/** Đặt lại mật khẩu bằng OTP, thu hồi toàn bộ phiên cũ. */
async function resetPassword({ email, code, newPassword }) {
    const { rows } = await pool.query('SELECT user_id FROM Users WHERE email = $1', [email]);
    if (rows.length === 0) throw notFound('Không tìm thấy tài khoản với email này');

    await verifyOtp({ email, code, purpose: PASSWORD_RESET_PURPOSE });

    const bcrypt = require('bcryptjs');
    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE Users SET password_hash = $1, updated_at = NOW() WHERE email = $2', [hash, email]);
    await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = $1', [rows[0].user_id]);

    return { message: 'Đặt lại mật khẩu thành công, vui lòng đăng nhập lại' };
}

/** Đổi mật khẩu khi đã đăng nhập. */
async function changePassword({ userId, currentPassword, newPassword }) {
    const bcrypt = require('bcryptjs');
    const { rows } = await pool.query('SELECT * FROM Users WHERE user_id = $1', [userId]);
    if (rows.length === 0) throw notFound('Không tìm thấy người dùng');

    const ok = await bcrypt.compare(currentPassword || '', rows[0].password_hash || '');
    if (!ok) throw unauthorized('Mật khẩu hiện tại không đúng');

    const hash = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE Users SET password_hash = $1, updated_at = NOW() WHERE user_id = $2', [hash, userId]);
    // Thu hồi các phiên khác (giữ token hiện tại hoạt động tới khi hết hạn ngắn)
    await pool.query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = $1', [userId]);

    return { message: 'Đổi mật khẩu thành công, các thiết bị khác cần đăng nhập lại' };
}

/** Hồ sơ người dùng đang đăng nhập. */
async function profile(userId) {
    const { rows } = await pool.query('SELECT * FROM Users WHERE user_id = $1', [userId]);
    if (rows.length === 0) throw notFound('Không tìm thấy người dùng');

    const { rows: walletRows } = await pool.query(
        `SELECT w.currency, w.balance, c.rate_to_vnd
         FROM wallets w LEFT JOIN currencies c ON c.code = w.currency
         WHERE w.user_id = $1 AND w.is_archived = FALSE`,
        [userId]
    );
    const byCurrency = walletRows.reduce((acc, row) => {
        const currency = row.currency || config.defaultCurrency;
        const current = acc[currency] || { currency, balance: 0, rate_to_vnd: Number(row.rate_to_vnd || 1) };
        current.balance = Number((current.balance + Number(row.balance)).toFixed(2));
        acc[currency] = current;
        return acc;
    }, {});

    return {
        user: publicUser(rows[0]),
        wallet_count: walletRows.length,
        balances_by_currency: Object.values(byCurrency),
        server_date: todayInVietnam()
    };
}

/** Cập nhật hồ sơ: họ tên, tiền tệ mặc định, ngưỡng cảnh báo ngân sách. */
async function updateProfile({ userId, fullName, defaultCurrency, alertThreshold }) {
    const fields = [];
    const params = [];
    if (fullName !== undefined) {
        params.push(fullName);
        fields.push(`full_name = $${params.length}`);
    }
    if (defaultCurrency !== undefined) {
        params.push(String(defaultCurrency).toUpperCase());
        fields.push(`default_currency = $${params.length}`);
    }
    if (alertThreshold !== undefined) {
        params.push(Number(alertThreshold));
        fields.push(`alert_threshold = $${params.length}`);
    }
    if (fields.length === 0) throw badRequest('Không có thông tin nào để cập nhật');

    params.push(userId);
    const { rows } = await pool.query(
        `UPDATE Users SET ${fields.join(', ')}, updated_at = NOW() WHERE user_id = $${params.length} RETURNING *`,
        params
    );
    if (rows.length === 0) throw notFound('Không tìm thấy người dùng');
    return { message: 'Đã cập nhật hồ sơ', user: publicUser(rows[0]) };
}

/** Danh sách phiên đăng nhập còn hiệu lực (hiển thị cho người dùng). */
async function listSessions(userId, query = {}) {
    const { limit, offset, page } = parsePagination(query);
    const { rows } = await pool.query(
        `SELECT token_id, user_agent, created_at, expires_at, revoked
         FROM refresh_tokens WHERE user_id = $1
         ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
        [userId, limit, offset]
    );
    const { rows: countRows } = await pool.query('SELECT COUNT(*)::int AS total FROM refresh_tokens WHERE user_id = $1', [userId]);
    return { page, limit, total: countRows[0].total, sessions: rows };
}

module.exports = {
    register,
    verifyRegister,
    login,
    refresh,
    logout,
    forgotPassword,
    resetPassword,
    changePassword,
    profile,
    updateProfile,
    listSessions,
    issueTokens,
    publicUser,
    hashToken,
    PASSWORD_RESET_PURPOSE
};
