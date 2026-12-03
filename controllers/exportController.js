const exportService = require('../services/exportService');

function send(req, res, { filename, contentType, content, row_count }) {
    const body = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', body.length);
    if (row_count !== undefined) res.setHeader('X-Row-Count', String(row_count));
    res.send(body);
}

/** GET /api/exports/transactions.csv - xuất giao dịch (đã lọc) ra CSV */
async function transactionsCsv(req, res) {
    send(req, res, await exportService.transactionsCsv(req.user.user_id, req.query));
}

/** GET /api/exports/categories.csv - xuất báo cáo danh mục ra CSV */
async function categoriesCsv(req, res) {
    send(req, res, await exportService.categoryCsv(req.user.user_id, req.query));
}

/** GET /api/exports/monthly.pdf - xuất báo cáo tháng ra PDF */
async function monthlyPdf(req, res) {
    send(req, res, await exportService.monthlyPdf(req.user.user_id, req.query));
}

module.exports = { transactionsCsv, categoriesCsv, monthlyPdf };
