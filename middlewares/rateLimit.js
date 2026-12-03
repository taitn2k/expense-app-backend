const rateLimit = require('express-rate-limit');
const config = require('../config');

function buildLimiter(limit, message) {
    return rateLimit({
        windowMs: config.rateLimit.windowMs,
        limit,
        standardHeaders: true,
        legacyHeaders: false,
        // Tắt khi chạy test để bộ test Jest/supertest không phụ thuộc bộ đếm
        skip: () => !config.rateLimit.enabled,
        handler: (req, res) => res.status(429).json({ message })
    });
}

/** Giới hạn chung cho toàn bộ API. */
const apiLimiter = buildLimiter(config.rateLimit.max, 'Bạn đã gửi quá nhiều yêu cầu, vui lòng thử lại sau');

/** Giới hạn chặt hơn cho đăng nhập / OTP để chống dò mật khẩu. */
const authLimiter = buildLimiter(config.rateLimit.authMax, 'Quá nhiều lần thử đăng nhập, vui lòng chờ rồi thử lại');

module.exports = { apiLimiter, authLimiter, buildLimiter };
