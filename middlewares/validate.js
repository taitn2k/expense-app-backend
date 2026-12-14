const { badRequest } = require('../utils/errors');

// Bộ luật kiểm tra dữ liệu vào. Mỗi luật là hàm (value, label) -> thông báo lỗi hoặc null.
const RULES = {
    required: (label) => (value) => (value === undefined || value === null || String(value).trim() === ''
        ? `${label} là bắt buộc`
        : null),
    string: (label) => (value) => (value !== undefined && value !== null && typeof value !== 'string'
        ? `${label} phải là chuỗi`
        : null),
    email: (label) => (value) => (value && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(value).trim())
        ? `${label} không hợp lệ`
        : null),
    minLength: (label, min) => (value) => (value !== undefined && value !== null && String(value).length < min
        ? `${label} phải có ít nhất ${min} ký tự`
        : null),
    maxLength: (label, max) => (value) => (value !== undefined && value !== null && String(value).length > max
        ? `${label} không được vượt quá ${max} ký tự`
        : null),
    int: (label) => (value) => (value !== undefined && value !== null && value !== ''
        && !Number.isInteger(Number(value)) ? `${label} phải là số nguyên` : null),
    number: (label) => (value) => (value !== undefined && value !== null && value !== ''
        && !Number.isFinite(Number(value)) ? `${label} phải là số` : null),
    positive: (label) => (value) => (value !== undefined && value !== null && value !== ''
        && !(Number(value) > 0) ? `${label} phải lớn hơn 0` : null),
    notNegative: (label) => (value) => (value !== undefined && value !== null && value !== ''
        && !(Number(value) >= 0) ? `${label} không được âm` : null),
    min: (label, min) => (value) => (value !== undefined && value !== null && value !== ''
        && Number(value) < min ? `${label} phải từ ${min} trở lên` : null),
    max: (label, max) => (value) => (value !== undefined && value !== null && value !== ''
        && Number(value) > max ? `${label} không được vượt quá ${max}` : null),
    enumOf: (label, values) => (value) => (value !== undefined && value !== null && value !== ''
        && !values.includes(String(value).toUpperCase())
        ? `${label} chỉ nhận giá trị: ${values.join(', ')}`
        : null),
    date: (label) => (value) => {
        if (value === undefined || value === null || value === '') return null;
        return Number.isNaN(Date.parse(String(value))) ? `${label} không phải ngày hợp lệ` : null;
    },
    /**
     * Tháng dạng YYYY-MM. Trước đây các báo cáo khai luật rỗng (month: []) nên "2026-13" hay "abc"
     * vẫn lọt xuống tầng tính toán và bị âm thầm bỏ qua, trả về số liệu của tháng mặc định.
     */
    month: (label) => (value) => {
        if (value === undefined || value === null || value === '') return null;
        return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(value).trim())
            ? null
            : `${label} phải theo dạng YYYY-MM (ví dụ 2026-12)`;
    },
    array: (label) => (value) => (value !== undefined && value !== null && !Array.isArray(value)
        ? `${label} phải là mảng`
        : null),
    currency: (label) => (value) => (value && !/^[A-Za-z]{3}$/.test(String(value))
        ? `${label} phải là mã tiền tệ 3 ký tự (ví dụ VND)`
        : null),
    boolean: (label) => (value) => (value !== undefined && value !== null && value !== ''
        && typeof value !== 'boolean' && !['true', 'false', '0', '1'].includes(String(value))
        ? `${label} phải là true/false`
        : null),
    oneOf: (label, values) => RULES.enumOf(label, values)
};

/** Kiểm tra một nhóm giá trị theo schema {field: [rule,...]}, trả mảng thông báo lỗi. */
function collectErrors(source, schema, prefix = '') {
    const errors = [];
    Object.entries(schema || {}).forEach(([field, fieldRules]) => {
        const value = source ? source[field] : undefined;
        fieldRules.forEach((rule) => {
            const message = rule(value, field);
            if (message) errors.push(prefix ? `${prefix}: ${message}` : message);
        });
    });
    return errors;
}

/**
 * Middleware kiểm tra body/query/params và chuẩn hoá chuỗi (trim).
 * @param {{body?: Object, query?: Object, params?: Object}} schema
 */
function validate(schema = {}) {
    return (req, res, next) => {
        const errors = [
            ...collectErrors(req.body, schema.body),
            ...collectErrors(req.query, schema.query, 'Tham số'),
            ...collectErrors(req.params, schema.params, 'Đường dẫn')
        ];

        if (errors.length > 0) {
            return next(badRequest(errors[0], errors));
        }

        // Chuẩn hoá: email viết thường, chuỗi được trim, enum viết hoa
        const trimStrings = (target) => {
            if (!target || typeof target !== 'object') return;
            Object.entries(target).forEach(([key, value]) => {
                if (typeof value === 'string') target[key] = value.trim();
            });
        };
        trimStrings(req.body);
        if (req.body && typeof req.body.email === 'string') req.body.email = req.body.email.toLowerCase();
        return next();
    };
}

module.exports = { validate, RULES, collectErrors };
