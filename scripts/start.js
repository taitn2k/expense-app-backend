// Chạy migration idempotent trước khi mở cổng, để deploy mới không phục vụ API thiếu schema.
const { spawnSync } = require('child_process');
const path = require('path');

const migration = spawnSync(process.execPath, [path.join(__dirname, 'migrate.js')], { stdio: 'inherit' });
if (migration.error) {
    console.error('Không khởi chạy được migration:', migration.error.message);
    process.exit(1);
}
if (migration.status !== 0) process.exit(migration.status || 1);

require('../server');
