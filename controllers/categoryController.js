const pool = require('../db');
const { badRequest, notFound } = require('../utils/errors');
const { parseId } = require('../utils/ids');

/** GET /api/categories */
async function index(req, res) {
    const { rows } = await pool.query('SELECT * FROM Categories ORDER BY type, name');
    res.json(rows);
}

/** POST /api/categories */
async function store(req, res) {
    const { name, type } = req.body;
    const { rows } = await pool.query(
        'INSERT INTO Categories (name, type) VALUES ($1, $2) RETURNING *',
        [String(name).trim(), String(type).toUpperCase()]
    );
    res.status(201).json(rows[0]);
}

/** PUT /api/categories/:id */
async function update(req, res) {
    const categoryId = parseId(req.params.id);
    if (!categoryId) throw badRequest('ID danh mục không hợp lệ');

    const { rows, rowCount } = await pool.query(
        'UPDATE Categories SET name = $1, type = $2 WHERE category_id = $3 RETURNING *',
        [String(req.body.name).trim(), String(req.body.type).toUpperCase(), categoryId]
    );
    if (rowCount === 0) throw notFound('Không tìm thấy danh mục');
    res.json({ message: 'Đã cập nhật danh mục', category: rows[0] });
}

/** DELETE /api/categories/:id */
async function destroy(req, res) {
    const categoryId = parseId(req.params.id);
    if (!categoryId) throw badRequest('ID danh mục không hợp lệ');

    try {
        const { rowCount } = await pool.query('DELETE FROM Categories WHERE category_id = $1', [categoryId]);
        if (rowCount === 0) throw notFound('Không tìm thấy danh mục');
        res.json({ message: 'Đã xóa danh mục' });
    } catch (err) {
        // 23503: foreign_key_violation - danh mục còn giao dịch
        if (err.code === '23503') throw badRequest('Không thể xóa danh mục đang có giao dịch');
        throw err;
    }
}

module.exports = { index, store, update, destroy };
