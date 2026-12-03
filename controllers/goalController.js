const goalService = require('../services/goalService');

/** GET /api/goals */
async function index(req, res) {
    res.json(await goalService.list(req.user.user_id, req.query));
}

/** POST /api/goals */
async function store(req, res) {
    res.status(201).json(await goalService.create(req.user.user_id, req.body));
}

/** GET /api/goals/:id */
async function show(req, res) {
    res.json(await goalService.getById(req.user.user_id, req.params.id));
}

/** PUT /api/goals/:id */
async function update(req, res) {
    res.json(await goalService.update(req.user.user_id, req.params.id, req.body));
}

/** DELETE /api/goals/:id */
async function destroy(req, res) {
    res.json(await goalService.remove(req.user.user_id, req.params.id));
}

/** POST /api/goals/:id/contributions - nạp tiền vào mục tiêu (chuyển khoản ví nếu có ví nguồn) */
async function contribute(req, res) {
    res.status(201).json(await goalService.contribute(req.user.user_id, req.params.id, req.body));
}

module.exports = { index, store, show, update, destroy, contribute };
