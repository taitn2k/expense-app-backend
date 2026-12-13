// Test API bằng supertest: các trường hợp không cần kết nối cơ sở dữ liệu
// (health, bảo mật header, xác thực, kiểm tra dữ liệu vào, 404).
const request = require('supertest');
const createApp = require('../app');
const { bearer } = require('./helpers');

// authMiddleware kiểm tra tài khoản còn tồn tại trong CSDL (xem middlewares/auth.js).
// Bộ test này không dùng CSDL thật nên thay pool bằng một truy vấn giả trả về người dùng hợp lệ.
jest.mock('../db', () => ({
    query: jest.fn(async () => ({ rows: [{ user_id: 1, email: 'test@example.com', role: 'USER' }] }))
}));

const app = createApp();

describe('Hệ thống', () => {
    test('GET /health trả trạng thái ok', async () => {
        const res = await request(app).get('/health');
        expect(res.status).toBe(200);
        expect(res.body.status).toBe('ok');
        expect(res.body.service).toBe('So Thu Chi NT118 API');
    });

    test('helmet đặt các header bảo mật', async () => {
        const res = await request(app).get('/health');
        expect(res.headers['x-content-type-options']).toBe('nosniff');
        expect(res.headers['x-frame-options']).toBeDefined();
        expect(res.headers['x-powered-by']).toBeUndefined();
    });

    test('route không tồn tại trả 404 JSON', async () => {
        const res = await request(app).get('/api/khong-ton-tai');
        expect(res.status).toBe(404);
        expect(res.body.message).toBe('Không tìm thấy API');
    });

    test('Swagger UI được phục vụ tại /api-docs', async () => {
        const res = await request(app).get('/api-docs/');
        expect(res.status).toBe(200);
    });
});

describe('Xác thực', () => {
    test('route được bảo vệ mà thiếu token trả 401', async () => {
        const res = await request(app).get('/api/transactions');
        expect(res.status).toBe(401);
        expect(res.body.message).toBe('Thiếu token xác thực');
    });

    test('token sai trả 401', async () => {
        const res = await request(app).get('/api/wallets').set('Authorization', 'Bearer token-sai');
        expect(res.status).toBe(401);
        expect(res.body.message).toBe('Token không hợp lệ hoặc đã hết hạn');
    });

    test('các nhóm API mới đều yêu cầu token', async () => {
        const paths = [
            '/api/wallets', '/api/wallets/transfers', '/api/budgets', '/api/budgets/alerts',
            '/api/recurring', '/api/debts', '/api/goals', '/api/reports/dashboard',
            '/api/reports/forecast', '/api/exports/transactions.csv', '/api/backup/export',
            '/api/sync/pull', '/api/currencies', '/api/auth/me',
            '/api/wallets/1/activity', '/api/wallets/1/approvals'
        ];
        for (const path of paths) {
            const res = await request(app).get(path);
            expect({ path, status: res.status }).toEqual({ path, status: 401 });
        }
    });
});

describe('Kiểm tra dữ liệu vào', () => {
    test('đăng nhập thiếu mật khẩu trả 400 kèm chi tiết', async () => {
        const res = await request(app).post('/api/auth/login').send({ email: 'a@b.com' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Mật khẩu là bắt buộc');
        expect(res.body.errors).toContain('Mật khẩu là bắt buộc');
    });

    test('đăng ký với email sai định dạng bị chặn', async () => {
        const res = await request(app)
            .post('/api/auth/register')
            .send({ email: 'khong-phai-email', password: '123456', full_name: 'Nguyễn Văn A' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Email không hợp lệ');
    });

    test('đăng ký với mật khẩu quá ngắn bị chặn', async () => {
        const res = await request(app)
            .post('/api/auth/register')
            .send({ email: 'hop.le@example.com', password: '12', full_name: 'Nguyễn Văn A' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Mật khẩu phải có ít nhất 8 ký tự');
    });

    test('mật khẩu 6 ký tự vẫn chưa đủ vì ngưỡng mới là 8', async () => {
        const res = await request(app)
            .post('/api/auth/register')
            .send({ email: 'hop.le2@example.com', password: '123456', full_name: 'Nguyễn Văn B' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Mật khẩu phải có ít nhất 8 ký tự');
    });

    test('quên mật khẩu yêu cầu email hợp lệ', async () => {
        const res = await request(app).post('/api/auth/forgot-password').send({ email: '' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Email là bắt buộc');
    });

    test('đổi mật khẩu yêu cầu đủ hai trường', async () => {
        const res = await request(app)
            .post('/api/auth/change-password')
            .set('Authorization', bearer())
            .send({ current_password: 'cu' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Mật khẩu mới là bắt buộc');
    });

    test('thêm giao dịch với số tiền âm bị chặn trước khi truy vấn DB', async () => {
        const res = await request(app)
            .post('/api/transactions')
            .set('Authorization', bearer())
            .send({ category_id: 1, amount: -5, type: 'EXPENSE' });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Số tiền phải lớn hơn 0');
    });

    test('loại giao dịch không hợp lệ bị chặn', async () => {
        const res = await request(app)
            .post('/api/transactions')
            .set('Authorization', bearer())
            .send({ category_id: 1, amount: 1000, type: 'TRANSFER' });
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('Loại giao dịch chỉ nhận giá trị: INCOME, EXPENSE');
    });

    test('chuyển khoản thiếu ví đích bị chặn', async () => {
        const res = await request(app)
            .post('/api/wallets/transfer')
            .set('Authorization', bearer())
            .send({ from_wallet_id: 1, amount: 1000 });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Ví đích là bắt buộc');
    });

    test('ngân sách với ngưỡng cảnh báo ngoài 1-100 bị chặn', async () => {
        const res = await request(app)
            .post('/api/budgets')
            .set('Authorization', bearer())
            .send({ category_id: 2, amount: 100000, alert_threshold: 150 });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Ngưỡng cảnh báo không được vượt quá 100');
    });

    test('khoản nợ với lãi suất âm bị chặn', async () => {
        const res = await request(app)
            .post('/api/debts')
            .set('Authorization', bearer())
            .send({ counterparty: 'Anh Nam', direction: 'LENT', principal: 1000000, interest_rate: -1 });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Lãi suất không được âm');
    });

    test('tần suất giao dịch định kỳ không hợp lệ bị chặn', async () => {
        const res = await request(app)
            .post('/api/recurring')
            .set('Authorization', bearer())
            .send({ category_id: 2, amount: 50000, type: 'EXPENSE', frequency: 'HANG_NGAY' });
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('Tần suất chỉ nhận giá trị');
    });

    test('mục tiêu tiết kiệm thiếu tên bị chặn', async () => {
        const res = await request(app)
            .post('/api/goals')
            .set('Authorization', bearer())
            .send({ target_amount: 5000000 });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Tên mục tiêu là bắt buộc');
    });

    test('tham số lọc giao dịch sai bị chặn', async () => {
        const wrongType = await request(app)
            .get('/api/transactions?type=SAI')
            .set('Authorization', bearer());
        expect(wrongType.status).toBe(400);
        expect(wrongType.body.message).toBe('Tham số: type chỉ nhận giá trị: INCOME, EXPENSE');

        const wrongPage = await request(app)
            .get('/api/transactions?page=0')
            .set('Authorization', bearer());
        expect(wrongPage.status).toBe(400);
        expect(wrongPage.body.message).toBe('Tham số: page phải từ 1 trở lên');
    });

    test('bộ lọc giao dịch chặn ngày sai và khoảng tiền âm', async () => {
        const wrongDate = await request(app)
            .get('/api/transactions?from=khong-phai-ngay')
            .set('Authorization', bearer());
        expect(wrongDate.status).toBe(400);

        const negativeAmount = await request(app)
            .get('/api/transactions?min_amount=-1')
            .set('Authorization', bearer());
        expect(negativeAmount.status).toBe(400);
        expect(negativeAmount.body.message).toBe('Tham số: min_amount không được âm');
    });

    test('ngưỡng duyệt khoản chi không được âm', async () => {
        const res = await request(app)
            .put('/api/wallets/1/approval-threshold')
            .set('Authorization', bearer())
            .send({ amount: -10 });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Ngưỡng duyệt không được âm');
    });

    test('chia hóa đơn yêu cầu tổng tiền hợp lệ trước khi truy cập dữ liệu', async () => {
        const res = await request(app)
            .post('/api/debts/split-bill')
            .set('Authorization', bearer())
            .send({
                bill_name: 'Ăn trưa', total_amount: -10, mode: 'EQUAL', participants: ['An'],
                category_id: 1, client_ref: 'split-test'
            });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Tổng hóa đơn phải lớn hơn 0');
    });

    test('cập nhật tỷ giá thiếu tham số bị chặn', async () => {
        const res = await request(app)
            .put('/api/currencies/USD')
            .set('Authorization', bearer())
            .send({});
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Tỷ giá là bắt buộc');
    });
});
