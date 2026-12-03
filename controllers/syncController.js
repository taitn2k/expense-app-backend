const syncService = require('../services/syncService');

/** GET /api/sync/pull?since=2026-01-01 - lấy thay đổi từ server kể từ mốc thời gian */
async function pull(req, res) {
    res.json(await syncService.pull(req.user.user_id, req.query));
}

/** POST /api/sync/push - đẩy các thao tác offline lên server (idempotent theo client_ref) */
async function push(req, res) {
    res.json(await syncService.push(req.user.user_id, req.body));
}

module.exports = { pull, push };
