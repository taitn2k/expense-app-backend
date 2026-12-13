const jwt = require('jsonwebtoken');
const config = require('../config');
const pool = require('../db');
const { unauthorized, forbidden } = require('../utils/errors');
const { parseId } = require('../utils/ids');
const { invalidateUser } = require('./cache');

/** Đọc token truy cập từ header Authorization: Bearer <token>. */
function extractToken(req) {
    const header = req.headers.authorization || '';
    return header.startsWith('Bearer ') ? header.slice(7).trim() : null;
}

/**
 * Chặn request không có token hợp lệ, gán req.user = {user_id, email, role}.
 *
 * Token còn hạn nhưng tài khoản đã bị xoá khỏi bảng users cũng bị coi là không hợp lệ:
 * nếu chỉ tin chữ ký JWT thì các câu ghi sẽ vi phạm khoá ngoại (users) và trả 500
 * "Lỗi hệ thống, vui lòng thử lại sau" trong khi các câu đọc vẫn trả 200 - đúng lỗi
 * người dùng gặp khi lưu khoản nợ. Trả 401 để app xoá phiên và yêu cầu đăng nhập lại.
 */
async function authMiddleware(req, res, next) {
    const token = extractToken(req);
    if (!token) return next(unauthorized('Thiếu token xác thực'));

    let payload;
    try {
        payload = jwt.verify(token, config.jwtSecret);
    } catch {
        return next(unauthorized('Token không hợp lệ hoặc đã hết hạn'));
    }

    const userId = parseId(payload.user_id);
    if (!userId) return next(unauthorized('Token không hợp lệ hoặc đã hết hạn'));

    try {
        const { rows } = await pool.query('SELECT user_id, email, role FROM users WHERE user_id = $1', [userId]);
        if (rows.length === 0) {
            return next(unauthorized('Tài khoản không còn tồn tại, vui lòng đăng nhập lại'));
        }
        req.user = { user_id: rows[0].user_id, email: rows[0].email, role: rows[0].role };
        // Thao tác ghi xong thì báo cáo đã cache của CHÍNH người này phải bỏ đi, nếu không họ vừa
        // thêm giao dịch đã thấy số liệu cũ. Đặt ở đây vì mọi route ghi đều đi qua authMiddleware.
        if (req.method !== 'GET' && req.method !== 'HEAD') invalidateUser(req.user.user_id);
        return next();
    } catch (err) {
        return next(err);
    }
}

/** Yêu cầu quyền cụ thể (ví dụ ADMIN), dùng sau authMiddleware. */
function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user || !roles.includes(req.user.role)) {
            return next(forbidden());
        }
        return next();
    };
}

module.exports = { authMiddleware, requireRole, extractToken };
