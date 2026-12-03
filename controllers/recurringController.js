const recurringService = require('../services/recurringService');

/** GET /api/recurring */
async function index(req, res) {
    res.json(await recurringService.list(req.user.user_id, req.query));
}

/** POST /api/recurring */
async function store(req, res) {
    res.status(201).json(await recurringService.create(req.user.user_id, req.body));
}

/** PUT /api/recurring/:id */
async function update(req, res) {
    res.json(await recurringService.update(req.user.user_id, req.params.id, req.body));
}

/** DELETE /api/recurring/:id */
async function destroy(req, res) {
    res.json(await recurringService.remove(req.user.user_id, req.params.id));
}

/** POST /api/recurring/run - sinh ngay các giao dịch tới hạn (cron cũng gọi hàm này mỗi ngày) */
async function runNow(req, res) {
    res.json(await recurringService.runDue({ asOf: req.body && req.body.as_of }));
}

/** GET /api/recurring/:id/runs */
async function runs(req, res) {
    res.json(await recurringService.listRuns(req.user.user_id, req.params.id, req.query));
}

module.exports = { index, store, update, destroy, runNow, runs };
