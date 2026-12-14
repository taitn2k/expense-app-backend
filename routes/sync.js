const router = require('express').Router();
const controller = require('../controllers/syncController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

/** @openapi /api/sync/pull: lấy thay đổi từ server kể từ mốc thời gian (offline-first) */
router.get('/pull', validate({ query: { since: [R.date('Mốc thời gian')] } }), asyncHandler(controller.pull));

/**
 * @openapi /api/sync/push: đẩy thao tác đã làm khi offline lên server (idempotent theo client_ref)
 * Kiểm tra hình dạng body ở đây; danh sách thao tác rỗng/quá dài và mã thao tác lạ do syncService chặn.
 */
router.post('/push', validate({
    body: {
        operations: [R.array('Danh sách thao tác')],
        device_id: [R.maxLength('Mã thiết bị', 64)],
        since: [R.date('Mốc thời gian')]
    }
}), asyncHandler(controller.push));

module.exports = router;
