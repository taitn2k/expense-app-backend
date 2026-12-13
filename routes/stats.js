const router = require('express').Router();
const reportController = require('../controllers/reportController');
const asyncHandler = require('../utils/asyncHandler');
const { authMiddleware } = require('../middlewares/auth');
const { reportLimiter } = require('../middlewares/rateLimit');
const { cached } = require('../middlewares/cache');

router.use(authMiddleware);
// Cùng nhóm nặng như báo cáo: thống kê tổng quan được app gọi lại rất thường xuyên.
router.use(reportLimiter);
router.use(cached());

/** @openapi /api/stats/overview: thống kê tổng quan (dạng dữ liệu cũ, app Android đang dùng) */
router.get('/overview', asyncHandler(reportController.overview));

/** @openapi /api/stats/dashboard: bảng điều khiển mở rộng */
router.get('/dashboard', asyncHandler(reportController.dashboard));

module.exports = router;
