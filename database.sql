-- Schema cơ sở dữ liệu "Sổ thu chi" (đồ án NT118)
-- Chạy file này TRƯỚC để tạo bảng, sau đó chạy seed.sql để có danh mục mặc định.
-- Lưu ý: file này KHÔNG xoá dữ liệu, có thể chạy lại nhiều lần:
--   mọi câu lệnh đều dạng IF NOT EXISTS / ADD COLUMN IF NOT EXISTS / ON CONFLICT DO NOTHING.
CREATE TABLE IF NOT EXISTS users (
    user_id SERIAL PRIMARY KEY,
    username VARCHAR(100) UNIQUE,
    email VARCHAR(120) UNIQUE NOT NULL,
    password_hash TEXT,
    full_name VARCHAR(120) NOT NULL,
    role VARCHAR(20) DEFAULT 'USER',
    balance NUMERIC(14, 2) DEFAULT 0,
    is_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS OtpCodes (
    otp_id SERIAL PRIMARY KEY,
    email VARCHAR(120) NOT NULL,
    -- Chỉ lưu HMAC-SHA256 của mã (kèm pepper trong config), không lưu mã thô: đọc được bảng này
    -- cũng không chiếm được tài khoản.
    code_hash VARCHAR(64),
    -- Cột cũ giữ lại nhưng không dùng nữa, xem chú thích ở phần ALTER bên dưới.
    code VARCHAR(6) DEFAULT '',
    expires_at TIMESTAMP NOT NULL,
    used BOOLEAN DEFAULT FALSE,
    attempts INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
    category_id SERIAL PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    type VARCHAR(20) NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS transactions (
    transaction_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    category_id INT NOT NULL REFERENCES categories(category_id) ON DELETE RESTRICT,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    type VARCHAR(20) NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
    note VARCHAR(255),
    transaction_date DATE NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =====================================================================
-- PHẦN A: ví - ngân sách - giao dịch định kỳ - nợ/cho vay - mục tiêu tiết kiệm
-- =====================================================================

-- Đa tiền tệ: bảng tỷ giá quy đổi về VND (đơn vị gốc của ứng dụng)
CREATE TABLE IF NOT EXISTS currencies (
    code VARCHAR(3) PRIMARY KEY,
    name VARCHAR(60) NOT NULL,
    symbol VARCHAR(8) NOT NULL,
    rate_to_vnd NUMERIC(18, 6) NOT NULL DEFAULT 1 CHECK (rate_to_vnd > 0),
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO currencies (code, name, symbol, rate_to_vnd) VALUES
    ('VND', 'Việt Nam Đồng', '₫', 1),
    ('USD', 'Đô la Mỹ', '$', 25400),
    ('EUR', 'Euro', '€', 27500),
    ('JPY', 'Yên Nhật', '¥', 165),
    ('KRW', 'Won Hàn Quốc', '₩', 18.5)
ON CONFLICT (code) DO NOTHING;

-- Cột bổ sung cho users (bổ sung cho database đã tạo trước đó)
ALTER TABLE users ADD COLUMN IF NOT EXISTS default_currency VARCHAR(3) NOT NULL DEFAULT 'VND';
ALTER TABLE users ADD COLUMN IF NOT EXISTS alert_threshold INT NOT NULL DEFAULT 80;
ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

-- Ví / tài khoản: mỗi người dùng có nhiều ví, ví có thể chia sẻ cho thành viên gia đình
CREATE TABLE IF NOT EXISTS wallets (
    wallet_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    name VARCHAR(80) NOT NULL,
    type VARCHAR(20) NOT NULL DEFAULT 'CASH'
        CHECK (type IN ('CASH', 'BANK', 'EWALLET', 'CREDIT', 'SAVINGS', 'OTHER')),
    currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    balance NUMERIC(15, 2) NOT NULL DEFAULT 0,
    is_shared BOOLEAN NOT NULL DEFAULT FALSE,
    approval_threshold NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (approval_threshold >= 0),
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    note VARCHAR(255),
    -- client_ref: khoá chống trùng khi app Android đồng bộ lại lúc có mạng (offline-first)
    client_ref VARCHAR(64),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS approval_threshold NUMERIC(15, 2) NOT NULL DEFAULT 0;
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS client_ref VARCHAR(64);
CREATE UNIQUE INDEX IF NOT EXISTS uq_wallets_client_ref ON wallets (user_id, client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_wallets_user_id ON wallets (user_id);

-- Thành viên được chia sẻ ví (ví gia đình)
CREATE TABLE IF NOT EXISTS wallet_members (
    wallet_id INT NOT NULL REFERENCES wallets(wallet_id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    role VARCHAR(10) NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('OWNER', 'MEMBER')),
    joined_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (wallet_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_wallet_members_user ON wallet_members (user_id);

-- Cột bổ sung cho transactions: ví, tiền tệ, khoá chống trùng, xoá mềm để đồng bộ offline
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS wallet_id INT REFERENCES wallets(wallet_id) ON DELETE SET NULL;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS currency VARCHAR(3) NOT NULL DEFAULT 'VND';
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS client_ref VARCHAR(64);
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS transfer_id INT;

-- Lưu lần chia hóa đơn để bảo vệ tính lặp khi mạng gửi lại yêu cầu.
CREATE TABLE IF NOT EXISTS bill_splits (
    bill_split_id BIGSERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    wallet_id INT REFERENCES wallets(wallet_id) ON DELETE SET NULL,
    transaction_id INT REFERENCES transactions(transaction_id) ON DELETE SET NULL,
    bill_name VARCHAR(120) NOT NULL,
    total_amount NUMERIC(15, 2) NOT NULL CHECK (total_amount > 0),
    my_share NUMERIC(15, 2) NOT NULL CHECK (my_share >= 0 AND my_share <= total_amount),
    mode VARCHAR(8) NOT NULL CHECK (mode IN ('EQUAL', 'ITEMS')),
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    client_ref VARCHAR(64) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (user_id, client_ref)
);

-- Nhật ký thao tác trên ví và yêu cầu duyệt khoản chi lớn trong ví chia sẻ.
CREATE TABLE IF NOT EXISTS wallet_activity (
    activity_id BIGSERIAL PRIMARY KEY,
    wallet_id INT NOT NULL REFERENCES wallets(wallet_id) ON DELETE CASCADE,
    actor_user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    transaction_id INT REFERENCES transactions(transaction_id) ON DELETE SET NULL,
    action VARCHAR(32) NOT NULL,
    details JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_wallet_activity_wallet_created
    ON wallet_activity (wallet_id, created_at DESC);

CREATE TABLE IF NOT EXISTS expense_approval_requests (
    approval_id BIGSERIAL PRIMARY KEY,
    wallet_id INT NOT NULL REFERENCES wallets(wallet_id) ON DELETE CASCADE,
    requested_by INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    category_id INT NOT NULL REFERENCES categories(category_id) ON DELETE RESTRICT,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    note VARCHAR(255) NOT NULL DEFAULT '',
    transaction_date DATE NOT NULL,
    currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    client_ref VARCHAR(64),
    status VARCHAR(12) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reviewed_by INT REFERENCES users(user_id) ON DELETE SET NULL,
    reviewed_at TIMESTAMP,
    transaction_id INT REFERENCES transactions(transaction_id) ON DELETE SET NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_expense_approval_client_ref
    ON expense_approval_requests (requested_by, client_ref) WHERE client_ref IS NOT NULL;

-- Ghi nhận người tạo các giao dịch đã có trước khi bật nhật ký.
INSERT INTO wallet_activity (wallet_id, actor_user_id, transaction_id, action, details, created_at)
SELECT t.wallet_id, t.user_id, t.transaction_id, 'TRANSACTION_CREATED',
       jsonb_build_object('amount', t.amount, 'type', t.type, 'note', t.note), t.created_at
FROM transactions t
WHERE t.wallet_id IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM wallet_activity a
      WHERE a.transaction_id = t.transaction_id AND a.action = 'TRANSACTION_CREATED'
  );
CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_client_ref ON transactions (user_id, client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transactions_wallet_id ON transactions (wallet_id);
CREATE INDEX IF NOT EXISTS idx_transactions_deleted_at ON transactions (deleted_at);

-- Chuyển khoản nội bộ giữa hai ví
CREATE TABLE IF NOT EXISTS transfers (
    transfer_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    from_wallet_id INT NOT NULL REFERENCES wallets(wallet_id) ON DELETE RESTRICT,
    to_wallet_id INT NOT NULL REFERENCES wallets(wallet_id) ON DELETE RESTRICT,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    fee NUMERIC(15, 2) NOT NULL DEFAULT 0 CHECK (fee >= 0),
    from_currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    to_currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    exchange_rate NUMERIC(18, 6) NOT NULL DEFAULT 1 CHECK (exchange_rate > 0),
    note VARCHAR(255),
    transfer_date DATE NOT NULL,
    client_ref VARCHAR(64),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CHECK (from_wallet_id <> to_wallet_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_transfers_client_ref ON transfers (user_id, client_ref) WHERE client_ref IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_transfers_user_id ON transfers (user_id);

-- Bút toán kép (double-entry): mỗi chuyển khoản sinh 1 bút toán Nợ (DEBIT) và 1 bút toán Có (CREDIT),
-- tổng hai vế luôn bằng nhau (service kiểm tra trước khi COMMIT).
CREATE TABLE IF NOT EXISTS ledger_entries (
    entry_id SERIAL PRIMARY KEY,
    transfer_id INT NOT NULL REFERENCES transfers(transfer_id) ON DELETE CASCADE,
    wallet_id INT NOT NULL REFERENCES wallets(wallet_id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    direction VARCHAR(6) NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    signed_amount NUMERIC(18, 6) NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CHECK ((direction = 'DEBIT' AND signed_amount < 0) OR (direction = 'CREDIT' AND signed_amount > 0))
);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_transfer ON ledger_entries (transfer_id);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_wallet ON ledger_entries (wallet_id);

-- Ngân sách theo danh mục và theo kỳ, có cảnh báo và rollover
CREATE TABLE IF NOT EXISTS budgets (
    budget_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    wallet_id INT REFERENCES wallets(wallet_id) ON DELETE CASCADE,
    category_id INT NOT NULL REFERENCES categories(category_id) ON DELETE CASCADE,
    period VARCHAR(10) NOT NULL DEFAULT 'MONTHLY' CHECK (period IN ('WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY')),
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    start_date DATE NOT NULL,
    alert_threshold INT NOT NULL DEFAULT 80 CHECK (alert_threshold BETWEEN 1 AND 100),
    rollover BOOLEAN NOT NULL DEFAULT FALSE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_budgets_scope
    ON budgets (user_id, category_id, period, start_date);

-- Giao dịch định kỳ (cron tự sinh giao dịch)
CREATE TABLE IF NOT EXISTS recurring_transactions (
    recurring_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    wallet_id INT REFERENCES wallets(wallet_id) ON DELETE SET NULL,
    category_id INT NOT NULL REFERENCES categories(category_id) ON DELETE CASCADE,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    type VARCHAR(20) NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
    frequency VARCHAR(10) NOT NULL DEFAULT 'MONTHLY' CHECK (frequency IN ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY')),
    interval_count INT NOT NULL DEFAULT 1 CHECK (interval_count BETWEEN 1 AND 60),
    note VARCHAR(255),
    currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    start_date DATE NOT NULL,
    end_date DATE,
    next_run_date DATE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_run_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_recurring_due ON recurring_transactions (next_run_date) WHERE is_active;

-- Nhật ký mỗi lần cron sinh giao dịch (UNIQUE để chạy lại không sinh trùng)
CREATE TABLE IF NOT EXISTS recurring_runs (
    run_id SERIAL PRIMARY KEY,
    recurring_id INT NOT NULL REFERENCES recurring_transactions(recurring_id) ON DELETE CASCADE,
    run_date DATE NOT NULL,
    transaction_id INT REFERENCES transactions(transaction_id) ON DELETE SET NULL,
    status VARCHAR(12) NOT NULL DEFAULT 'DONE' CHECK (status IN ('DONE', 'SKIPPED', 'FAILED')),
    message VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (recurring_id, run_date)
);

-- Nợ - cho vay có lãi suất và kỳ trả
CREATE TABLE IF NOT EXISTS debts (
    debt_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    counterparty VARCHAR(120) NOT NULL,
    direction VARCHAR(10) NOT NULL CHECK (direction IN ('LENT', 'BORROWED')),
    principal NUMERIC(15, 2) NOT NULL CHECK (principal > 0),
    interest_rate NUMERIC(6, 3) NOT NULL DEFAULT 0 CHECK (interest_rate >= 0),
    interest_type VARCHAR(10) NOT NULL DEFAULT 'SIMPLE' CHECK (interest_type IN ('SIMPLE', 'COMPOUND')),
    term_months INT NOT NULL DEFAULT 0 CHECK (term_months BETWEEN 0 AND 600),
    currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    start_date DATE NOT NULL,
    due_date DATE,
    status VARCHAR(10) NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'CLOSED')),
    note VARCHAR(255),
    bill_split_id BIGINT REFERENCES bill_splits(bill_split_id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE debts ADD COLUMN IF NOT EXISTS bill_split_id BIGINT REFERENCES bill_splits(bill_split_id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_debts_user_id ON debts (user_id);
CREATE INDEX IF NOT EXISTS idx_debts_bill_split_id ON debts (bill_split_id) WHERE bill_split_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS debt_payments (
    payment_id SERIAL PRIMARY KEY,
    debt_id INT NOT NULL REFERENCES debts(debt_id) ON DELETE CASCADE,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    principal_part NUMERIC(15, 2) NOT NULL DEFAULT 0,
    interest_part NUMERIC(15, 2) NOT NULL DEFAULT 0,
    wallet_id INT REFERENCES wallets(wallet_id) ON DELETE SET NULL,
    paid_at DATE NOT NULL,
    note VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_debt_payments_debt ON debt_payments (debt_id);

-- Mục tiêu tiết kiệm gắn với ví
CREATE TABLE IF NOT EXISTS savings_goals (
    goal_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    wallet_id INT REFERENCES wallets(wallet_id) ON DELETE SET NULL,
    name VARCHAR(80) NOT NULL,
    target_amount NUMERIC(15, 2) NOT NULL CHECK (target_amount > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'VND',
    target_date DATE,
    status VARCHAR(10) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'DONE', 'CANCELLED')),
    note VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_goals_user_id ON savings_goals (user_id);

CREATE TABLE IF NOT EXISTS goal_contributions (
    contribution_id SERIAL PRIMARY KEY,
    goal_id INT NOT NULL REFERENCES savings_goals(goal_id) ON DELETE CASCADE,
    amount NUMERIC(15, 2) NOT NULL CHECK (amount > 0),
    wallet_id INT REFERENCES wallets(wallet_id) ON DELETE SET NULL,
    transaction_id INT REFERENCES transactions(transaction_id) ON DELETE SET NULL,
    contributed_at DATE NOT NULL DEFAULT CURRENT_DATE,
    note VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_goal_contributions_goal ON goal_contributions (goal_id);

-- =====================================================================
-- PHẦN C: bảo mật - phiên đăng nhập - đồng bộ offline
-- =====================================================================

-- Refresh token (lưu hash, không lưu token thô)
CREATE TABLE IF NOT EXISTS refresh_tokens (
    token_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL UNIQUE,
    expires_at TIMESTAMP NOT NULL,
    revoked BOOLEAN NOT NULL DEFAULT FALSE,
    replaced_by VARCHAR(128),
    user_agent VARCHAR(255),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user ON refresh_tokens (user_id);

-- Cột đếm số lần nhập sai OTP (bổ sung cho database đã tạo trước đó)
ALTER TABLE OtpCodes ADD COLUMN IF NOT EXISTS attempts INT NOT NULL DEFAULT 0;
-- Mục đích của mã OTP: REGISTER (đăng ký) hoặc RESET_PASSWORD (quên mật khẩu)
ALTER TABLE OtpCodes ADD COLUMN IF NOT EXISTS purpose VARCHAR(20) NOT NULL DEFAULT 'REGISTER';
-- OTP chuyển từ lưu mã thô sang lưu hash (bổ sung cho database đã tạo trước đó)
ALTER TABLE OtpCodes ADD COLUMN IF NOT EXISTS code_hash VARCHAR(64);
-- Cột mã thô nay không dùng nữa: bỏ NOT NULL và cho mặc định rỗng để bản backend CŨ đang chạy trên
-- hosting vẫn ghi được nếu migration chạy trước khi deploy bản mới (không làm hỏng chức năng đăng ký).
-- Sau khi bản mới đã chạy ổn định, có thể xoá hẳn cột bằng:  ALTER TABLE OtpCodes DROP COLUMN code;
ALTER TABLE OtpCodes ALTER COLUMN code DROP NOT NULL;
ALTER TABLE OtpCodes ALTER COLUMN code SET DEFAULT '';

-- Index cho các truy vấn nóng của ứng dụng
CREATE INDEX IF NOT EXISTS idx_transactions_user_id ON transactions (user_id);
CREATE INDEX IF NOT EXISTS idx_transactions_transaction_date ON transactions (transaction_date);
CREATE INDEX IF NOT EXISTS idx_otpcodes_email ON OtpCodes (email);
CREATE INDEX IF NOT EXISTS idx_otpcodes_email_purpose ON OtpCodes (email, purpose);

-- =====================================================================
-- PHẦN D: phản hồi người dùng (đánh giá ứng dụng và báo lỗi gửi từ app)
-- =====================================================================

-- Phản hồi người dùng: user_id để NULL khi tài khoản bị xoá nhưng email và nội dung vẫn giữ lại
-- để chủ dự án đọc được phản hồi cũ.
CREATE TABLE IF NOT EXISTS feedback (
    feedback_id BIGSERIAL PRIMARY KEY,
    user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    email VARCHAR(120),
    type VARCHAR(20) NOT NULL CHECK (type IN ('RATING', 'BUG', 'OTHER')),
    rating INT CHECK (rating IS NULL OR (rating BETWEEN 1 AND 5)),
    title VARCHAR(120),
    content TEXT NOT NULL,
    app_version VARCHAR(40),
    device_info VARCHAR(160),
    status VARCHAR(20) NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'READ', 'DONE')),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_feedback_created_at ON feedback (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_feedback_user_id ON feedback (user_id);
