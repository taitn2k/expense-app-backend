const router = require('express').Router();
const controller = require('../controllers/walletController');
const asyncHandler = require('../utils/asyncHandler');
const { validate, RULES: R } = require('../middlewares/validate');
const { authMiddleware } = require('../middlewares/auth');

const WALLET_TYPES = ['CASH', 'BANK', 'EWALLET', 'CREDIT', 'SAVINGS', 'OTHER'];

router.use(authMiddleware);

router.post('/approvals/:approvalId/review', validate({
    params: { approvalId: [R.int('Mã yêu cầu'), R.min('Mã yêu cầu', 1)] },
    body: { decision: [R.required('Quyết định'), R.oneOf('Quyết định', ['APPROVE', 'REJECT'])] }
}), asyncHandler(controller.reviewApproval));

router.get('/', validate({
    query: { include_archived: [R.boolean('Bao gồm ví đã lưu trữ')] }
}), asyncHandler(controller.index));
router.post('/', validate({
    body: {
        name: [R.required('Tên ví'), R.maxLength('Tên ví', 80)],
        type: [R.oneOf('Loại ví', WALLET_TYPES)],
        currency: [R.currency('Tiền tệ')],
        opening_balance: [R.number('Số dư ban đầu')]
    }
}), asyncHandler(controller.store));

/** @openapi /api/wallets/transfer: chuyển khoản nội bộ, ghi sổ kép (double-entry) */
router.post('/transfer', validate({
    body: {
        from_wallet_id: [R.required('Ví nguồn'), R.int('Ví nguồn')],
        to_wallet_id: [R.required('Ví đích'), R.int('Ví đích')],
        amount: [R.required('Số tiền'), R.number('Số tiền'), R.positive('Số tiền')],
        fee: [R.number('Phí'), R.notNegative('Phí')],
        transfer_date: [R.date('Ngày chuyển')],
        client_ref: [R.maxLength('client_ref', 64)]
    }
}), asyncHandler(controller.transfer));

router.get('/transfers', validate({
    query: {
        wallet_id: [R.int('Ví'), R.min('Ví', 1)],
        from: [R.date('Từ ngày')],
        to: [R.date('Đến ngày')]
    }
}), asyncHandler(controller.transfers));

/** @openapi /api/wallets/:id/reconcile: đối chiếu số dư thực tế, sinh giao dịch điều chỉnh */
router.post('/:id/reconcile', validate({
    body: {
        actual_balance: [R.required('Số dư thực tế'), R.number('Số dư thực tế')],
        transaction_date: [R.date('Ngày điều chỉnh')],
        note: [R.maxLength('Ghi chú', 255)],
        dry_run: [R.boolean('Xem trước')]
    }
}), asyncHandler(controller.reconcile));

router.get('/:id', asyncHandler(controller.show));
router.put('/:id', validate({
    body: {
        name: [R.maxLength('Tên ví', 80)],
        type: [R.oneOf('Loại ví', WALLET_TYPES)],
        currency: [R.currency('Tiền tệ')],
        is_archived: [R.boolean('Lưu trữ')]
    }
}), asyncHandler(controller.update));
router.delete('/:id/history', asyncHandler(controller.destroyWithHistory));
router.delete('/:id', asyncHandler(controller.destroy));
router.get('/:id/ledger', validate({
    query: { from: [R.date('Từ ngày')], to: [R.date('Đến ngày')] }
}), asyncHandler(controller.ledger));
router.get('/:id/activity', asyncHandler(controller.activity));
router.get('/:id/approvals', asyncHandler(controller.approvals));
/** @openapi /api/wallets/:id/approvals/rejected: khoản chi đã bị chủ ví từ chối */
router.get('/:id/approvals/rejected', asyncHandler(controller.rejectedApprovals));
router.put('/:id/approval-threshold', validate({
    body: { amount: [R.required('Ngưỡng duyệt'), R.number('Ngưỡng duyệt'), R.notNegative('Ngưỡng duyệt')] }
}), asyncHandler(controller.setApprovalThreshold));

/** @openapi /api/wallets/:id/members: ví chia sẻ gia đình */
router.get('/:id/members', asyncHandler(controller.members));
router.post('/:id/members', validate({
    body: { email: [R.required('Email'), R.email('Email')] }
}), asyncHandler(controller.addMember));
router.delete('/:id/members/:memberId', asyncHandler(controller.removeMember));

module.exports = router;
