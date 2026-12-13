// Test tích hợp đầu-cuối với PostgreSQL thật (chạy: npm run test:integration).
// Phủ toàn bộ Phần A và Phần C: ví + chuyển khoản sổ kép, ngân sách + cảnh báo,
// giao dịch định kỳ, nợ/cho vay, mục tiêu tiết kiệm, báo cáo, xuất CSV/PDF,
// sao lưu - phục hồi, đồng bộ offline, quên/đổi mật khẩu, refresh token.
const request = require('supertest');
const createApp = require('../app');
const pool = require('../db');
const dates = require('../utils/dates');
const { tokenFor, setOtp } = require('./helpers');

const app = createApp();
const EMAIL = `itest.${Date.now()}@example.com`;
const PASSWORD = 'matkhau123';

let token = null;
let refreshToken = null;
let userId = null;
let memberUserId = null;
let walletA = null;
let walletB = null;
let categoryExpense = null;
let categoryIncome = null;

const auth = () => ({ Authorization: `Bearer ${token}` });

beforeAll(async () => {
    await pool.query('SELECT 1');
    const { rows } = await pool.query("SELECT category_id, type FROM categories WHERE name = 'Ăn uống' LIMIT 1");
    if (rows.length > 0) categoryExpense = rows[0].category_id;
    const income = await pool.query("SELECT category_id FROM categories WHERE type = 'INCOME' LIMIT 1");
    categoryIncome = income.rows[0].category_id;
});

afterAll(async () => {
    if (userId) await pool.query('DELETE FROM users WHERE user_id = $1', [userId]);
    if (memberUserId) await pool.query('DELETE FROM users WHERE user_id = $1', [memberUserId]);
    // Lưới an toàn: lần chạy bị hủy giữa đường cũng không để lại tài khoản kiểm thử, nếu không thì
    // luật "họ tên chưa từng được dùng" sẽ chặn luôn lần chạy sau.
    await pool.query("DELETE FROM wallet_members WHERE user_id IN (SELECT user_id FROM users WHERE email LIKE 'itest.%')");
    await pool.query("DELETE FROM users WHERE email LIKE 'itest.%'");
    await pool.end();
});

describe('Đăng ký - OTP - đăng nhập', () => {
    test('chặn đăng ký khi họ tên đã được tài khoản khác dùng', async () => {
        const firstEmail = `itest.trungten.${Date.now()}@example.com`;
        const duplicate = await request(app)
            .post('/api/auth/register')
            .send({ email: firstEmail, password: PASSWORD, full_name: 'Tên Đã Dùng Kiểm Thử' });
        expect(duplicate.status).toBe(201);

        const reused = await request(app)
            .post('/api/auth/register')
            .send({
                email: `itest.trungten2.${Date.now()}@example.com`,
                password: PASSWORD,
                full_name: 'Tên Đã Dùng Kiểm Thử'
            });
        expect(reused.status).toBe(409);
        expect(reused.body.message).toContain('Tên này đã được sử dụng');

        // Dọn tài khoản vừa tạo để lần chạy sau tên này lại chưa từng được dùng.
        await pool.query('DELETE FROM users WHERE email = $1', [firstEmail]);
    });

    test('đăng ký gửi OTP và xác nhận được tài khoản', async () => {
        const register = await request(app)
            .post('/api/auth/register')
            .send({ email: EMAIL, password: PASSWORD, full_name: `Kiểm Thử Tích Hợp ${Date.now()}` });
        expect(register.status).toBe(201);
        expect(register.body.channel).toBe('dev');

        // DB chỉ giữ HMAC của mã, không giữ mã thô.
        const stored = await pool.query(
            "SELECT code_hash FROM OtpCodes WHERE email = $1 AND purpose = 'REGISTER' ORDER BY otp_id DESC LIMIT 1",
            [EMAIL]
        );
        expect(stored.rows).toHaveLength(1);
        expect(stored.rows[0].code_hash).toMatch(/^[0-9a-f]{64}$/);

        // Đặt mã đã biết (ghi hash của nó) rồi đi tiếp luồng xác nhận qua API thật.
        const code = await setOtp(EMAIL, 'REGISTER');

        // Sai mã vẫn phải bị từ chối sau khi chuyển sang lưu hash.
        const wrong = await request(app)
            .post('/api/auth/verify-register')
            .send({ email: EMAIL, code: '000000' });
        expect(wrong.status).toBe(400);

        const verify = await request(app)
            .post('/api/auth/verify-register')
            .send({ email: EMAIL, code });
        expect(verify.status).toBe(200);
    });

    test('đăng nhập trả access token, refresh token và ví mặc định', async () => {
        const login = await request(app).post('/api/auth/login').send({ email: EMAIL, password: PASSWORD });
        expect(login.status).toBe(200);
        expect(login.body.token).toBeTruthy();
        expect(login.body.refresh_token).toBeTruthy();
        token = login.body.token;
        refreshToken = login.body.refresh_token;
        userId = login.body.user.user_id;

        const wallets = await request(app).get('/api/wallets').set(auth()).expect(200);
        expect(wallets.body.wallets.length).toBeGreaterThanOrEqual(1);
        walletA = wallets.body.wallets[0].wallet_id;
    });

    test('refresh token đổi được access token mới và token cũ bị thu hồi', async () => {
        const refreshed = await request(app).post('/api/auth/refresh').send({ refresh_token: refreshToken });
        expect(refreshed.status).toBe(200);
        expect(refreshed.body.token).toBeTruthy();

        const reuse = await request(app).post('/api/auth/refresh').send({ refresh_token: refreshToken });
        expect(reuse.status).toBe(401);
        expect(reuse.body.message).toBe('Refresh token đã bị thu hồi');

        refreshToken = refreshed.body.refresh_token;
    });

    test('đổi mật khẩu rồi đăng nhập bằng mật khẩu mới', async () => {
        const change = await request(app)
            .post('/api/auth/change-password')
            .set(auth())
            .send({ current_password: PASSWORD, new_password: 'matkhaumoi456' });
        expect(change.status).toBe(200);

        const relogin = await request(app).post('/api/auth/login').send({ email: EMAIL, password: 'matkhaumoi456' });
        expect(relogin.status).toBe(200);
        token = relogin.body.token;
        refreshToken = relogin.body.refresh_token;
    });

    test('quên mật khẩu gửi OTP và đặt lại mật khẩu được', async () => {
        const forgot = await request(app).post('/api/auth/forgot-password').send({ email: EMAIL });
        expect(forgot.status).toBe(200);

        const code = await setOtp(EMAIL, 'RESET_PASSWORD');

        const reset = await request(app)
            .post('/api/auth/reset-password')
            .send({ email: EMAIL, code, new_password: PASSWORD });
        expect(reset.status).toBe(200);

        const login = await request(app).post('/api/auth/login').send({ email: EMAIL, password: PASSWORD });
        expect(login.status).toBe(200);
        token = login.body.token;
    });
});

describe('Ví và chuyển khoản nội bộ (double-entry)', () => {
    test('tạo ví thứ hai và nạp tiền vào ví', async () => {
        const created = await request(app)
            .post('/api/wallets')
            .set(auth())
            .send({ name: 'Ví ngân hàng', type: 'BANK', opening_balance: 5000000 })
            .expect(201);
        walletB = created.body.wallet.wallet_id;
        expect(created.body.wallet.name).toBe('Ví ngân hàng');

        const income = await request(app)
            .post('/api/transactions')
            .set(auth())
            .send({ category_id: categoryIncome, amount: 3000000, type: 'INCOME', wallet_id: walletA, note: 'Lương tháng' })
            .expect(201);
        expect(income.body.transaction.type).toBe('INCOME');
    });

    test('chuyển khoản sinh bút toán kép cân bằng và phí thành giao dịch riêng', async () => {
        const transfer = await request(app)
            .post('/api/wallets/transfer')
            .set(auth())
            .send({ from_wallet_id: walletA, to_wallet_id: walletB, amount: 1000000, fee: 5000, note: 'Nạp ngân hàng' })
            .expect(201);

        expect(transfer.body.transfer.ledger_balanced).toBe(true);
        expect(transfer.body.fee_transaction_id).toBeTruthy();

        const ledger = await request(app).get(`/api/wallets/${walletA}/ledger`).set(auth()).expect(200);
        expect(ledger.body.balanced).toBe(true);
        expect(ledger.body.unbalanced_transfers).toBe(0);
        expect(ledger.body.entries.length).toBeGreaterThanOrEqual(1);
        expect(ledger.body.net_signed_amount).toBeLessThan(0);

        const toLedger = await request(app).get(`/api/wallets/${walletB}/ledger`).set(auth()).expect(200);
        expect(toLedger.body.net_signed_amount).toBeGreaterThan(0);
    });

    test('không cho chuyển khoản cùng một ví', async () => {
        const res = await request(app)
            .post('/api/wallets/transfer')
            .set(auth())
            .send({ from_wallet_id: walletA, to_wallet_id: walletA, amount: 1000 });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe('Ví nguồn và ví đích phải khác nhau');
    });

    test('xóa ví sẽ xóa lịch sử gắn với ví và hoàn tác chuyển khoản trên ví còn lại', async () => {
        const created = await request(app)
            .post('/api/wallets')
            .set(auth())
            .send({ name: 'Ví cần xóa lịch sử', type: 'CASH', opening_balance: 100000 })
            .expect(201);
        const walletToDelete = created.body.wallet.wallet_id;

        const split = await request(app)
            .post('/api/debts/split-bill')
            .set(auth())
            .send({
                bill_name: 'Hóa đơn thử xóa', total_amount: 10000, mode: 'EQUAL', participants: ['Bạn thử'],
                category_id: categoryExpense, wallet_id: walletToDelete, client_ref: `itest-purge-${Date.now()}`
            })
            .expect(201);
        expect(split.body.loans).toHaveLength(1);

        const manualDebt = await request(app)
            .post('/api/debts')
            .set(auth())
            .send({ counterparty: 'Khoản vay giữ lại', direction: 'BORROWED', principal: 50000 })
            .expect(201);
        await request(app)
            .post(`/api/debts/${manualDebt.body.debt.debt_id}/payments`)
            .set(auth())
            .send({ amount: 5000, wallet_id: walletToDelete })
            .expect(201);

        await request(app)
            .post('/api/wallets/transfer')
            .set(auth())
            .send({ from_wallet_id: walletToDelete, to_wallet_id: walletB, amount: 1000 })
            .expect(201);
        const beforeDelete = await request(app).get('/api/wallets').set(auth()).expect(200);
        const balanceBeforeDelete = beforeDelete.body.wallets.find((item) => item.wallet_id === walletB).balance;

        const deleted = await request(app).delete(`/api/wallets/${walletToDelete}/history`).set(auth()).expect(200);
        expect(deleted.body.deleted.bills).toBe(1);
        expect(deleted.body.deleted.debts).toBe(1);
        expect(deleted.body.deleted.transfers).toBe(1);
        expect(deleted.body.deleted.debt_payments).toBe(1);

        const afterDelete = await request(app).get('/api/wallets').set(auth()).expect(200);
        expect(afterDelete.body.wallets.some((item) => item.wallet_id === walletToDelete)).toBe(false);
        expect(afterDelete.body.wallets.find((item) => item.wallet_id === walletB).balance).toBe(balanceBeforeDelete - 1000);
        const reopenedDebt = await request(app).get(`/api/debts/${manualDebt.body.debt.debt_id}`).set(auth()).expect(200);
        expect(reopenedDebt.body.status).toBe('OPEN');
        expect(reopenedDebt.body.paid_amount).toBe(0);
    });
});

describe('Ngân sách theo danh mục và theo kỳ', () => {
    let budgetId = null;

    test('tạo ngân sách tháng có cảnh báo ở 80%', async () => {
        const created = await request(app)
            .post('/api/budgets')
            .set(auth())
            .send({ category_id: categoryExpense, amount: 200000, period: 'MONTHLY', alert_threshold: 80 })
            .expect(201);
        budgetId = created.body.budget.budget_id;
        expect(created.body.budget.level).toBe('OK');
        expect(created.body.budget.limit).toBe(200000);
        expect(created.body.budget.rollover_in).toBe(0);
    });

    test('chi dưới ngưỡng thì chưa cảnh báo', async () => {
        const res = await request(app)
            .post('/api/transactions')
            .set(auth())
            .send({ category_id: categoryExpense, amount: 100000, type: 'EXPENSE', note: 'Ăn trưa' })
            .expect(201);
        expect(res.body.warnings).toEqual([]);
    });

    test('chi vượt ngân sách thì giao dịch trả về cảnh báo vượt mức', async () => {
        const res = await request(app)
            .post('/api/transactions')
            .set(auth())
            .send({ category_id: categoryExpense, amount: 150000, type: 'EXPENSE', note: 'Liên hoan' })
            .expect(201);

        expect(res.body.warnings).toHaveLength(1);
        expect(res.body.warnings[0].level).toBe('EXCEEDED');
        expect(res.body.warnings[0].budget_id).toBe(budgetId);

        const alerts = await request(app).get('/api/budgets/alerts').set(auth()).expect(200);
        expect(alerts.body.alert_count).toBeGreaterThanOrEqual(1);
        expect(alerts.body.alerts[0].message).toContain('Đã vượt ngân sách');
    });

    test('ngân sách bật rollover cộng phần chưa dùng của kỳ trước', async () => {
        const categories = await request(app).get('/api/categories').set(auth()).expect(200);
        const target = categories.body.find((item) => item.type === 'EXPENSE' && item.category_id !== categoryExpense);

        const created = await request(app)
            .post('/api/budgets')
            .set(auth())
            .send({ category_id: target.category_id, amount: 100000, period: 'MONTHLY', rollover: true, alert_threshold: 80 })
            .expect(201);

        expect(created.body.budget.rollover_in).toBe(100000);
        expect(created.body.budget.limit).toBe(200000);
        expect(created.body.budget.rollover_out).toBe(200000);
        expect(created.body.budget.period_start).toMatch(/^\d{4}-\d{2}-01$/);
    });
});

describe('Giao dịch định kỳ do cron sinh', () => {
    test('tạo lịch hằng ngày và sinh giao dịch tới hạn', async () => {
        // Lấy ngày của server (giờ Việt Nam) để không lệch múi giờ với máy chạy test
        const me = await request(app).get('/api/auth/me').set(auth()).expect(200);
        const start = me.body.server_date;
        const runTo = dates.addDays(start, 2);

        const created = await request(app)
            .post('/api/recurring')
            .set(auth())
            .send({
                category_id: categoryExpense, amount: 25000, type: 'EXPENSE',
                frequency: 'DAILY', interval_count: 1, start_date: start, note: 'Cà phê sáng'
            })
            .expect(201);
        const recurringId = created.body.recurring.recurring_id;
        expect(created.body.recurring.next_run_date).toBe(start);

        const run = await request(app).post('/api/recurring/run').set(auth()).send({ as_of: runTo }).expect(200);
        expect(run.body.generated).toBeGreaterThanOrEqual(3);

        const runs = await request(app).get(`/api/recurring/${recurringId}/runs`).set(auth()).expect(200);
        expect(runs.body.runs.length).toBeGreaterThanOrEqual(3);
        expect(runs.body.runs[0].transaction_id).toBeTruthy();

        const list = await request(app).get('/api/recurring').set(auth()).expect(200);
        expect(list.body.recurring[0].next_run_date).toBe(dates.addDays(start, 3));
    });

    test('chạy lại cron trong cùng ngày không sinh trùng giao dịch', async () => {
        const me = await request(app).get('/api/auth/me').set(auth()).expect(200);
        const before = await request(app).get('/api/transactions?limit=200').set(auth()).expect(200);
        const rerun = await request(app).post('/api/recurring/run').set(auth()).send({ as_of: me.body.server_date }).expect(200);
        expect(rerun.body.generated).toBe(0);
        const after = await request(app).get('/api/transactions?limit=200').set(auth()).expect(200);
        expect(after.body.total).toBe(before.body.total);
    });
});

describe('Nợ - cho vay có lãi suất và kỳ trả', () => {
    let debtId = null;

    test('tạo khoản đi vay 12 tháng lãi 12%/năm', async () => {
        const created = await request(app)
            .post('/api/debts')
            .set(auth())
            .send({
                counterparty: 'Ngân hàng ABC', direction: 'BORROWED', principal: 12000000,
                interest_rate: 12, interest_type: 'SIMPLE', term_months: 12, start_date: '2026-01-01'
            })
            .expect(201);
        debtId = created.body.debt.debt_id;
        expect(created.body.debt.installment_count).toBe(12);
        expect(created.body.debt.total_interest).toBeGreaterThan(0);
    });

    test('lịch trả nợ có đủ 12 kỳ và kỳ đầu đúng số tiền', async () => {
        const res = await request(app).get(`/api/debts/${debtId}/schedule`).set(auth()).expect(200);
        expect(res.body.installments).toHaveLength(12);
        expect(res.body.installments[0].interest).toBeCloseTo(120000, 2);
        expect(res.body.installments[0].due_date).toBe('2026-02-01');
    });

    test('ghi nhận trả nợ tách lãi/gốc và trừ ví', async () => {
        const before = await request(app).get('/api/wallets').set(auth()).expect(200);
        const res = await request(app)
            .post(`/api/debts/${debtId}/payments`)
            .set(auth())
            .send({ amount: 1120000, wallet_id: walletB, paid_at: '2026-02-01' })
            .expect(201);

        expect(res.body.split.interest_part).toBeCloseTo(120000, 2);
        expect(res.body.split.principal_part).toBeCloseTo(1000000, 2);
        expect(res.body.debt.outstanding_principal).toBeCloseTo(11000000, 2);

        const after = await request(app).get('/api/wallets').set(auth()).expect(200);
        const walletBefore = before.body.wallets.find((item) => item.wallet_id === walletB).balance;
        const walletAfter = after.body.wallets.find((item) => item.wallet_id === walletB).balance;
        expect(walletBefore - walletAfter).toBeCloseTo(1120000, 2);
    });

    test('không cho trả vượt số còn lại', async () => {
        const current = await request(app).get(`/api/debts/${debtId}`).set(auth()).expect(200);
        const closeEarly = await request(app)
            .put(`/api/debts/${debtId}`)
            .set(auth())
            .send({ status: 'CLOSED' })
            .expect(409);
        expect(closeEarly.body.message).toContain('thanh toán đủ');
        const overpay = await request(app)
            .post(`/api/debts/${debtId}/payments`)
            .set(auth())
            .send({ amount: current.body.remaining_amount + 1000 })
            .expect(400);
        expect(overpay.body.message).toContain('vượt quá số còn lại');
    });

    test('chỉ đưa khoản vay vào lịch sử sau khi thanh toán đủ cả gốc và lãi', async () => {
        const created = await request(app)
            .post('/api/debts')
            .set(auth())
            .send({ counterparty: 'Khoản trả một lần', direction: 'BORROWED', principal: 1000, interest_rate: 12, term_months: 0 })
            .expect(201);
        const settledId = created.body.debt.debt_id;

        const firstPayment = await request(app)
            .post(`/api/debts/${settledId}/payments`)
            .set(auth())
            .send({ amount: 1000 })
            .expect(201);
        expect(firstPayment.body.debt.status).toBe('OPEN');
        expect(firstPayment.body.debt.remaining_amount).toBe(10);

        const finalPayment = await request(app)
            .post(`/api/debts/${settledId}/payments`)
            .set(auth())
            .send({ amount: 10 })
            .expect(201);
        expect(finalPayment.body.debt.status).toBe('CLOSED');
        expect(finalPayment.body.debt.remaining_amount).toBe(0);

        const active = await request(app).get('/api/debts?status=OPEN&limit=100').set(auth()).expect(200);
        const history = await request(app).get('/api/debts?status=CLOSED&limit=100').set(auth()).expect(200);
        expect(active.body.debts.some((debt) => debt.debt_id === settledId)).toBe(false);
        expect(history.body.debts.some((debt) => debt.debt_id === settledId)).toBe(true);
    });
});

describe('Mục tiêu tiết kiệm gắn ví', () => {
    test('tạo mục tiêu và nạp tiền bằng chuyển khoản ví', async () => {
        const created = await request(app)
            .post('/api/goals')
            .set(auth())
            .send({ name: 'Mua laptop', target_amount: 20000000, wallet_id: walletB, target_date: '2026-12-31' })
            .expect(201);
        const goalId = created.body.goal.goal_id;
        expect(created.body.goal.progress_percent).toBe(0);

        const contribute = await request(app)
            .post(`/api/goals/${goalId}/contributions`)
            .set(auth())
            .send({ amount: 2000000, from_wallet_id: walletA })
            .expect(201);

        expect(contribute.body.transfer).toBeTruthy();
        expect(contribute.body.goal.saved_amount).toBe(2000000);
        expect(contribute.body.goal.progress_percent).toBe(10);
        expect(contribute.body.goal.daily_needed).toBeGreaterThan(0);
    });
});

describe('Báo cáo và lọc phía server', () => {
    test('lọc theo từ khoá, ví và khoảng tiền', async () => {
        const byKeyword = await request(app).get('/api/transactions?q=Liên hoan').set(auth()).expect(200);
        expect(byKeyword.body.transactions.length).toBeGreaterThanOrEqual(1);
        expect(byKeyword.body.transactions[0].note).toContain('Liên hoan');

        const byAmount = await request(app).get('/api/transactions?min_amount=140000&max_amount=160000').set(auth()).expect(200);
        expect(byAmount.body.transactions.length).toBeGreaterThanOrEqual(1);

        const byWallet = await request(app).get(`/api/transactions?wallet_id=${walletA}`).set(auth()).expect(200);
        expect(byWallet.body.transactions.every((item) => item.wallet_id === walletA)).toBe(true);
    });

    test('phân trang trả đúng metadata', async () => {
        const res = await request(app).get('/api/transactions?page=1&limit=2').set(auth()).expect(200);
        expect(res.body.limit).toBe(2);
        expect(res.body.transactions.length).toBeLessThanOrEqual(2);
        expect(res.body.total).toBeGreaterThan(0);
        expect(res.body.total_pages).toBeGreaterThanOrEqual(1);
    });

    test('báo cáo theo danh mục, theo tháng và so sánh kỳ trước', async () => {
        const categories = await request(app).get('/api/reports/categories').set(auth()).expect(200);
        expect(categories.body.items.length).toBeGreaterThan(0);
        expect(categories.body.total_expense).toBeGreaterThan(0);

        const monthly = await request(app).get('/api/reports/monthly').set(auth()).expect(200);
        expect(monthly.body.months.length).toBeGreaterThanOrEqual(1);

        const compare = await request(app).get('/api/reports/compare?period=MONTHLY').set(auth()).expect(200);
        expect(compare.body.current_period.expense).toBeGreaterThan(0);
        expect(compare.body.change).toHaveProperty('expense_percent');
        expect(compare.body.category_changes.length).toBeGreaterThan(0);
    });

    test('top chi tiêu và dự báo cuối tháng', async () => {
        const top = await request(app).get('/api/reports/top-expenses?limit=3').set(auth()).expect(200);
        expect(top.body.top_categories.length).toBeGreaterThan(0);
        expect(top.body.top_transactions.length).toBeGreaterThan(0);

        const forecast = await request(app).get('/api/reports/forecast').set(auth()).expect(200);
        expect(forecast.body.projected_expense).toBeGreaterThanOrEqual(forecast.body.spent_so_far);
        expect(forecast.body.days_in_month).toBeGreaterThanOrEqual(28);
    });

    test('bảng điều khiển tổng hợp đủ số liệu', async () => {
        const res = await request(app).get('/api/reports/dashboard').set(auth()).expect(200);
        expect(res.body.month_totals.expense).toBeGreaterThan(0);
        expect(res.body.wallet_count).toBeGreaterThanOrEqual(2);
        expect(res.body).toHaveProperty('savings_rate');
        expect(res.body).toHaveProperty('debt_totals');
        expect(res.body.projection.projected_expense).toBeGreaterThan(0);
    });
});

describe('Xuất dữ liệu, sao lưu - phục hồi, đồng bộ offline', () => {
    test('xuất CSV giao dịch', async () => {
        const res = await request(app).get('/api/exports/transactions.csv').set(auth()).expect(200);
        expect(res.headers['content-type']).toContain('text/csv');
        expect(res.headers['content-disposition']).toContain('giao-dich-');
        expect(res.text.split('\r\n')[0]).toContain('Ma giao dich');
    });

    test('xuất PDF báo cáo tháng', async () => {
        const res = await request(app)
            .get('/api/exports/monthly.pdf')
            .set(auth())
            .buffer(true)
            .parse((response, callback) => {
                const chunks = [];
                response.on('data', (chunk) => chunks.push(chunk));
                response.on('end', () => callback(null, Buffer.concat(chunks)));
            })
            .expect(200);
        expect(res.headers['content-type']).toContain('application/pdf');
        expect(res.body.slice(0, 5).toString()).toBe('%PDF-');
    });

    test('sao lưu JSON rồi phục hồi: lần đầu phục hồi đủ, lần sau bỏ qua hết', async () => {
        const exported = await request(app).get('/api/backup/export').set(auth()).expect(200);
        expect(exported.headers['content-type']).toContain('application/json');
        const payload = JSON.parse(exported.text);
        expect(payload.counts.transactions).toBeGreaterThan(0);
        expect(payload.counts.wallets).toBeGreaterThanOrEqual(2);
        expect(payload.data.transactions.length).toBe(payload.counts.transactions);

        const first = await request(app).post('/api/backup/restore').set(auth()).send({ payload }).expect(200);
        expect(first.body.applied.transactions).toBe(payload.counts.transactions);

        // Phục hồi lại cùng file: mọi bản ghi đã tồn tại nên không nhân đôi dữ liệu
        const second = await request(app).post('/api/backup/restore').set(auth()).send({ payload }).expect(200);
        expect(second.body.applied.transactions).toBe(0);
        expect(second.body.skipped.transactions).toBeGreaterThan(0);
    });

    test('đồng bộ offline: push idempotent theo client_ref và pull lấy thay đổi', async () => {
        const first = await request(app)
            .post('/api/sync/push')
            .set(auth())
            .send({
                device_id: 'itest-device',
                operations: [{
                    op: 'UPSERT_TRANSACTION',
                    client_ref: 'itest-offline-1',
                    payload: { category_id: categoryExpense, amount: 33000, type: 'EXPENSE', note: 'Ghi khi offline', transaction_date: '2026-02-10' }
                }]
            })
            .expect(200);
        expect(first.body.applied).toBe(1);

        const second = await request(app)
            .post('/api/sync/push')
            .set(auth())
            .send({
                device_id: 'itest-device',
                operations: [{
                    op: 'UPSERT_TRANSACTION',
                    client_ref: 'itest-offline-1',
                    payload: { category_id: categoryExpense, amount: 33000, type: 'EXPENSE', note: 'Ghi khi offline' }
                }]
            })
            .expect(200);
        expect(second.body.applied).toBe(0);
        expect(second.body.skipped).toBe(1);

        const pull = await request(app).get('/api/sync/pull?since=2020-01-01').set(auth()).expect(200);
        expect(pull.body.changed.transactions.length).toBeGreaterThan(0);
        expect(pull.body.categories.length).toBeGreaterThan(0);
    });

    test('đa tiền tệ: đọc tỷ giá và cập nhật tỷ giá', async () => {
        const list = await request(app).get('/api/currencies').set(auth()).expect(200);
        expect(list.body.base_currency).toBe('VND');
        expect(list.body.currencies.length).toBeGreaterThanOrEqual(5);

        const usd = list.body.currencies.find((item) => item.code === 'USD');
        const updated = await request(app)
            .put('/api/currencies/USD')
            .set(auth())
            .send({ rate_to_vnd: usd.rate_to_vnd + 100 })
            .expect(200);
        expect(updated.body.currency.rate_to_vnd).toBe(usd.rate_to_vnd + 100);

        await request(app).put('/api/currencies/USD').set(auth()).send({ rate_to_vnd: usd.rate_to_vnd }).expect(200);
    });

    test('ví chia sẻ gia đình: chia sẻ và thu hồi quyền', async () => {
        const shared = await request(app)
            .post('/api/wallets')
            .set(auth())
            .send({ name: 'Ví gia đình', type: 'CASH' })
            .expect(201);
        const sharedId = shared.body.wallet.wallet_id;

        const missing = await request(app)
            .post(`/api/wallets/${sharedId}/members`)
            .set(auth())
            .send({ email: 'khong.ton.tai@example.com' });
        expect(missing.status).toBe(404);

        const self = await request(app)
            .post(`/api/wallets/${sharedId}/members`)
            .set(auth())
            .send({ email: EMAIL });
        expect(self.status).toBe(400);
        expect(self.body.message).toBe('Bạn đã là chủ ví này');

        const members = await request(app).get(`/api/wallets/${sharedId}/members`).set(auth()).expect(200);
        expect(members.body.members).toHaveLength(1);
        expect(members.body.members[0].role).toBe('OWNER');
    });
});

describe('Token của tài khoản đã bị xoá', () => {
    test('bị coi là không hợp lệ: lưu khoản nợ trả 401 thay vì 500', async () => {
        // Token còn hạn nhưng user_id không còn trong bảng users (tài khoản đã bị xoá):
        // trước đây POST vi phạm khoá ngoại và trả 500, còn GET vẫn trả danh sách rỗng.
        const ghost = `Bearer ${tokenFor(99999999)}`;

        const list = await request(app).get('/api/debts').set('Authorization', ghost);
        expect(list.status).toBe(401);

        const saved = await request(app)
            .post('/api/debts')
            .set('Authorization', ghost)
            .send({
                counterparty: 'Tài khoản đã xoá',
                direction: 'LENT',
                principal: 1000000,
                interest_rate: 12,
                interest_type: 'SIMPLE',
                term_months: 12,
                start_date: dates.todayInVietnam()
            });
        expect(saved.status).toBe(401);
        expect(saved.body.message).toBe('Tài khoản không còn tồn tại, vui lòng đăng nhập lại');
    });
});

describe('Khoản chi bị từ chối hiện cho thành viên', () => {
    // Test này đi qua đăng ký, OTP, đăng nhập, chia sẻ ví, tạo khoản chi, từ chối và đọc lại:
    // hơn chục request tuần tự tới DB từ xa nên cần thời gian dài hơn mức mặc định 20 giây.
    test('chủ ví từ chối thì thành viên đọc được khoản chi bị từ chối', async () => {
        const memberEmail = `itest.member.${Date.now()}@example.com`;
        const memberName = `Thành Viên Kiểm Thử ${Date.now()}`;

        await request(app)
            .post('/api/auth/register')
            .send({ email: memberEmail, password: PASSWORD, full_name: memberName })
            .expect(201);

        const memberCode = await setOtp(memberEmail, 'REGISTER');
        await request(app).post('/api/auth/verify-register').send({ email: memberEmail, code: memberCode }).expect(200);

        const memberLogin = await request(app).post('/api/auth/login').send({ email: memberEmail, password: PASSWORD });
        expect(memberLogin.status).toBe(200);
        const memberToken = memberLogin.body.token;
        const memberId = memberLogin.body.user.user_id;
        memberUserId = memberId;

        // Chủ ví chia sẻ ví rồi đặt ngưỡng duyệt: khoản chi của thành viên phải chờ duyệt.
        await request(app).post(`/api/wallets/${walletA}/members`).set(auth()).send({ email: memberEmail }).expect(200);
        await request(app).put(`/api/wallets/${walletA}/approval-threshold`).set(auth()).send({ amount: 50000 }).expect(200);

        const created = await request(app)
            .post('/api/transactions')
            .set({ Authorization: `Bearer ${memberToken}` })
            .send({ category_id: categoryExpense, amount: 200000, type: 'EXPENSE', wallet_id: walletA, note: 'Chi chờ duyệt' });
        expect(created.status).toBe(202);
        expect(created.body.pending_approval).toBe(true);

        const pending = await request(app).get(`/api/wallets/${walletA}/approvals`).set(auth()).expect(200);
        const mine = pending.body.approvals.find((row) => row.requester_name === memberName);
        expect(mine).toBeTruthy();

        await request(app)
            .post(`/api/wallets/approvals/${mine.approval_id}/review`)
            .set(auth())
            .send({ decision: 'REJECT' })
            .expect(200);

        // Khoản chi bị từ chối không sinh giao dịch, nên danh sách này là nguồn duy nhất để thành viên biết.
        const rejected = await request(app)
            .get(`/api/wallets/${walletA}/approvals/rejected`)
            .set({ Authorization: `Bearer ${memberToken}` })
            .expect(200);
        expect(rejected.body.approvals).toHaveLength(1);
        expect(Number(rejected.body.approvals[0].amount)).toBe(200000);
        expect(rejected.body.approvals[0].note).toBe('Chi chờ duyệt');

        // Người ngoài ví không đọc được danh sách này.
        const outsider = await request(app)
            .get(`/api/wallets/${walletA}/approvals/rejected`)
            .set({ Authorization: `Bearer ${tokenFor(99999999)}` });
        expect(outsider.status).toBe(401);

        // Trả ví về trạng thái cũ để bước dọn dẹp cuối file xoá được tài khoản.
        await request(app).delete(`/api/wallets/${walletA}/members/${memberId}`).set(auth());
        await request(app).put(`/api/wallets/${walletA}/approval-threshold`).set(auth()).send({ amount: 0 });
    }, 90000);
});

describe('Dọn dẹp', () => {
    test('xoá người dùng kiểm thử (cascade dữ liệu liên quan)', async () => {
        await pool.query('DELETE FROM users WHERE user_id = $1', [userId]);
        const left = await pool.query('SELECT COUNT(*)::int AS total FROM users WHERE user_id = $1', [userId]);
        expect(left.rows[0].total).toBe(0);
        userId = null;

        if (memberUserId) {
            await pool.query('DELETE FROM users WHERE user_id = $1', [memberUserId]);
            memberUserId = null;
        }
    });
});
