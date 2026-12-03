// Xuất CSV thủ công (RFC 4180): bọc trong dấu " khi có dấu phẩy, dấu " hoặc xuống dòng.
const BOM = '\uFEFF'; // giúp Excel mở đúng tiếng Việt

function escapeCsvCell(value) {
    if (value === null || value === undefined) return '';
    const text = String(value);
    if (/[",\r\n]/.test(text)) {
        return `"${text.replace(/"/g, '""')}"`;
    }
    return text;
}

/**
 * @param {Array<{key: string, label: string}>} columns
 * @param {Array<Object>} rows
 */
function toCsv(columns, rows = []) {
    const header = columns.map((column) => escapeCsvCell(column.label)).join(',');
    const lines = rows.map((row) => columns.map((column) => escapeCsvCell(row[column.key])).join(','));
    return `${BOM}${[header, ...lines].join('\r\n')}\r\n`;
}

module.exports = { toCsv, escapeCsvCell };
