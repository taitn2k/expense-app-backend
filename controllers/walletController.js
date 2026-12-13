const walletService = require('../services/walletService');
const walletActivityService = require('../services/walletActivityService');

/** GET /api/wallets */
async function index(req, res) {
    res.json(await walletService.listWallets(req.user.user_id, req.query));
}

/** POST /api/wallets */
async function store(req, res) {
    const result = await walletService.createWallet(req.user.user_id, req.body);
    res.status(201).json({ message: 'Đã tạo ví', ...result });
}

/** GET /api/wallets/:id */
async function show(req, res) {
    res.json(await walletService.getWallet(req.user.user_id, req.params.id));
}

/** PUT /api/wallets/:id */
async function update(req, res) {
    res.json(await walletService.updateWallet(req.user.user_id, req.params.id, req.body));
}

/** DELETE /api/wallets/:id - lưu trữ ví (giữ lịch sử giao dịch) */
async function destroy(req, res) {
    res.json(await walletService.archiveWallet(req.user.user_id, req.params.id));
}

/** DELETE /api/wallets/:id/history - xoá ví và lịch sử gắn với ví. */
async function destroyWithHistory(req, res) {
    res.json(await walletService.deleteWalletAndHistory(req.user.user_id, req.params.id));
}

/** POST /api/wallets/transfer - chuyển khoản nội bộ, ghi sổ kép */
async function transfer(req, res) {
    const result = await walletService.transfer(req.user.user_id, req.body);
    res.status(201).json(result);
}

/** GET /api/wallets/transfers */
async function transfers(req, res) {
    res.json(await walletService.listTransfers(req.user.user_id, req.query));
}

/** GET /api/wallets/:id/ledger - sổ cái bút toán kép của ví */
async function ledger(req, res) {
    res.json(await walletService.listLedger(req.user.user_id, req.params.id, req.query));
}

/** GET /api/wallets/:id/members */
async function members(req, res) {
    res.json(await walletService.listMembers(req.user.user_id, req.params.id));
}

/** POST /api/wallets/:id/members - chia sẻ ví cho thành viên gia đình theo email */
async function addMember(req, res) {
    res.json(await walletService.addMember(req.user.user_id, req.params.id, { email: req.body.email }));
}

/** DELETE /api/wallets/:id/members/:memberId */
async function removeMember(req, res) {
    res.json(await walletService.removeMember(req.user.user_id, req.params.id, req.params.memberId));
}

/** POST /api/wallets/:id/reconcile - đối chiếu số dư thực tế và sinh bút toán điều chỉnh */
async function reconcile(req, res) {
    res.json(await walletService.reconcile(req.user.user_id, req.params.id, req.body));
}

async function activity(req, res) {
    res.json(await walletActivityService.list(req.user.user_id, req.params.id));
}

async function setApprovalThreshold(req, res) {
    res.json(await walletActivityService.setApprovalThreshold(req.user.user_id, req.params.id, req.body.amount));
}

async function approvals(req, res) {
    res.json(await walletActivityService.listPendingApprovals(req.user.user_id, req.params.id));
}

async function rejectedApprovals(req, res) {
    res.json(await walletActivityService.listRejectedApprovals(req.user.user_id, req.params.id));
}

async function reviewApproval(req, res) {
    res.json(await walletActivityService.review(req.user.user_id, req.params.approvalId, req.body.decision));
}

module.exports = { index, store, show, update, destroy, destroyWithHistory, transfer, transfers, ledger, members, addMember, removeMember, reconcile, activity, setApprovalThreshold, approvals, rejectedApprovals, reviewApproval };
