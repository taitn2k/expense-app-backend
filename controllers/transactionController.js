const transactionService = require('../services/transactionService');

/** GET /api/transactions - lọc, tìm kiếm, phân trang phía server */
async function index(req, res) {
    res.json(await transactionService.list(req.user.user_id, req.query));
}

/** GET /api/transactions/:id */
async function show(req, res) {
    res.json(await transactionService.getById(req.user.user_id, req.params.id));
}

/** POST /api/transactions */
async function store(req, res) {
    const { category_id, amount, type, note, transaction_date, wallet_id, currency, client_ref } = req.body;
    const result = await transactionService.create(req.user.user_id, {
        category_id, amount, type, note, transaction_date, wallet_id, currency, client_ref
    });
    if (result.pending_approval) {
        return res.status(202).json({
            pending_approval: true,
            approval: result.approval_request,
            message: 'Khoản chi đang chờ chủ ví phê duyệt'
        });
    }
    res.status(201).json({
        transaction: result.transaction,
        balance: result.balance,
        warnings: result.warnings || [],
        duplicated: result.duplicated === true,
        message: result.duplicated ? 'Giao dịch đã tồn tại (đồng bộ lại)' : 'Đã lưu giao dịch'
    });
}

/** PUT /api/transactions/:id */
async function update(req, res) {
    const result = await transactionService.update(req.user.user_id, req.params.id, req.body);
    res.json(result);
}

/** DELETE /api/transactions/:id */
async function destroy(req, res) {
    res.json(await transactionService.remove(req.user.user_id, req.params.id));
}

module.exports = { index, show, store, update, destroy };
