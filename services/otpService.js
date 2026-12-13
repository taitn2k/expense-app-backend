const crypto = require('crypto');
const pool = require('../db');
const config = require('../config');
const { deliverOtp } = require('./mailer');
const { ApiError, badRequest, tooMany, badGateway } = require('../utils/errors');

function generateOtp() {
    return String(crypto.randomInt(100000, 1000000));
}

/**
 * Hash của mã OTP để lưu vào DB. Dùng HMAC kèm pepper trong config chứ không phải SHA-256 trần:
 * không gian mã chỉ 10^6 nên hash trần bị brute-force trong vài giây, còn thiếu pepper thì không.
 */
function hashOtp(code) {
    return crypto.createHmac('sha256', config.otp.pepper).update(String(code).trim()).digest('hex');
}

/** So sánh hash theo thời gian hằng định để không lộ thông tin qua thời gian phản hồi. */
function sameHash(left, right) {
    const a = Buffer.from(String(left || ''), 'utf8');
    const b = Buffer.from(String(right || ''), 'utf8');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/**
 * Tạo và gửi OTP cho một mục đích (REGISTER hoặc RESET_PASSWORD).
 * Có chống spam: chỉ cho yêu cầu mã mới sau OTP_RESEND_COOLDOWN_SECONDS giây.
 * @returns {Promise<{channel: 'dev'|'email'}>}
 */
async function issueOtp({ email, fullName, purpose = 'REGISTER' }) {
    const recent = await pool.query(
        `SELECT CEIL(EXTRACT(EPOCH FROM (NOW() - created_at)))::int AS waited_seconds
         FROM OtpCodes
         WHERE email = $1 AND purpose = $2 AND created_at > NOW() - ($3::int * INTERVAL '1 second')
         ORDER BY otp_id DESC
         LIMIT 1`,
        [email, purpose, config.otp.resendCooldownSeconds]
    );
    if (recent.rows.length > 0) {
        const remaining = Math.max(config.otp.resendCooldownSeconds - recent.rows[0].waited_seconds, 1);
        throw tooMany(`Vui lòng chờ ${remaining} giây trước khi yêu cầu mã OTP mới`);
    }

    const code = generateOtp();

    await pool.query('UPDATE OtpCodes SET used = TRUE WHERE email = $1 AND purpose = $2 AND used = FALSE', [email, purpose]);
    await pool.query(
        `INSERT INTO OtpCodes (email, code_hash, expires_at, purpose)
         VALUES ($1, $2, NOW() + ($3::int * INTERVAL '1 minute'), $4)`,
        [email, hashOtp(code), config.otp.ttlMinutes, purpose]
    );

    try {
        const channel = await deliverOtp(email, fullName, code, purpose);
        return { channel };
    } catch (err) {
        // Không đẩy chi tiết SMTP ra client, nhưng đủ rõ để người cài đặt sửa .env.
        console.error('Gửi OTP thất bại:', err.message);
        throw badGateway('Không gửi được email OTP, kiểm tra SMTP_USER/SMTP_PASS hoặc bật OTP_DEV_MODE=true trong .env');
    }
}

/**
 * Kiểm tra mã OTP của một mục đích. Ném ApiError nếu sai/hết hạn/hết lượt.
 */
async function verifyOtp({ email, code, purpose = 'REGISTER' }) {
    const { rows } = await pool.query(
        `SELECT otp_id, code_hash, attempts FROM OtpCodes
         WHERE email = $1 AND purpose = $2 AND used = FALSE AND expires_at > NOW()
         ORDER BY otp_id DESC
         LIMIT 1`,
        [email, purpose]
    );

    if (rows.length === 0) {
        throw badRequest('Mã OTP sai hoặc đã hết hạn');
    }

    const otp = rows[0];

    // Giới hạn số lần thử: hết lượt thì phải yêu cầu mã mới
    if (otp.attempts >= config.otp.maxAttempts) {
        throw tooMany('Bạn đã nhập sai quá nhiều lần, vui lòng yêu cầu mã OTP mới');
    }

    if (!sameHash(otp.code_hash, hashOtp(code))) {
        const failed = await pool.query(
            'UPDATE OtpCodes SET attempts = attempts + 1 WHERE otp_id = $1 RETURNING attempts',
            [otp.otp_id]
        );
        const remaining = config.otp.maxAttempts - failed.rows[0].attempts;
        throw badRequest(remaining > 0
            ? `Mã OTP không đúng, bạn còn ${remaining} lần thử`
            : 'Bạn đã nhập sai quá nhiều lần, vui lòng yêu cầu mã OTP mới');
    }

    await pool.query('UPDATE OtpCodes SET used = TRUE WHERE otp_id = $1', [otp.otp_id]);
    return true;
}

module.exports = { issueOtp, verifyOtp, generateOtp, hashOtp, ApiError };
