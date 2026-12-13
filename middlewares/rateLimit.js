const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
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

/**
 * Khoá đếm của hạn mức "theo tài khoản".
 * Hạn mức theo IP không đủ cho các endpoint nặng: một tài khoản thật vẫn spam được, còn nhiều người
 * dùng chung một IP (NAT của nhà mạng) lại bị chặn oan. Middleware này chạy sau authMiddleware nên
 * thường đã có req.user; nếu thiếu thì quy về IP đã chuẩn hoá IPv6 (ipKeyGenerator).
 * Tách thành hàm thuần để test được hành vi khoá mà không cần dựng HTTP.
 */
function userKeyGenerator(req) {
    return req.user && req.user.user_id
        ? `u:${req.user.user_id}`
        : `ip:${ipKeyGenerator(req.ip)}`;
}

/**
 * Hạn mức theo TÀI KHOẢN cho các endpoint nặng (báo cáo, xuất file).
 */
function buildUserLimiter(limit, message) {
    return rateLimit({
        windowMs: config.rateLimit.windowMs,
        limit,
        standardHeaders: true,
        legacyHeaders: false,
        skip: () => !config.rateLimit.enabled,
        keyGenerator: userKeyGenerator,
        handler: (req, res) => res.status(429).json({ message })
    });
}

/** Giới hạn chung cho toàn bộ API. */
const apiLimiter = buildLimiter(config.rateLimit.max, 'Bạn đã gửi quá nhiều yêu cầu, vui lòng thử lại sau');

/** Giới hạn chặt hơn cho đăng nhập / OTP để chống dò mật khẩu. */
const authLimiter = buildLimiter(config.rateLimit.authMax, 'Quá nhiều lần thử đăng nhập, vui lòng chờ rồi thử lại');

/** Giới hạn theo tài khoản cho báo cáo (tính toán nặng). */
const reportLimiter = buildUserLimiter(config.rateLimit.reportMax, 'Bạn đã xem báo cáo quá nhiều lần, vui lòng thử lại sau');

/** Giới hạn theo tài khoản cho xuất file / sao lưu (tạo file, tốn CPU và băng thông). */
const exportLimiter = buildUserLimiter(config.rateLimit.exportMax, 'Bạn đã xuất file quá nhiều lần, vui lòng thử lại sau');

module.exports = {
    apiLimiter,
    authLimiter,
    reportLimiter,
    exportLimiter,
    userKeyGenerator,
    buildLimiter,
    buildUserLimiter
};
