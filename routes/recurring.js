const router = require('express').Router();
const controller = require('../controllers/recurringController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];

router.use(authMiddleware);

/** @openapi /api/recurring: giao dịch định kỳ, cron tự sinh khi tới hạn */
router.get('/', validate({
    query: { include_inactive: [R.boolean('Bao gồm mục đã tắt')] }
}), asyncHandler(controller.index));

/** @openapi /api/recurring/run: sinh ngay các giao dịch tới hạn (dùng để demo/kiểm thử cron) */
router.post('/run', validate({ body: { as_of: [R.date('Ngày chạy')] } }), asyncHandler(controller.runNow));

router.post('/', validate({
    body: {
        category_id: [R.required('Danh mục'), R.int('Danh mục')],
        amount: [R.required('Số tiền'), R.number('Số tiền'), R.positive('Số tiền')],
        type: [R.required('Loại giao dịch'), R.oneOf('Loại giao dịch', ['INCOME', 'EXPENSE'])],
        frequency: [R.oneOf('Tần suất', FREQUENCIES)],
        interval_count: [R.int('Chu kỳ lặp'), R.min('Chu kỳ lặp', 1), R.max('Chu kỳ lặp', 60)],
        start_date: [R.date('Ngày bắt đầu')],
        end_date: [R.date('Ngày kết thúc')],
        wallet_id: [R.int('Ví')]
    }
}), asyncHandler(controller.store));

router.put('/:id', validate({
    body: {
        amount: [R.number('Số tiền'), R.positive('Số tiền')],
        frequency: [R.oneOf('Tần suất', FREQUENCIES)],
        interval_count: [R.int('Chu kỳ lặp'), R.min('Chu kỳ lặp', 1), R.max('Chu kỳ lặp', 60)],
        is_active: [R.boolean('Kích hoạt')],
        end_date: [R.date('Ngày kết thúc')]
    }
}), asyncHandler(controller.update));

router.delete('/:id', asyncHandler(controller.destroy));
router.get('/:id/runs', asyncHandler(controller.runs));

module.exports = router;
