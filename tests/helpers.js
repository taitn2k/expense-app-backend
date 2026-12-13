const jwt = require('jsonwebtoken');

/** Token truy cập hợp lệ dùng cho các test không cần dữ liệu thật. */
function tokenFor(userId = 1, role = 'USER', email = 'test@example.com') {
    return jwt.sign({ user_id: userId, email, role }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

function bearer(userId = 1, role = 'USER') {
    return `Bearer ${tokenFor(userId, role)}`;
}

/**
 * Đặt một mã OTP đã biết cho email rồi trả lại chính mã đó.
 *
 * DB không còn lưu mã thô (chỉ có code_hash), nên test ghi hash của mã đã biết vào hàng OTP đang
 * chờ rồi đi tiếp luồng xác nhận qua API thật. Nhờ vậy vẫn kiểm được đăng ký / đặt lại mật khẩu
 * đầu-cuối mà không phải đọc mã từ DB.
 */
async function setOtp(email, purpose = 'REGISTER', code = '123456') {
    const pool = require('../db');
    const { hashOtp } = require('../services/otpService');

    const { rowCount } = await pool.query(
        `UPDATE OtpCodes SET code_hash = $1
         WHERE otp_id = (SELECT otp_id FROM OtpCodes
                         WHERE email = $2 AND purpose = $3 AND used = FALSE
                         ORDER BY otp_id DESC LIMIT 1)`,
        [hashOtp(code), email, purpose]
    );
    if (rowCount === 0) throw new Error(`Không có OTP đang chờ cho ${email} (${purpose})`);
    return code;
}

module.exports = { tokenFor, bearer, setOtp };
