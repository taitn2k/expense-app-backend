const { toCsv, escapeCsvCell } = require('../utils/csv');
const { buildSimplePdf, toAscii } = require('../utils/pdf');

describe('Xuất CSV', () => {
    test('bọc ô chứa dấu phẩy, dấu nháy và xuống dòng', () => {
        expect(escapeCsvCell('Cơm, trưa')).toBe('"Cơm, trưa"');
        expect(escapeCsvCell('Anh "Tèo"')).toBe('"Anh ""Tèo"""');
        expect(escapeCsvCell('dòng 1\ndòng 2')).toBe('"dòng 1\ndòng 2"');
        expect(escapeCsvCell(null)).toBe('');
    });

    test('file CSV có BOM, tiêu đề và đủ dòng dữ liệu', () => {
        const csv = toCsv(
            [{ key: 'date', label: 'Ngày' }, { key: 'amount', label: 'Số tiền' }],
            [{ date: '2026-03-01', amount: 35000 }, { date: '2026-03-02', amount: 50000 }]
        );
        expect(csv.startsWith('\uFEFF')).toBe(true);
        // String.trim() cũng cắt ký tự BOM nên tách dòng trực tiếp
        const lines = csv.split('\r\n').filter((line) => line !== '');
        expect(lines[0]).toBe('\uFEFFNgày,Số tiền');
        expect(lines).toHaveLength(3);
        expect(lines[1]).toBe('2026-03-01,35000');
    });
});

describe('Xuất PDF', () => {
    test('toAscii bỏ dấu tiếng Việt', () => {
        expect(toAscii('Ngân sách tiết kiệm')).toBe('Ngan sach tiet kiem');
    });

    test('PDF hợp lệ: có header, xref và EOF', () => {
        const pdf = buildSimplePdf({
            title: 'Bao cao thang 2026-03',
            subtitle: 'So Thu Chi NT118',
            lines: ['Tong thu: 5000000', 'Tong chi: 3000000']
        });
        const text = pdf.toString('latin1');
        expect(text.startsWith('%PDF-1.4')).toBe(true);
        expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
        expect(text).toContain('startxref');
        expect(text).toContain('/BaseFont /Helvetica');
        expect(text).toContain('Bao cao thang 2026-03');
        expect(text).toContain('Tong chi: 3000000');
    });

    test('PDF không lỗi khi không truyền dòng nào', () => {
        const pdf = buildSimplePdf({ title: 'Trong' });
        expect(pdf.length).toBeGreaterThan(200);
    });
});
