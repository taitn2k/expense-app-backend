const router = require('express').Router();
const controller = require('../controllers/debtController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

/** @openapi /api/debts: nợ - cho vay có lãi suất và kỳ trả */
router.get('/', asyncHandler(controller.index));

/** @openapi /api/debts/payoff-plan: mô phỏng trả nợ theo chiến lược avalanche/snowball */
router.get('/payoff-plan', validate({
    query: {
        extra: [R.number('Số tiền trả thêm mỗi tháng'), R.notNegative('Số tiền trả thêm mỗi tháng')],
        strategy: [R.oneOf('Chiến lược trả nợ', ['AVALANCHE', 'SNOWBALL'])]
    }
}), asyncHandler(controller.payoffPlan));

router.post('/split-bill', validate({
    body: {
        bill_name: [R.required('Tên hóa đơn'), R.maxLength('Tên hóa đơn', 120)],
        total_amount: [R.required('Tổng hóa đơn'), R.number('Tổng hóa đơn'), R.positive('Tổng hóa đơn')],
        mode: [R.required('Cách chia'), R.oneOf('Cách chia', ['EQUAL', 'ITEMS'])],
        payer: [R.maxLength('Người thanh toán', 120)],
        participants: [R.required('Danh sách bạn bè')],
        category_id: [R.required('Danh mục chi tiêu'), R.int('Danh mục chi tiêu'), R.min('Danh mục chi tiêu', 1)],
        wallet_id: [R.int('Ví'), R.min('Ví', 1)],
        transaction_date: [R.date('Ngày hóa đơn')],
        client_ref: [R.required('client_ref'), R.maxLength('client_ref', 64)]
    }
}), asyncHandler(controller.splitBill));

router.post('/', validate({
    body: {
        counterparty: [R.required('Người vay/cho vay'), R.maxLength('Người vay/cho vay', 120)],
        direction: [R.required('Chiều khoản nợ'), R.oneOf('Chiều khoản nợ', ['LENT', 'BORROWED'])],
        principal: [R.required('Số tiền gốc'), R.number('Số tiền gốc'), R.positive('Số tiền gốc')],
        interest_rate: [R.number('Lãi suất'), R.notNegative('Lãi suất'), R.max('Lãi suất', 200)],
        interest_type: [R.oneOf('Cách tính lãi', ['SIMPLE', 'COMPOUND'])],
        term_months: [R.int('Kỳ hạn'), R.min('Kỳ hạn', 0), R.max('Kỳ hạn', 600)],
        start_date: [R.date('Ngày bắt đầu')],
        due_date: [R.date('Ngày đến hạn')],
        currency: [R.currency('Tiền tệ')]
    }
}), asyncHandler(controller.store));

router.get('/:id', asyncHandler(controller.show));

/** @openapi /api/debts/:id/schedule: lịch trả nợ theo kỳ */
router.get('/:id/schedule', asyncHandler(controller.schedule));

router.put('/:id', validate({
    body: {
        counterparty: [R.maxLength('Người vay/cho vay', 120)],
        status: [R.oneOf('Trạng thái', ['OPEN', 'CLOSED'])],
        principal: [R.number('Số tiền gốc'), R.positive('Số tiền gốc')],
        interest_rate: [R.number('Lãi suất'), R.notNegative('Lãi suất')],
        interest_type: [R.oneOf('Cách tính lãi', ['SIMPLE', 'COMPOUND'])],
        term_months: [R.int('Kỳ hạn'), R.min('Kỳ hạn', 0), R.max('Kỳ hạn', 600)],
        due_date: [R.date('Ngày đến hạn')]
    }
}), asyncHandler(controller.update));

router.delete('/:id', asyncHandler(controller.destroy));

/** @openapi /api/debts/:id/payments: ghi nhận trả nợ (tách lãi trước, gốc sau) */
router.post('/:id/payments', validate({
    body: {
        amount: [R.required('Số tiền trả'), R.number('Số tiền trả'), R.positive('Số tiền trả')],
        wallet_id: [R.int('Ví')],
        paid_at: [R.date('Ngày trả')]
    }
}), asyncHandler(controller.pay));

module.exports = router;
