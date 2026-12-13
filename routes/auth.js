const router = require('express').Router();
const controller = require('../controllers/authController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');
const { authLimiter } = require('../middlewares/rateLimit');

const email = [R.required('Email'), R.email('Email')];

/** @openapi /api/auth/register: Đăng ký tài khoản bằng email và gửi mã OTP */
router.post('/register', authLimiter, validate({
    body: {
        email,
        full_name: [R.required('Họ tên'), R.minLength('Họ tên', 2), R.maxLength('Họ tên', 120)],
        password: [R.required('Mật khẩu'), R.minLength('Mật khẩu', 8), R.maxLength('Mật khẩu', 100)]
    }
}), asyncHandler(controller.register));

/** @openapi /api/auth/verify-register: Xác nhận OTP để kích hoạt tài khoản */
router.post('/verify-register', authLimiter, validate({
    body: {
        email,
        code: [R.required('Mã OTP'), R.minLength('Mã OTP', 6), R.maxLength('Mã OTP', 6)]
    }
}), asyncHandler(controller.verifyRegister));

/** @openapi /api/auth/login: Đăng nhập, trả access token + refresh token */
router.post('/login', authLimiter, validate({
    body: { email, password: [R.required('Mật khẩu')] }
}), asyncHandler(controller.login));

/** @openapi /api/auth/refresh: Đổi refresh token lấy access token mới */
router.post('/refresh', validate({
    body: { refresh_token: [R.required('Refresh token')] }
}), asyncHandler(controller.refresh));

router.post('/logout', authMiddleware, asyncHandler(controller.logout));

/** @openapi /api/auth/forgot-password: Gửi OTP đặt lại mật khẩu */
router.post('/forgot-password', authLimiter, validate({ body: { email } }), asyncHandler(controller.forgotPassword));

/** @openapi /api/auth/reset-password: Đặt lại mật khẩu bằng OTP */
router.post('/reset-password', authLimiter, validate({
    body: {
        email,
        code: [R.required('Mã OTP')],
        new_password: [R.required('Mật khẩu mới'), R.minLength('Mật khẩu mới', 8), R.maxLength('Mật khẩu mới', 100)]
    }
}), asyncHandler(controller.resetPassword));

/** @openapi /api/auth/change-password: Đổi mật khẩu khi đã đăng nhập */
router.post('/change-password', authMiddleware, validate({
    body: {
        current_password: [R.required('Mật khẩu hiện tại')],
        new_password: [R.required('Mật khẩu mới'), R.minLength('Mật khẩu mới', 8), R.maxLength('Mật khẩu mới', 100)]
    }
}), asyncHandler(controller.changePassword));

router.get('/me', authMiddleware, asyncHandler(controller.me));

router.put('/profile', authMiddleware, validate({
    body: {
        full_name: [R.minLength('Họ tên', 2), R.maxLength('Họ tên', 120)],
        default_currency: [R.currency('Tiền tệ')],
        alert_threshold: [R.int('Ngưỡng cảnh báo'), R.min('Ngưỡng cảnh báo', 1), R.max('Ngưỡng cảnh báo', 100)]
    }
}), asyncHandler(controller.updateProfile));

router.get('/sessions', authMiddleware, asyncHandler(controller.sessions));

module.exports = router;
