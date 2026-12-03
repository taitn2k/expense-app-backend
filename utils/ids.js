/** Chuẩn hoá id thành số nguyên dương, trả null nếu không hợp lệ. */
function parseId(value) {
    const id = Number(value);
    return Number.isInteger(id) && id > 0 ? id : null;
}

/** Id tuỳ chọn: undefined/null/'' -> null, còn lại phải là số nguyên dương. */
function parseOptionalId(value) {
    if (value === undefined || value === null || value === '') return null;
    return parseId(value);
}

module.exports = { parseId, parseOptionalId };
