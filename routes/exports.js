const router = require('express').Router();
const controller = require('../controllers/exportController');
const asyncHandler = require('../utils/asyncHandler');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

/** @openapi /api/exports/transactions.csv: xuất giao dịch đã lọc ra CSV */
router.get('/transactions.csv', asyncHandler(controller.transactionsCsv));

/** @openapi /api/exports/categories.csv: xuất báo cáo danh mục ra CSV */
router.get('/categories.csv', asyncHandler(controller.categoriesCsv));

/** @openapi /api/exports/monthly.pdf: xuất báo cáo tháng ra PDF */
router.get('/monthly.pdf', asyncHandler(controller.monthlyPdf));

module.exports = router;
