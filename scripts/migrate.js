// Chạy schema + dữ liệu mẫu: npm run migrate
// database.sql và seed.sql đều idempotent nên chạy lại không mất dữ liệu.
const fs = require('fs');
const path = require('path');
const pool = require('../db');

const FILES = ['database.sql', 'seed.sql'];

async function main() {
    const client = await pool.connect();
    try {
        for (const file of FILES) {
            const fullPath = path.join(__dirname, '..', file);
            const sql = fs.readFileSync(fullPath, 'utf8');
            await client.query(sql);
            console.log(`Đã chạy ${file}`);
        }
        const { rows } = await client.query(
            `SELECT table_name FROM information_schema.tables
             WHERE table_schema = 'public' ORDER BY table_name`
        );
        console.log(`Bảng hiện có (${rows.length}): ${rows.map((row) => row.table_name).join(', ')}`);
    } finally {
        client.release();
        await pool.end();
    }
}

main().catch((err) => {
    console.error('Chạy migration thất bại:', err.message);
    process.exit(1);
});
