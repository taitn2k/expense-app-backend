const createApp = require('./app');
const config = require('./config');
const { startRecurringJob, catchUp } = require('./jobs/recurringJob');
const { startKeepAlive } = require('./jobs/keepAliveJob');

const app = createApp();

const server = app.listen(config.port, () => {
    console.log(`Server chạy tại http://localhost:${config.port} | Swagger: http://localhost:${config.port}/api-docs`);
});

// Cron sinh giao dịch định kỳ + chạy bù các kỳ hạn bị lỡ khi server tắt
startRecurringJob();
catchUp();

// Tự ping giữ service không ngủ trên gói Free của Render (tắt bằng KEEP_ALIVE_ENABLED=false)
startKeepAlive();

module.exports = server;
