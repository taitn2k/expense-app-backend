const debtService = require('../services/debtService');
const billSplitService = require('../services/billSplitService');

/** GET /api/debts */
async function index(req, res) {
    res.json(await debtService.list(req.user.user_id, req.query));
}

/** POST /api/debts */
async function store(req, res) {
    res.status(201).json(await debtService.create(req.user.user_id, req.body));
}

/** POST /api/debts/split-bill: ghi chi phí cá nhân và khoản cho vay cho bạn bè cùng lúc. */
async function splitBill(req, res) {
    res.status(201).json(await billSplitService.create(req.user.user_id, req.body));
}

/** GET /api/debts/:id */
async function show(req, res) {
    res.json(await debtService.getById(req.user.user_id, req.params.id));
}

/** PUT /api/debts/:id */
async function update(req, res) {
    res.json(await debtService.update(req.user.user_id, req.params.id, req.body));
}

/** DELETE /api/debts/:id */
async function destroy(req, res) {
    res.json(await debtService.remove(req.user.user_id, req.params.id));
}

/** GET /api/debts/:id/schedule - lịch trả nợ theo kỳ */
async function schedule(req, res) {
    res.json(await debtService.schedule(req.user.user_id, req.params.id));
}

/** POST /api/debts/:id/payments - ghi nhận trả nợ (tách lãi/gốc) */
async function pay(req, res) {
    res.status(201).json(await debtService.addPayment(req.user.user_id, req.params.id, req.body));
}

/** GET /api/debts/payoff-plan - mô phỏng trả nợ (avalanche / snowball) */
async function payoffPlan(req, res) {
    res.json(await debtService.payoffPlan(req.user.user_id, req.query));
}

module.exports = { index, store, splitBill, show, update, destroy, schedule, pay, payoffPlan };
