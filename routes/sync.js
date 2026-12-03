const router = require('express').Router();
const controller = require('../controllers/syncController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

/** @openapi /api/sync/pull: lấy thay đổi từ server kể từ mốc thời gian (offline-first) */
router.get('/pull', validate({ query: { since: [R.date('Mốc thời gian')] } }), asyncHandler(controller.pull));

/** @openapi /api/sync/push: đẩy thao tác đã làm khi offline lên server (idempotent theo client_ref) */
router.post('/push', asyncHandler(controller.push));

module.exports = router;
