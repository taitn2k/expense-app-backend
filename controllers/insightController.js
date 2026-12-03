const insightService = require('../services/insightService');

/** GET /api/insights - gợi ý tài chính theo luật cho một tháng */
async function index(req, res) {
    res.json(await insightService.insights(req.user.user_id, req.query));
}

module.exports = { index };
