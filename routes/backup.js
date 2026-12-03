const router = require('express').Router();
const controller = require('../controllers/backupController');
const asyncHandler = require('../utils/asyncHandler');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

/** @openapi /api/backup/export: tải file JSON sao lưu toàn bộ dữ liệu */
router.get('/export', asyncHandler(controller.exportAll));

/**
 * @openapi /api/backup/restore: phục hồi dữ liệu từ file sao lưu.
 * Body: { "payload": <nội dung file sao lưu> } hoặc chính nội dung file.
 */
router.post('/restore', asyncHandler(controller.restore));

module.exports = router;
