const createApp = require('./app');
const config = require('./config');
const { startRecurringJob, catchUp } = require('./jobs/recurringJob');

const app = createApp();

const server = app.listen(config.port, () => {
    console.log(`Server chạy tại http://localhost:${config.port} | Swagger: http://localhost:${config.port}/api-docs`);
});

// Cron sinh giao dịch định kỳ + chạy bù các kỳ hạn bị lỡ khi server tắt
startRecurringJob();
catchUp();

module.exports = server;
