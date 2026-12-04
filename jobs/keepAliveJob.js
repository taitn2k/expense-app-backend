const cron = require('node-cron');
const config = require('../config');

/**
 * Job "keep-alive": gói Free của Render tắt service sau ~15 phút không có request, nên job này
 * tự gọi /health của chính service mỗi 10 phút trong khung giờ cấu hình để service không kịp ngủ.
 * (Lần gọi đầu tiên sau khi service đã ngủ vẫn chậm, vì lúc đó tiến trình đã bị tắt nên không còn
 * timer nào chạy; app Android đã có bước thử lại nên vẫn hiển thị được.)
 *
 * Đây là module độc lập, không ảnh hưởng phần còn lại của server:
 *   - Tắt hẳn bằng biến môi trường: KEEP_ALIVE_ENABLED=false (không tạo timer nào cả).
 *   - Tắt ngay lúc đang chạy, không cần deploy lại: gọi stopKeepAlive().
 *   - Xem trạng thái: keepAliveStatus().
 */

const PING_TIMEOUT_MS = 10000;
const TIMEZONE = 'Asia/Ho_Chi_Minh';

let task = null;
let lastPing = null;

/** Gọi /health một lần. Không ném lỗi để job không chết vì mạng chập chờn. */
async function ping() {
    if (!config.keepAlive.url) return null;
    try {
        const response = await fetch(config.keepAlive.url, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
        lastPing = { at: new Date().toISOString(), status: response.status, ok: response.ok };
        if (!response.ok) {
            console.warn(`Keep-alive: ${config.keepAlive.url} trả HTTP ${response.status}`);
        }
    } catch (err) {
        lastPing = { at: new Date().toISOString(), status: 0, ok: false, error: err.message };
        console.warn(`Keep-alive: không gọi được ${config.keepAlive.url} - ${err.message}`);
    }
    return lastPing;
}

/** Tạo cron ping. Trả về task cron, hoặc null khi bị tắt / chưa biết URL. */
function startKeepAlive() {
    if (!config.keepAlive.enabled) {
        console.log('Keep-alive đang tắt (KEEP_ALIVE_ENABLED=false)');
        return null;
    }
    if (!config.keepAlive.url) {
        console.log('Keep-alive không chạy: chưa có KEEP_ALIVE_URL (trên Render biến RENDER_EXTERNAL_URL được tự cấp)');
        return null;
    }
    if (task) return task;

    task = cron.schedule(config.keepAlive.expression, ping, { timezone: TIMEZONE });
    console.log(`Keep-alive đã bật: gọi ${config.keepAlive.url} theo lịch "${config.keepAlive.expression}" (${TIMEZONE})`);
    return task;
}

/** Tắt job ngay lập tức, dùng được khi service đang chạy. Trả về true nếu có job để tắt. */
function stopKeepAlive() {
    if (!task) return false;
    task.stop();
    task = null;
    console.log('Keep-alive đã tắt');
    return true;
}

/** Trạng thái hiện tại, dùng cho log hoặc endpoint kiểm tra. */
function keepAliveStatus() {
    return {
        enabled: config.keepAlive.enabled,
        running: task !== null,
        url: config.keepAlive.url,
        expression: config.keepAlive.expression,
        timezone: TIMEZONE,
        lastPing
    };
}

module.exports = { startKeepAlive, stopKeepAlive, keepAliveStatus, ping };
