const router = require('express').Router();
const controller = require('../controllers/insightController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');
const { reportLimiter } = require('../middlewares/rateLimit');
const { cached } = require('../middlewares/cache');

router.use(authMiddleware);
router.use(reportLimiter);
router.use(cached());

/** @openapi /api/insights: gợi ý tài chính theo luật (tỉ lệ tiết kiệm, xu hướng danh mục, cảnh báo ngân sách, dự báo) */
router.get('/', validate({
    query: {
        month: [R.string('Tháng')]
    }
}), asyncHandler(controller.index));

module.exports = router;
