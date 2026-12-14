const router = require('express').Router();
const controller = require('../controllers/exportController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');
const { exportLimiter } = require('../middlewares/rateLimit');

router.use(authMiddleware);
// Tạo file CSV/PDF tốn CPU và băng thông nên giới hạn theo tài khoản, không cache (nội dung file).
router.use(exportLimiter);

/** Tham số lọc dùng chung cho các file xuất (trần limit khớp exportService: tối đa 5000 dòng). */
const exportQuery = {
    month: [R.month('Tháng')],
    from: [R.date('Từ ngày')],
    to: [R.date('Đến ngày')],
    type: [R.oneOf('Loại', ['INCOME', 'EXPENSE'])],
    limit: [R.int('limit'), R.min('limit', 1), R.max('limit', 5000)]
};

/** @openapi /api/exports/transactions.csv: xuất giao dịch đã lọc ra CSV */
router.get('/transactions.csv', validate({ query: exportQuery }), asyncHandler(controller.transactionsCsv));

/** @openapi /api/exports/categories.csv: xuất báo cáo danh mục ra CSV */
router.get('/categories.csv', validate({ query: exportQuery }), asyncHandler(controller.categoriesCsv));

/** @openapi /api/exports/monthly.pdf: xuất báo cáo tháng ra PDF */
router.get('/monthly.pdf', validate({ query: exportQuery }), asyncHandler(controller.monthlyPdf));

module.exports = router;
