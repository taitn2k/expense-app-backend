const config = require('../config');

/** Đọc page/limit từ query, luôn trả giá trị dùng được. */
function parsePagination(query = {}) {
    const rawPage = Number(query.page);
    const rawLimit = Number(query.limit || query.page_size);
    const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
    let limit = Number.isInteger(rawLimit) && rawLimit > 0 ? rawLimit : config.defaultPageSize;
    limit = Math.min(limit, config.maxPageSize);
    return { page, limit, offset: (page - 1) * limit };
}

/** Sắp xếp cho danh sách giao dịch: chỉ cho phép cột đã biết. */
const TRANSACTION_SORTS = {
    date: 't.transaction_date',
    amount: 't.amount',
    created: 't.transaction_id',
    category: 'c.name'
};

function parseSort(query = {}) {
    const column = TRANSACTION_SORTS[String(query.sort || 'date').toLowerCase()] || TRANSACTION_SORTS.date;
    const order = String(query.order || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
    return { column, order };
}

/** Đọc khoảng số tiền min_amount / max_amount. */
function parseAmountRange(query = {}) {
    const min = query.min_amount === undefined || query.min_amount === '' ? null : Number(query.min_amount);
    const max = query.max_amount === undefined || query.max_amount === '' ? null : Number(query.max_amount);
    return {
        min: Number.isFinite(min) && min >= 0 ? min : null,
        max: Number.isFinite(max) && max >= 0 ? max : null
    };
}

function toNumber(value, fallback = 0) {
    const num = Number(value);
    return Number.isFinite(num) ? num : fallback;
}

/** Làm tròn 2 chữ số thập phân cho tiền tệ. */
function money(value) {
    return Number(Number(value || 0).toFixed(2));
}

module.exports = { parsePagination, parseSort, parseAmountRange, TRANSACTION_SORTS, toNumber, money };
