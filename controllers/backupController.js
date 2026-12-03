const backupService = require('../services/backupService');

/** GET /api/backup/export - tải toàn bộ dữ liệu dưới dạng JSON */
async function exportAll(req, res) {
    const payload = await backupService.exportAll(req.user.user_id);
    const body = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="sao-luu-${payload.exported_at.slice(0, 10)}.json"`);
    res.send(body);
}

/** POST /api/backup/restore - phục hồi từ file sao lưu (bỏ qua bản ghi đã có) */
async function restore(req, res) {
    res.json(await backupService.restore(req.user.user_id, req.body.payload || req.body, { mode: req.body.mode || 'merge' }));
}

module.exports = { exportAll, restore };
