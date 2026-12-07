const router = require('express').Router();
const controller = require('../controllers/transactionController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

router.use(authMiddleware);

/**
 * @openapi /api/transactions:
 *   Lọc theo from/to/type/category_id/wallet_id/min_amount/max_amount/q,
 *   phân trang page/limit, sắp xếp sort/order
 */
router.get('/', validate({
    query: {
        page: [R.int('page'), R.min('page', 1)],
        limit: [R.int('limit'), R.min('limit', 1), R.max('limit', 200)],
        type: [R.oneOf('type', ['INCOME', 'EXPENSE'])],
        from: [R.date('from')],
        to: [R.date('to')],
        category_id: [R.int('category_id'), R.min('category_id', 1)],
        wallet_id: [R.int('wallet_id'), R.min('wallet_id', 1)],
        min_amount: [R.number('min_amount'), R.notNegative('min_amount')],
        max_amount: [R.number('max_amount'), R.notNegative('max_amount')],
        sort: [R.oneOf('sort', ['date', 'amount', 'created', 'category'])],
        order: [R.oneOf('order', ['asc', 'desc'])]
    }
}), asyncHandler(controller.index));

router.get('/:id', asyncHandler(controller.show));

router.post('/', validate({
    body: {
        category_id: [R.required('Danh mục'), R.int('Danh mục')],
        amount: [R.required('Số tiền'), R.number('Số tiền'), R.positive('Số tiền')],
        type: [R.required('Loại giao dịch'), R.oneOf('Loại giao dịch', ['INCOME', 'EXPENSE'])],
        transaction_date: [R.date('Ngày giao dịch')],
        wallet_id: [R.int('Ví')],
        currency: [R.currency('Tiền tệ')],
        client_ref: [R.maxLength('client_ref', 64)]
    }
}), asyncHandler(controller.store));

router.put('/:id', validate({
    body: {
        amount: [R.number('Số tiền'), R.positive('Số tiền')],
        type: [R.oneOf('Loại giao dịch', ['INCOME', 'EXPENSE'])],
        transaction_date: [R.date('Ngày giao dịch')],
        currency: [R.currency('Tiền tệ')]
    }
}), asyncHandler(controller.update));

router.delete('/:id', asyncHandler(controller.destroy));

module.exports = router;
