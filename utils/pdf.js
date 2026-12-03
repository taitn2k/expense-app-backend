// Sinh PDF tối giản (A4, font chuẩn Helvetica) không cần thư viện ngoài.
// Chữ có dấu tiếng Việt được chuyển sang ASCII không dấu vì font chuẩn PDF dùng bảng mã WinAnsi.

/** Bỏ dấu tiếng Việt: "Ngân sách" -> "Ngan sach". */
function toAscii(text) {
    return String(text === null || text === undefined ? '' : text)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/đ/g, 'd')
        .replace(/Đ/g, 'D')
        .replace(/[^\x20-\x7E]/g, '');
}

function escapePdfText(text) {
    return toAscii(text)
        .replace(/\\/g, '\\\\')
        .replace(/\(/g, '\\(')
        .replace(/\)/g, '\\)');
}

/** Cắt dòng quá dài để không tràn lề phải. */
function clip(text, maxChars = 92) {
    const value = toAscii(text);
    return value.length <= maxChars ? value : `${value.slice(0, maxChars - 1)}…`.replace('…', '.');
}

/**
 * @param {{title: string, subtitle?: string, lines?: Array<string>, pageWidth?: number, pageHeight?: number}} options
 * @returns {Buffer} nội dung file PDF hợp lệ (bắt đầu bằng %PDF- và kết thúc bằng %%EOF)
 */
function buildSimplePdf({ title = 'Bao cao', subtitle = '', lines = [], pageWidth = 595, pageHeight = 842 } = {}) {
    const left = 50;
    const top = pageHeight - 60;
    const lineHeight = 16;
    const maxLines = Math.floor((top - 60) / lineHeight);
    const body = lines.slice(0, maxLines);

    const parts = [
        'BT',
        `/F2 16 Tf 1 0 0 1 ${left} ${top} Tm (${escapePdfText(clip(title, 70))}) Tj`,
        'ET'
    ];
    if (subtitle) {
        parts.push('BT', `/F1 10 Tf 1 0 0 1 ${left} ${top - 20} Tm (${escapePdfText(clip(subtitle))}) Tj`, 'ET');
    }
    parts.push('BT', `/F1 11 Tf 1 0 0 1 ${left} ${top - 46} Tm ${lineHeight} TL`);
    body.forEach((line, index) => {
        const command = index === 0 ? '' : 'T* ';
        parts.push(`${command}(${escapePdfText(clip(line))}) Tj`);
    });
    parts.push('ET');

    const content = `${parts.join('\n')}\n`;
    const contentLength = Buffer.byteLength(content, 'latin1');

    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] ` +
            '/Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>',
        `<< /Length ${contentLength} >>\nstream\n${content}\nendstream`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'
    ];

    const chunks = ['%PDF-1.4\n'];
    const offsets = [];
    let cursor = Buffer.byteLength(chunks[0], 'latin1');
    objects.forEach((object, index) => {
        const serialized = `${index + 1} 0 obj\n${object}\nendobj\n`;
        offsets.push(cursor);
        chunks.push(serialized);
        cursor += Buffer.byteLength(serialized, 'latin1');
    });

    const xrefStart = cursor;
    const xref = [
        'xref',
        `0 ${objects.length + 1}`,
        '0000000000 65535 f ',
        ...offsets.map((offset) => `${String(offset).padStart(10, '0')} 00000 n `),
        'trailer',
        `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
        'startxref',
        String(xrefStart),
        '%%EOF',
        ''
    ].join('\n');
    chunks.push(xref);

    return Buffer.from(chunks.join(''), 'latin1');
}

module.exports = { buildSimplePdf, toAscii, escapePdfText };
