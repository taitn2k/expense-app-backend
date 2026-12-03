const cron = require('node-cron');
const config = require('../config');
const recurringService = require('../services/recurringService');

/**
 * Cron sinh giao dịch định kỳ.
 * Mặc định chạy 00:05 mỗi ngày theo giờ Việt Nam; chạy lại không sinh trùng nhờ recurring_runs.
 */
function startRecurringJob() {
    if (!config.cron.enabled) {
        console.log('Cron giao dịch định kỳ đang tắt (RECURRING_CRON_ENABLED=false)');
        return null;
    }

    const task = cron.schedule(config.cron.expression, async () => {
        try {
            const result = await recurringService.runDue();
            if (result.generated > 0) {
                console.log(`Cron định kỳ: đã sinh ${result.generated} giao dịch cho ${result.processed} mục tới hạn`);
            }
        } catch (err) {
            console.error('Cron giao dịch định kỳ lỗi:', err.message);
        }
    }, { timezone: 'Asia/Ho_Chi_Minh' });

    console.log(`Cron giao dịch định kỳ đã bật: "${config.cron.expression}" (Asia/Ho_Chi_Minh)`);
    return task;
}

/** Chạy bù một lần lúc khởi động để không bỏ lỡ kỳ hạn khi server tắt vài ngày. */
async function catchUp() {
    try {
        const result = await recurringService.runDue();
        if (result.generated > 0) {
            console.log(`Chạy bù định kỳ lúc khởi động: sinh ${result.generated} giao dịch`);
        }
        return result;
    } catch (err) {
        console.error('Chạy bù giao dịch định kỳ thất bại:', err.message);
        return null;
    }
}

module.exports = { startRecurringJob, catchUp };
