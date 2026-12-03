const router = require('express').Router();
const controller = require('../controllers/currencyController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

/** @openapi /api/currencies: danh sách tiền tệ và tỷ giá quy về tiền tệ gốc */
router.get('/', asyncHandler(controller.index));

/** @openapi /api/currencies/:code: cập nhật tỷ giá */
router.put('/:code', validate({
    body: { rate_to_vnd: [R.required('Tỷ giá'), R.number('Tỷ giá'), R.positive('Tỷ giá')] }
}), asyncHandler(controller.update));

module.exports = router;
