const router = require('express').Router();
const controller = require('../controllers/goalController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

/** @openapi /api/goals: mục tiêu tiết kiệm gắn ví */
router.get('/', validate({
    query: { status: [R.oneOf('Trạng thái', ['ACTIVE', 'DONE', 'CANCELLED'])] }
}), asyncHandler(controller.index));

router.post('/', validate({
    body: {
        name: [R.required('Tên mục tiêu'), R.maxLength('Tên mục tiêu', 80)],
        target_amount: [R.required('Số tiền mục tiêu'), R.number('Số tiền mục tiêu'), R.positive('Số tiền mục tiêu')],
        wallet_id: [R.int('Ví')],
        target_date: [R.date('Ngày mục tiêu')],
        currency: [R.currency('Tiền tệ')]
    }
}), asyncHandler(controller.store));

router.get('/:id', asyncHandler(controller.show));

router.put('/:id', validate({
    body: {
        name: [R.maxLength('Tên mục tiêu', 80)],
        target_amount: [R.number('Số tiền mục tiêu'), R.positive('Số tiền mục tiêu')],
        wallet_id: [R.int('Ví')],
        target_date: [R.date('Ngày mục tiêu')],
        status: [R.oneOf('Trạng thái', ['ACTIVE', 'DONE', 'CANCELLED'])]
    }
}), asyncHandler(controller.update));

router.delete('/:id', asyncHandler(controller.destroy));

/** @openapi /api/goals/:id/contributions: nạp tiền vào mục tiêu (chuyển khoản ví nếu có ví nguồn) */
router.post('/:id/contributions', validate({
    body: {
        amount: [R.required('Số tiền nạp'), R.number('Số tiền nạp'), R.positive('Số tiền nạp')],
        from_wallet_id: [R.int('Ví nguồn')],
        contributed_at: [R.date('Ngày nạp')],
        client_ref: [R.maxLength('client_ref', 64)]
    }
}), asyncHandler(controller.contribute));

module.exports = router;
