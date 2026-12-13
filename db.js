const { Pool } = require('pg');
const config = require('./config');
require('dotenv').config();

/**
 * Pool kết nối PostgreSQL.
 *
 * max: mặc định của pg là 10 nhưng không khai ở đâu nên rất dễ quên - giữ tường minh để biết trần
 * thật (chỉ ~10 truy vấn nặng song song là hết chỗ, phần còn lại xếp hàng).
 * statement_timeout: mặc định Postgres không giới hạn, nên một câu SQL treo sẽ giữ kết nối mãi mãi;
 * đây là cách rẻ nhất để một request làm nghẽn cả API.
 * connectionTimeoutMillis: chờ kết nối rảnh quá lâu thì trả lỗi thay vì treo request.
 */
const pool = new Pool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'defaultdb',
    max: config.db.poolMax,
    idleTimeoutMillis: config.db.idleTimeoutMs,
    connectionTimeoutMillis: config.db.connectionTimeoutMs,
    statement_timeout: config.db.statementTimeoutMs,
    // Aiven/Neon dùng CA riêng; đặt DB_SSL_REJECT_UNAUTHORIZED=true khi đã cấu hình CA tin cậy.
    ssl: { rejectUnauthorized: config.db.sslRejectUnauthorized }
});

module.exports = pool;