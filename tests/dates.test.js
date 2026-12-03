const dates = require('../utils/dates');

describe('Tiện ích ngày tháng', () => {
    test('todayInVietnam trả chuỗi YYYY-MM-DD', () => {
        expect(dates.todayInVietnam()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    test('addDays và addMonths xử lý đúng cuối tháng', () => {
        expect(dates.addDays('2026-03-01', -1)).toBe('2026-02-28');
        expect(dates.addMonths('2026-01-31', 1)).toBe('2026-02-28');
        expect(dates.addMonths('2024-01-31', 1)).toBe('2024-02-29');
        expect(dates.addMonths('2026-01-15', 12)).toBe('2027-01-15');
    });

    test('daysInMonth và endOfMonth', () => {
        expect(dates.daysInMonth('2024-02-10')).toBe(29);
        expect(dates.endOfMonth('2026-04-05')).toBe('2026-04-30');
        expect(dates.startOfMonth('2026-04-05')).toBe('2026-04-01');
    });

    test('startOfWeek bắt đầu từ thứ Hai', () => {
        // 2026-03-04 là thứ Tư -> tuần bắt đầu 2026-03-02 (thứ Hai)
        expect(dates.startOfWeek('2026-03-04')).toBe('2026-03-02');
        expect(dates.startOfWeek('2026-03-02')).toBe('2026-03-02');
    });

    test('periodRange theo từng kỳ', () => {
        expect(dates.periodRange('MONTHLY', '2026-03-15')).toEqual({ period: 'MONTHLY', start: '2026-03-01', end: '2026-03-31' });
        expect(dates.periodRange('WEEKLY', '2026-03-04')).toEqual({ period: 'WEEKLY', start: '2026-03-02', end: '2026-03-08' });
        expect(dates.periodRange('QUARTERLY', '2026-05-10')).toEqual({ period: 'QUARTERLY', start: '2026-04-01', end: '2026-06-30' });
        expect(dates.periodRange('YEARLY', '2026-05-10')).toEqual({ period: 'YEARLY', start: '2026-01-01', end: '2026-12-31' });
    });

    test('previousPeriodRange lùi đúng một kỳ', () => {
        expect(dates.previousPeriodRange('MONTHLY', '2026-01-10')).toEqual({ period: 'MONTHLY', start: '2025-12-01', end: '2025-12-31' });
        expect(dates.previousPeriodRange('WEEKLY', '2026-03-04')).toEqual({ period: 'WEEKLY', start: '2026-02-23', end: '2026-03-01' });
    });

    test('nextRunDate tính ngày chạy kế tiếp của giao dịch định kỳ', () => {
        expect(dates.nextRunDate('2026-03-01', 'DAILY', 1)).toBe('2026-03-02');
        expect(dates.nextRunDate('2026-03-01', 'WEEKLY', 2)).toBe('2026-03-15');
        expect(dates.nextRunDate('2026-03-31', 'MONTHLY', 1)).toBe('2026-04-30');
        expect(dates.nextRunDate('2026-03-01', 'YEARLY', 1)).toBe('2027-03-01');
        expect(dates.nextRunDate('2026-03-01', 'KHONG_CO', 1)).toBeNull();
    });

    test('monthRange và monthsBetween', () => {
        expect(dates.monthRange('2026-02')).toEqual({ month: '2026-02', start: '2026-02-01', end: '2026-02-28', days_in_month: 28 });
        expect(dates.monthsBetween('2026-01-15', '2026-04-02')).toEqual(['2026-01', '2026-02', '2026-03', '2026-04']);
    });

    test('parseDateOnly nhận Date, chuỗi ngày và trả null khi sai', () => {
        expect(dates.parseDateOnly('2026-03-04')).toBe('2026-03-04');
        expect(dates.parseDateOnly(new Date('2026-03-04T10:00:00Z'))).toBe('2026-03-04');
        expect(dates.parseDateOnly('khong-phai-ngay')).toBeNull();
        expect(dates.isDateOnly('2026-13-45')).toBe(false);
    });
});
