const reportService = require('../services/reportService');

/** GET /api/reports/categories */
async function categories(req, res) {
    res.json(await reportService.byCategory(req.user.user_id, req.query));
}

/** GET /api/reports/monthly */
async function monthly(req, res) {
    res.json(await reportService.monthly(req.user.user_id, req.query));
}

/** GET /api/reports/compare */
async function compare(req, res) {
    res.json(await reportService.compare(req.user.user_id, req.query));
}

/** GET /api/reports/top-expenses */
async function topExpenses(req, res) {
    res.json(await reportService.topExpenses(req.user.user_id, req.query));
}

/** GET /api/reports/forecast */
async function forecast(req, res) {
    res.json(await reportService.forecast(req.user.user_id, req.query));
}

/** GET /api/reports/cashflow */
async function cashflow(req, res) {
    res.json(await reportService.cashflow(req.user.user_id, req.query));
}

/** GET /api/reports/dashboard */
async function dashboard(req, res) {
    res.json(await reportService.dashboard(req.user.user_id, req.query));
}

/** GET /api/stats/overview - giữ nguyên dạng dữ liệu cho app Android hiện tại */
async function overview(req, res) {
    res.json(await reportService.overview(req.user.user_id));
}

module.exports = { categories, monthly, compare, topExpenses, forecast, cashflow, dashboard, overview };
