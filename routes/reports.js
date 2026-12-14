const router = require('express').Router();
const controller = require('../controllers/reportController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');
const { reportLimiter } = require('../middlewares/rateLimit');
const { cached } = require('../middlewares/cache');

const PERIODS = ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];

router.use(authMiddleware);
// Báo cáo là nhóm endpoint tính toán nặng nhất: hạn mức theo tài khoản + cache ngắn hạn.
router.use(reportLimiter);
router.use(cached());

const dateQuery = {
    from: [R.date('Từ ngày')],
    to: [R.date('Đến ngày')],
    month: [R.month('Tháng')],
    on_date: [R.date('Mốc so sánh')],
    type: [R.oneOf('Loại', ['INCOME', 'EXPENSE'])],
    // Ví/danh mục 0 nghĩa là "tất cả" nên cho phép từ 0 trở lên.
    wallet_id: [R.int('Ví'), R.min('Ví', 0)],
    category_id: [R.int('Danh mục'), R.min('Danh mục', 0)],
    limit: [R.int('limit'), R.min('limit', 1), R.max('limit', 50)]
};

/** @openapi /api/reports/categories: báo cáo theo danh mục */
router.get('/categories', validate({ query: dateQuery }), asyncHandler(controller.categories));

/** @openapi /api/reports/monthly: báo cáo theo tháng */
router.get('/monthly', validate({ query: dateQuery }), asyncHandler(controller.monthly));

/** @openapi /api/reports/compare: so sánh kỳ này với kỳ liền trước */
router.get('/compare', validate({ query: { ...dateQuery, period: [R.oneOf('Kỳ', PERIODS)] } }), asyncHandler(controller.compare));

/** @openapi /api/reports/top-expenses: top khoản chi lớn nhất */
router.get('/top-expenses', validate({ query: dateQuery }), asyncHandler(controller.topExpenses));

/** @openapi /api/reports/forecast: dự báo chi tiêu cuối tháng */
router.get('/forecast', validate({ query: dateQuery }), asyncHandler(controller.forecast));

/** @openapi /api/reports/cashflow: dòng tiền theo ngày */
router.get('/cashflow', validate({ query: dateQuery }), asyncHandler(controller.cashflow));

/** @openapi /api/reports/dashboard: bảng điều khiển tổng hợp */
router.get('/dashboard', validate({ query: dateQuery }), asyncHandler(controller.dashboard));

module.exports = router;
