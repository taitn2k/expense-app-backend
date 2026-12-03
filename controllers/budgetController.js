const budgetService = require('../services/budgetService');

/** GET /api/budgets - kèm tiến độ, cảnh báo >= ngưỡng và rollover */
async function index(req, res) {
    res.json(await budgetService.list(req.user.user_id, req.query));
}

/** POST /api/budgets */
async function store(req, res) {
    res.status(201).json(await budgetService.create(req.user.user_id, req.body));
}

/** PUT /api/budgets/:id */
async function update(req, res) {
    res.json(await budgetService.update(req.user.user_id, req.params.id, req.body));
}

/** DELETE /api/budgets/:id */
async function destroy(req, res) {
    res.json(await budgetService.remove(req.user.user_id, req.params.id));
}

/** GET /api/budgets/alerts - chỉ các ngân sách đang cảnh báo */
async function alerts(req, res) {
    res.json(await budgetService.alerts(req.user.user_id, req.query));
}

/** GET /api/budgets/envelopes - ngân sách chuyển tiếp, cộng dồn phần chưa dùng của các kỳ trước */
async function envelopes(req, res) {
    res.json(await budgetService.envelopes(req.user.user_id, req.query));
}

module.exports = { index, store, update, destroy, alerts, envelopes };
