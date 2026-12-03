const transactionService = require('./transactionService');
const reportService = require('./reportService');
const { toCsv } = require('../utils/csv');
const { buildSimplePdf } = require('../utils/pdf');
const { todayInVietnam, monthRange } = require('../utils/dates');
const config = require('../config');

const TRANSACTION_COLUMNS = [
    { key: 'transaction_id', label: 'Ma giao dich' },
    { key: 'transaction_date', label: 'Ngay' },
    { key: 'type', label: 'Loai' },
    { key: 'category_name', label: 'Danh muc' },
    { key: 'wallet_name', label: 'Vi' },
    { key: 'amount', label: 'So tien' },
    { key: 'currency', label: 'Tien te' },
    { key: 'note', label: 'Ghi chu' }
];

function stamp() {
    return todayInVietnam().replace(/-/g, '');
}

/** Xuất danh sách giao dịch (đã lọc) ra CSV. */
async function transactionsCsv(userId, query = {}) {
    // Lấy tối đa 5000 dòng để file xuất không quá lớn
    const result = await transactionService.list(userId, { ...query, page: 1, limit: Math.min(Number(query.limit) || 5000, 5000) });
    const rows = result.transactions.map((item) => ({
        ...item,
        transaction_date: String(item.transaction_date).slice(0, 10),
        wallet_name: item.wallet_name || '',
        note: item.note || ''
    }));

    return {
        filename: `giao-dich-${stamp()}.csv`,
        contentType: 'text/csv; charset=utf-8',
        content: toCsv(TRANSACTION_COLUMNS, rows),
        row_count: rows.length
    };
}

/** Xuất báo cáo theo danh mục ra CSV. */
async function categoryCsv(userId, query = {}) {
    const report = await reportService.byCategory(userId, query);
    const rows = report.items.map((item) => ({
        name: item.name,
        type: item.type === 'INCOME' ? 'Thu' : 'Chi',
        total_amount: item.total_amount,
        transaction_count: item.transaction_count,
        average_amount: item.average_amount
    }));

    return {
        filename: `bao-cao-danh-muc-${stamp()}.csv`,
        contentType: 'text/csv; charset=utf-8',
        content: toCsv([
            { key: 'name', label: 'Danh muc' },
            { key: 'type', label: 'Loai' },
            { key: 'total_amount', label: 'Tong tien' },
            { key: 'transaction_count', label: 'So giao dich' },
            { key: 'average_amount', label: 'Trung binh' }
        ], rows),
        row_count: rows.length
    };
}

/** Xuất báo cáo tháng ra PDF (A4, không cần thư viện ngoài). */
async function monthlyPdf(userId, query = {}) {
    const range = monthRange(query.month);
    const [totals, categories, top, projection] = await Promise.all([
        reportService.totals(userId, { from: range.start, to: range.end }, query),
        reportService.byCategory(userId, { from: range.start, to: range.end, ...query }),
        reportService.topExpenses(userId, { from: range.start, to: range.end, limit: 5 }),
        reportService.forecast(userId, { month: range.month })
    ]);

    const lines = [
        `Ky bao cao: ${range.start} - ${range.end}`,
        '',
        `Tong thu:  ${totals.income.toLocaleString('vi-VN')} ${config.defaultCurrency}`,
        `Tong chi:  ${totals.expense.toLocaleString('vi-VN')} ${config.defaultCurrency}`,
        `Chenh lech: ${totals.net.toLocaleString('vi-VN')} ${config.defaultCurrency}`,
        `So giao dich: ${totals.transaction_count}`,
        '',
        '-- Theo danh muc --'
    ];

    categories.items.filter((item) => item.type === 'EXPENSE').slice(0, 18).forEach((item) => {
        lines.push(`${item.name}: ${item.total_amount.toLocaleString('vi-VN')} (${item.transaction_count} giao dich)`);
    });

    lines.push('', '-- Top 5 khoan chi --');
    top.top_categories.forEach((item) => {
        lines.push(`${item.rank}. ${item.name}: ${item.total_amount.toLocaleString('vi-VN')} (${item.share_percent}%)`);
    });

    lines.push(
        '',
        '-- Du bao cuoi thang --',
        `Da chi: ${projection.spent_so_far.toLocaleString('vi-VN')} (${projection.days_elapsed}/${projection.days_in_month} ngay)`,
        `Trung binh/ngay: ${projection.daily_average.toLocaleString('vi-VN')}`,
        `Du bao ca thang: ${projection.projected_expense.toLocaleString('vi-VN')}`
    );

    return {
        filename: `bao-cao-${range.month}.pdf`,
        contentType: 'application/pdf',
        content: buildSimplePdf({
            title: `Bao cao thu chi thang ${range.month}`,
            subtitle: `So Thu Chi NT118 - xuat ngay ${todayInVietnam()}`,
            lines
        })
    };
}

module.exports = { transactionsCsv, categoryCsv, monthlyPdf, TRANSACTION_COLUMNS };
