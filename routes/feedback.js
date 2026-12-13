const router = require('express').Router();
const controller = require('../controllers/feedbackController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

/** @openapi /api/feedback: người dùng gửi đánh giá ứng dụng hoặc báo lỗi lên server */
router.post('/', validate({
    body: {
        type: [R.required('Loại phản hồi'), R.enumOf('Loại phản hồi', ['RATING', 'BUG', 'OTHER'])],
        content: [R.required('Nội dung'), R.minLength('Nội dung', 3), R.maxLength('Nội dung', 2000)],
        rating: [R.int('Số sao'), R.min('Số sao', 1), R.max('Số sao', 5)],
        title: [R.maxLength('Tiêu đề', 120)],
        app_version: [R.maxLength('Phiên bản ứng dụng', 40)],
        device_info: [R.maxLength('Thiết bị', 160)]
    }
}), asyncHandler(controller.store));

module.exports = router;
