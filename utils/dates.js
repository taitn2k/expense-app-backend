// Quy ước thời gian của ứng dụng: mọi ngày nghiệp vụ là chuỗi 'YYYY-MM-DD' theo giờ Việt Nam (UTC+7).
const VN_UTC_OFFSET_MS = 7 * 60 * 60 * 1000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PERIODS = ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'];
const FREQUENCIES = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'];

/** Ngày hôm nay theo giờ Việt Nam (UTC+7), dạng YYYY-MM-DD. */
function todayInVietnam() {
    return new Date(Date.now() + VN_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

/** true nếu là chuỗi ngày hợp lệ 'YYYY-MM-DD'. */
function isDateOnly(value) {
    if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
    return toDateOnlyOn(value) !== null;
}

function toDateOnlyOn(value) {
    const time = Date.parse(`${value}T00:00:00Z`);
    return Number.isNaN(time) ? null : value;
}

/**
 * Nhận Date hoặc chuỗi thời gian, trả về 'YYYY-MM-DD' (null nếu không hợp lệ).
 * Lưu ý: node-postgres trả cột DATE thành Date ở nửa đêm GIỜ ĐỊA PHƯƠNG, nên với Date
 * phải đọc theo thành phần địa phương (đọc theo UTC sẽ lệch một ngày ở múi giờ UTC+7).
 */
function parseDateOnly(value) {
    if (!value) return null;
    if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) return null;
        const year = value.getFullYear();
        const month = String(value.getMonth() + 1).padStart(2, '0');
        const day = String(value.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }
    const text = String(value).trim();
    if (DATE_RE.test(text)) return toDateOnlyOn(text);
    const time = Date.parse(text);
    if (Number.isNaN(time)) return null;
    return new Date(time + VN_UTC_OFFSET_MS).toISOString().slice(0, 10);
}

function addDays(dateStr, days) {
    const date = new Date(`${dateStr}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + Number(days));
    return date.toISOString().slice(0, 10);
}

function daysInMonth(dateStr) {
    const year = Number(dateStr.slice(0, 4));
    const month = Number(dateStr.slice(5, 7));
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function addMonths(dateStr, months) {
    const date = new Date(`${dateStr}T00:00:00Z`);
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + Number(months));
    const lastDay = daysInMonth(date.toISOString().slice(0, 10));
    date.setUTCDate(Math.min(day, lastDay));
    return date.toISOString().slice(0, 10);
}

function startOfMonth(dateStr) {
    return `${dateStr.slice(0, 8)}01`;
}

function endOfMonth(dateStr) {
    return `${dateStr.slice(0, 8)}${String(daysInMonth(dateStr)).padStart(2, '0')}`;
}

/** Thứ Hai là ngày đầu tuần. */
function startOfWeek(dateStr) {
    const date = new Date(`${dateStr}T00:00:00Z`);
    const offset = (date.getUTCDay() + 6) % 7;
    return addDays(dateStr, -offset);
}

function startOfQuarter(dateStr) {
    const month = Number(dateStr.slice(5, 7));
    const firstMonth = Math.floor((month - 1) / 3) * 3 + 1;
    return `${dateStr.slice(0, 4)}-${String(firstMonth).padStart(2, '0')}-01`;
}

function diffDays(from, to) {
    return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
}

/** Khoảng ngày của kỳ chứa dateStr: WEEKLY | MONTHLY | QUARTERLY | YEARLY. */
function periodRange(period, dateStr = todayInVietnam()) {
    const key = String(period || 'MONTHLY').toUpperCase();
    if (key === 'WEEKLY') {
        const start = startOfWeek(dateStr);
        return { period: key, start, end: addDays(start, 6) };
    }
    if (key === 'QUARTERLY') {
        const start = startOfQuarter(dateStr);
        return { period: key, start, end: addDays(addMonths(start, 3), -1) };
    }
    if (key === 'YEARLY') {
        return { period: key, start: `${dateStr.slice(0, 4)}-01-01`, end: `${dateStr.slice(0, 4)}-12-31` };
    }
    return { period: 'MONTHLY', start: startOfMonth(dateStr), end: endOfMonth(dateStr) };
}

/** Khoảng ngày của kỳ liền trước kỳ chứa dateStr (dùng cho so sánh kỳ trước và rollover). */
function previousPeriodRange(period, dateStr = todayInVietnam()) {
    const key = String(period || 'MONTHLY').toUpperCase();
    if (key === 'WEEKLY') {
        const start = addDays(startOfWeek(dateStr), -7);
        return { period: key, start, end: addDays(start, 6) };
    }
    if (key === 'QUARTERLY') {
        const start = addMonths(startOfQuarter(dateStr), -3);
        return { period: key, start, end: addDays(addMonths(start, 3), -1) };
    }
    if (key === 'YEARLY') {
        const year = Number(dateStr.slice(0, 4)) - 1;
        return { period: key, start: `${year}-01-01`, end: `${year}-12-31` };
    }
    const start = addMonths(startOfMonth(dateStr), -1);
    return { period: 'MONTHLY', start, end: endOfMonth(start) };
}

/** Ngày chạy kế tiếp của giao dịch định kỳ (thuần, không truy vấn DB). */
function nextRunDate(dateStr, frequency, intervalCount = 1) {
    const step = Math.max(1, Number(intervalCount) || 1);
    switch (String(frequency || '').toUpperCase()) {
        case 'DAILY': return addDays(dateStr, step);
        case 'WEEKLY': return addDays(dateStr, 7 * step);
        case 'MONTHLY': return addMonths(dateStr, step);
        case 'YEARLY': return addMonths(dateStr, 12 * step);
        default: return null;
    }
}

/** Khoảng ngày của một tháng 'YYYY-MM'. */
function monthRange(monthStr) {
    const month = /^\d{4}-\d{2}$/.test(String(monthStr || '')) ? String(monthStr) : todayInVietnam().slice(0, 7);
    const start = `${month}-01`;
    return { month, start, end: endOfMonth(start), days_in_month: daysInMonth(start) };
}

/** Liệt kê các tháng 'YYYY-MM' trong khoảng ngày (tăng dần). */
function monthsBetween(from, to) {
    const months = [];
    let cursor = startOfMonth(from);
    while (cursor <= to && months.length < 240) {
        months.push(cursor.slice(0, 7));
        cursor = addMonths(cursor, 1);
    }
    return months;
}

module.exports = {
    VN_UTC_OFFSET_MS,
    PERIODS,
    FREQUENCIES,
    todayInVietnam,
    isDateOnly,
    parseDateOnly,
    addDays,
    addMonths,
    daysInMonth,
    startOfMonth,
    endOfMonth,
    startOfWeek,
    startOfQuarter,
    diffDays,
    periodRange,
    previousPeriodRange,
    nextRunDate,
    monthRange,
    monthsBetween
};
