const router = require('express').Router();
const controller = require('../controllers/exportController');
const asyncHandler = require('../utils/asyncHandler');
const { authMiddleware } = require('../middlewares/auth');
const { exportLimiter } = require('../middlewares/rateLimit');

router.use(authMiddleware);
// Tạo file CSV/PDF tốn CPU và băng thông nên giới hạn theo tài khoản, không cache (nội dung file).
router.use(exportLimiter);

/** @openapi /api/exports/transactions.csv: xuất giao dịch đã lọc ra CSV */
router.get('/transactions.csv', asyncHandler(controller.transactionsCsv));

/** @openapi /api/exports/categories.csv: xuất báo cáo danh mục ra CSV */
router.get('/categories.csv', asyncHandler(controller.categoriesCsv));

/** @openapi /api/exports/monthly.pdf: xuất báo cáo tháng ra PDF */
router.get('/monthly.pdf', asyncHandler(controller.monthlyPdf));

module.exports = router;
