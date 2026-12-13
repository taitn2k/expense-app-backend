const createApp = require('./app');
const config = require('./config');
const { startRecurringJob, catchUp } = require('./jobs/recurringJob');
const { startKeepAlive } = require('./jobs/keepAliveJob');

const app = createApp();

const server = app.listen(config.port, () => {
    const docs = config.swagger.enabled ? ` | Swagger: http://localhost:${config.port}/api-docs` : '';
    console.log(`Server chạy tại http://localhost:${config.port}${docs}`);
});

// Chống giữ kết nối vô hạn (slowloris): mặc định của Node là requestTimeout 5 phút và
// headersTimeout 60 giây, nên một client chỉ mở kết nối mà không gửi gì vẫn chiếm slot rất lâu.
// Đặt lại đủ chặt nhưng vẫn rộng cho việc phục hồi file sao lưu JSON lớn trên mạng chậm.
server.headersTimeout = config.server.headersTimeoutMs;
server.keepAliveTimeout = config.server.keepAliveTimeoutMs;
server.requestTimeout = config.server.requestTimeoutMs;
server.maxConnections = config.server.maxConnections;

// Cron sinh giao dịch định kỳ + chạy bù các kỳ hạn bị lỡ khi server tắt
startRecurringJob();
catchUp();

// Tự ping giữ service không ngủ trên gói Free của Render (tắt bằng KEEP_ALIVE_ENABLED=false)
startKeepAlive();

module.exports = server;
