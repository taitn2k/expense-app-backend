const router = require('express').Router();
const controller = require('../controllers/budgetController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

const PERIODS = ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];

router.use(authMiddleware);

/** Tham số lọc của danh sách ngân sách: trước đây không được kiểm tra nên kỳ sai vẫn lọt xuống SQL. */
const listQuery = {
    month: [R.month('Tháng')],
    period: [R.oneOf('Kỳ ngân sách', PERIODS)],
    include_inactive: [R.boolean('Bao gồm ngân sách đã tắt')]
};

/** @openapi /api/budgets: ngân sách theo danh mục + theo kỳ, có cảnh báo và rollover */
router.get('/', validate({ query: listQuery }), asyncHandler(controller.index));
router.get('/alerts', validate({ query: listQuery }), asyncHandler(controller.alerts));

/** @openapi /api/budgets/envelopes: ngân sách chuyển tiếp cộng dồn nhiều kỳ */
router.get('/envelopes', validate({
    query: {
        month: [R.string('Tháng')],
        periods: [R.int('Số kỳ cộng dồn'), R.min('Số kỳ cộng dồn', 1), R.max('Số kỳ cộng dồn', 12)]
    }
}), asyncHandler(controller.envelopes));

router.post('/', validate({
    body: {
        category_id: [R.required('Danh mục'), R.int('Danh mục')],
        amount: [R.required('Số tiền'), R.number('Số tiền'), R.positive('Số tiền')],
        period: [R.oneOf('Kỳ ngân sách', PERIODS)],
        start_date: [R.date('Ngày bắt đầu')],
        alert_threshold: [R.int('Ngưỡng cảnh báo'), R.min('Ngưỡng cảnh báo', 1), R.max('Ngưỡng cảnh báo', 100)],
        rollover: [R.boolean('Rollover')],
        wallet_id: [R.int('Ví')],
        currency: [R.currency('Tiền tệ')]
    }
}), asyncHandler(controller.store));

router.put('/:id', validate({
    body: {
        amount: [R.number('Số tiền'), R.positive('Số tiền')],
        period: [R.oneOf('Kỳ ngân sách', PERIODS)],
        alert_threshold: [R.int('Ngưỡng cảnh báo'), R.min('Ngưỡng cảnh báo', 1), R.max('Ngưỡng cảnh báo', 100)],
        rollover: [R.boolean('Rollover')],
        is_active: [R.boolean('Kích hoạt')],
        start_date: [R.date('Ngày bắt đầu')]
    }
}), asyncHandler(controller.update));

router.delete('/:id', asyncHandler(controller.destroy));

module.exports = router;
