const config = require('../config');

/**
 * Cache ngắn hạn cho các endpoint báo cáo.
 *
 * Báo cáo (dashboard, theo tháng, dòng tiền, dự báo...) đều tính lại từ SQL mỗi lần gọi nên là
 * nhóm tốn tài nguyên nhất của API: chỉ cần ~10 request nặng song song là hết sạch 10 kết nối của
 * pool và mọi người dùng phải xếp hàng. Cache theo (tài khoản, đường dẫn, tham số) trong vài chục
 * giây cắt hẳn kiểu lặp đó mà dữ liệu cũ không lâu: mọi request GHI của chính người dùng đó
 * (POST/PUT/PATCH/DELETE) xoá ngay cache của họ - xem middlewares/auth.js.
 *
 * Giới hạn đã biết: cron sinh giao dịch định kỳ ghi thẳng vào DB, không đi qua HTTP nên không xoá
 * được cache; vì vậy TTL chính là mức trễ tối đa (mặc định 60 giây, đặt REPORT_CACHE_TTL_MS=0 để tắt).
 */
const store = new Map();
const MAX_ENTRIES = 1000;

function cacheKey(req) {
    const query = Object.keys(req.query || {})
        .sort()
        .map((key) => `${key}=${req.query[key]}`)
        .join('&');
    const who = req.user && req.user.user_id ? req.user.user_id : 'anon';
    return `${who}|${req.baseUrl}${req.path}|${query}`;
}

/** Xoá cache của một người dùng (gọi sau mỗi thao tác ghi của họ). */
function invalidateUser(userId) {
    const prefix = `${userId}|`;
    for (const key of Array.from(store.keys())) {
        if (key.startsWith(prefix)) store.delete(key);
    }
}

/** Xoá toàn bộ cache (dùng cho test). */
function clearAll() {
    store.clear();
}

/** Dọn mục hết hạn; nếu vẫn đầy thì xoá sạch để Map không phình vô hạn. */
function prune() {
    const now = Date.now();
    for (const [key, entry] of Array.from(store.entries())) {
        if (entry.expires <= now) store.delete(key);
    }
    if (store.size >= MAX_ENTRIES) store.clear();
}

/**
 * Bọc một route GET: trả bản đã lưu nếu còn hạn, nếu không thì chạy tiếp và lưu lại bản trả về.
 * Header X-Cache cho biết HIT/MISS để kiểm chứng khi vận hành.
 */
function cached(ttlMs = config.rateLimit.reportCacheTtlMs) {
    return (req, res, next) => {
        if (ttlMs <= 0 || req.method !== 'GET') return next();

        const key = cacheKey(req);
        const hit = store.get(key);
        if (hit && hit.expires > Date.now()) {
            res.set('X-Cache', 'HIT');
            return res.status(hit.status).json(hit.body);
        }

        const sendJson = res.json.bind(res);
        res.json = (body) => {
            if (res.statusCode >= 200 && res.statusCode < 300) {
                if (store.size >= MAX_ENTRIES) prune();
                store.set(key, { expires: Date.now() + ttlMs, status: res.statusCode, body });
            }
            res.set('X-Cache', 'MISS');
            return sendJson(body);
        };
        return next();
    };
}

module.exports = { cached, invalidateUser, clearAll, cacheKey };
