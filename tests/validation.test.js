// Test tầng kiểm tra dữ liệu vào ở mức endpoint: middleware validate chạy TRƯỚC controller nên
// mọi trường hợp dưới đây phải trả 400 mà không cần cơ sở dữ liệu thật (pool được thay bằng mock).
// Bổ sung cùng đợt với các luật còn thiếu: month (YYYY-MM), array, và tham số lọc của
// ngân sách / ví / giao dịch định kỳ / nợ / mục tiêu / xuất file / đồng bộ offline.
const request = require('supertest');
const createApp = require('../app');
const { bearer } = require('./helpers');

jest.mock('../db', () => ({
    query: jest.fn(async () => ({ rows: [{ user_id: 1, email: 'test@example.com', role: 'USER' }] }))
}));

const app = createApp();
const auth = { Authorization: bearer(1) };

describe('Kiểm tra dữ liệu vào ở tầng endpoint', () => {
    test('tháng sai định dạng bị chặn ở báo cáo, gợi ý và xuất file', async () => {
        const urls = [
            '/api/reports/monthly?month=2026-13',
            '/api/reports/cashflow?month=abc',
            '/api/reports/categories?month=2026-1',
            '/api/insights?month=12%2F2026',
            '/api/exports/monthly.pdf?month=2026-13'
        ];
        for (const url of urls) {
            const res = await request(app).get(url).set(auth);
            expect(res.status).toBe(400);
            expect(res.body.message).toContain('YYYY-MM');
        }
    });

    test('tháng hợp lệ đi qua được tầng kiểm tra', async () => {
        const res = await request(app).get('/api/reports/monthly?month=2026-12').set(auth);
        expect(res.status).not.toBe(400);
    });

    test('kỳ ngân sách lạ bị chặn', async () => {
        const res = await request(app).get('/api/budgets?period=HANG_TUAN').set(auth);
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('chỉ nhận giá trị');
    });

    test('cờ boolean sai bị chặn ở ví, ngân sách và giao dịch định kỳ', async () => {
        const urls = [
            '/api/wallets?include_archived=co',
            '/api/budgets?include_inactive=co',
            '/api/budgets/alerts?include_inactive=co',
            '/api/recurring?include_inactive=co'
        ];
        for (const url of urls) {
            const res = await request(app).get(url).set(auth);
            expect(res.status).toBe(400);
            expect(res.body.message).toContain('true/false');
        }
    });

    test('bộ lọc nợ, mục tiêu và ví sai giá trị bị chặn', async () => {
        const cases = [
            ['/api/debts?status=KHONG_CO', 'chỉ nhận giá trị'],
            ['/api/debts?direction=SAI', 'chỉ nhận giá trị'],
            ['/api/goals?status=KHONG_CO', 'chỉ nhận giá trị'],
            ['/api/wallets/transfers?wallet_id=abc', 'số nguyên']
        ];
        for (const [url, message] of cases) {
            const res = await request(app).get(url).set(auth);
            expect(res.status).toBe(400);
            expect(res.body.message).toContain(message);
        }
    });

    test('xuất file vượt trần limit bị chặn', async () => {
        const res = await request(app).get('/api/exports/transactions.csv?limit=99999').set(auth);
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('5000');
    });

    test('đồng bộ offline: operations không phải mảng bị chặn', async () => {
        const res = await request(app)
            .post('/api/sync/push')
            .set(auth)
            .send({ operations: 'khong-phai-mang' });
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('phải là mảng');
    });

    test('các tham số hợp lệ của app vẫn đi qua (không chặn nhầm)', async () => {
        const urls = [
            '/api/wallets?include_archived=false',
            '/api/debts?status=OPEN&limit=100',
            '/api/recurring?limit=100',
            '/api/transactions?page=1&limit=20&type=EXPENSE'
        ];
        for (const url of urls) {
            const res = await request(app).get(url).set(auth);
            expect(res.status).not.toBe(400);
        }
    });
});
