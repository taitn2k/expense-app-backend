const config = require('../config');
const { notFound, badRequest } = require('../utils/errors');

const FALLBACK = [
    { code: 'VND', name: 'Việt Nam Đồng', symbol: '₫', rate_to_vnd: 1 },
    { code: 'USD', name: 'Đô la Mỹ', symbol: '$', rate_to_vnd: 25400 },
    { code: 'EUR', name: 'Euro', symbol: '€', rate_to_vnd: 27500 },
    { code: 'JPY', name: 'Yên Nhật', symbol: '¥', rate_to_vnd: 165 },
    { code: 'KRW', name: 'Won Hàn Quốc', symbol: '₩', rate_to_vnd: 18.5 }
];

let pool = null;
function db() {
    if (!pool) pool = require('../db');
    return pool;
}

async function listCurrencies() {
    const { rows } = await db().query('SELECT code, name, symbol, rate_to_vnd FROM currencies ORDER BY code = $1 DESC, code', [config.defaultCurrency]);
    return rows.length > 0 ? rows.map(mapCurrency) : FALLBACK;
}

function mapCurrency(row) {
    return {
        code: row.code,
        name: row.name,
        symbol: row.symbol,
        rate_to_vnd: Number(row.rate_to_vnd)
    };
}

/** Bảng tỷ giá dạng {code: rate_to_vnd}, có giá trị dự phòng nếu DB chưa có bảng currencies. */
async function rateMap() {
    try {
        const { rows } = await db().query('SELECT code, rate_to_vnd FROM currencies');
        if (rows.length > 0) {
            return rows.reduce((acc, row) => ({ ...acc, [row.code]: Number(row.rate_to_vnd) }), {});
        }
    } catch (err) {
        console.warn('Không đọc được bảng currencies, dùng tỷ giá mặc định:', err.message);
    }
    return FALLBACK.reduce((acc, row) => ({ ...acc, [row.code]: row.rate_to_vnd }), {});
}

/** Quy đổi tiền giữa hai loại tiền tệ theo tỷ giá so với VND. */
function convert(amount, fromCurrency, toCurrency, rates) {
    const table = rates || {};
    const from = Number(table[String(fromCurrency || 'VND').toUpperCase()] || 1);
    const to = Number(table[String(toCurrency || 'VND').toUpperCase()] || 1);
    if (!(from > 0) || !(to > 0)) throw badRequest('Tỷ giá không hợp lệ');
    return Number(((Number(amount) * from) / to).toFixed(2));
}

/** Quy đổi về đơn vị tiền gốc (VND) - dùng để tính tổng tài sản. */
function toBase(amount, currency, rates) {
    return convert(amount, currency, config.defaultCurrency, rates);
}

async function updateRate(code, rateToVnd) {
    const upper = String(code || '').toUpperCase();
    if (!/^[A-Z]{3}$/.test(upper)) throw badRequest('Mã tiền tệ không hợp lệ');
    if (!(Number(rateToVnd) > 0)) throw badRequest('Tỷ giá phải lớn hơn 0');
    const { rows } = await db().query(
        `UPDATE currencies SET rate_to_vnd = $1, updated_at = NOW() WHERE code = $2
         RETURNING code, name, symbol, rate_to_vnd`,
        [Number(rateToVnd), upper]
    );
    if (rows.length === 0) throw notFound('Không tìm thấy loại tiền tệ');
    return mapCurrency(rows[0]);
}

module.exports = { listCurrencies, rateMap, convert, toBase, updateRate, FALLBACK };
