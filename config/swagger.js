// Tài liệu OpenAPI 3.0 của API "Sổ thu chi NT118" (Express + PostgreSQL).
//
// Cách hoạt động: toàn bộ spec sinh từ ENDPOINTS + REQUEST_BODIES + QUERY_PARAMS dưới đây.
// package.json có swagger-jsdoc nhưng KHÔNG nơi nào require nó — các chú thích @openapi trong
// routes/*.js chỉ là ghi chú cho người đọc, không đi vào tài liệu. Muốn sửa tài liệu thì sửa ở đây.
//
// Vì sao có REQUEST_BODIES: bản đầu chỉ khai method/path/summary nên Swagger UI hiện
// "No parameters" ở mọi endpoint POST/PUT — không có ô nhập nên không thể bấm Execute.
const d = (method, path, summary, tag) => ({ method, path, summary, tag });

const ENDPOINTS = [
    // Xác thực & tài khoản
    d('post', '/api/auth/register', 'Đăng ký tài khoản bằng email, gửi mã OTP', 'Auth'),
    d('post', '/api/auth/verify-register', 'Xác nhận OTP để kích hoạt tài khoản', 'Auth'),
    d('post', '/api/auth/login', 'Đăng nhập, trả access token + refresh token', 'Auth'),
    d('post', '/api/auth/refresh', 'Đổi refresh token lấy access token mới', 'Auth'),
    d('post', '/api/auth/logout', 'Thu hồi refresh token (đăng xuất)', 'Auth'),
    d('post', '/api/auth/forgot-password', 'Quên mật khẩu: gửi OTP đặt lại', 'Auth'),
    d('post', '/api/auth/reset-password', 'Đặt lại mật khẩu bằng OTP', 'Auth'),
    d('post', '/api/auth/change-password', 'Đổi mật khẩu khi đang đăng nhập', 'Auth'),
    d('get', '/api/auth/me', 'Hồ sơ và số dư theo từng loại tiền tệ', 'Auth'),
    d('put', '/api/auth/profile', 'Cập nhật họ tên, tiền tệ mặc định, ngưỡng cảnh báo', 'Auth'),
    d('get', '/api/auth/sessions', 'Danh sách phiên đăng nhập', 'Auth'),

    // Danh mục & giao dịch
    d('get', '/api/categories', 'Danh sách danh mục thu/chi', 'Danh mục'),
    d('post', '/api/categories', 'Thêm danh mục', 'Danh mục'),
    d('put', '/api/categories/{id}', 'Sửa danh mục', 'Danh mục'),
    d('delete', '/api/categories/{id}', 'Xoá danh mục', 'Danh mục'),
    d('get', '/api/transactions', 'Danh sách giao dịch: lọc, tìm kiếm, phân trang phía server', 'Giao dịch'),
    d('get', '/api/transactions/{id}', 'Chi tiết một giao dịch', 'Giao dịch'),
    d('post', '/api/transactions', 'Thêm giao dịch (tự cập nhật số dư ví)', 'Giao dịch'),
    d('put', '/api/transactions/{id}', 'Sửa giao dịch', 'Giao dịch'),
    d('delete', '/api/transactions/{id}', 'Xoá mềm giao dịch và hoàn số dư', 'Giao dịch'),

    // Ví
    d('get', '/api/wallets', 'Danh sách ví (kể cả ví được chia sẻ)', 'Ví & tài khoản'),
    d('post', '/api/wallets', 'Tạo ví mới', 'Ví & tài khoản'),
    d('get', '/api/wallets/{id}', 'Chi tiết ví', 'Ví & tài khoản'),
    d('put', '/api/wallets/{id}', 'Cập nhật ví', 'Ví & tài khoản'),
    d('delete', '/api/wallets/{id}', 'Lưu trữ ví', 'Ví & tài khoản'),
    d('delete', '/api/wallets/{id}/history', 'Xoá ví và toàn bộ lịch sử gắn với ví', 'Ví & tài khoản'),
    d('post', '/api/wallets/transfer', 'Chuyển khoản nội bộ giữa hai ví (ghi sổ kép)', 'Ví & tài khoản'),
    d('get', '/api/wallets/transfers', 'Lịch sử chuyển khoản nội bộ', 'Ví & tài khoản'),
    d('get', '/api/wallets/{id}/ledger', 'Sổ cái bút toán kép của ví', 'Ví & tài khoản'),
    d('post', '/api/wallets/{id}/reconcile', 'Đối chiếu số dư thực tế, sinh bút toán điều chỉnh', 'Ví & tài khoản'),
    d('get', '/api/wallets/{id}/activity', 'Nhật ký hoạt động của ví', 'Ví & tài khoản'),
    d('get', '/api/wallets/{id}/members', 'Thành viên được chia sẻ ví', 'Ví chia sẻ gia đình'),
    d('post', '/api/wallets/{id}/members', 'Chia sẻ ví cho thành viên theo email', 'Ví chia sẻ gia đình'),
    d('delete', '/api/wallets/{id}/members/{memberId}', 'Thu hồi quyền chia sẻ ví', 'Ví chia sẻ gia đình'),
    d('get', '/api/wallets/{id}/approvals', 'Khoản chi đang chờ chủ ví duyệt', 'Duyệt khoản chi'),
    d('get', '/api/wallets/{id}/approvals/rejected', 'Khoản chi đã bị chủ ví từ chối (thành viên đọc được)', 'Duyệt khoản chi'),
    d('post', '/api/wallets/approvals/{approvalId}/review', 'Duyệt hoặc từ chối một khoản chi đang chờ', 'Duyệt khoản chi'),
    d('put', '/api/wallets/{id}/approval-threshold', 'Đặt ngưỡng chi phải chờ duyệt (0 = tắt)', 'Duyệt khoản chi'),

    // Ngân sách
    d('get', '/api/budgets', 'Ngân sách kèm tiến độ, cảnh báo >= ngưỡng, rollover', 'Ngân sách'),
    d('get', '/api/budgets/alerts', 'Các ngân sách đang cảnh báo', 'Ngân sách'),
    d('get', '/api/budgets/envelopes', 'Ngân sách chuyển tiếp cộng dồn nhiều kỳ', 'Ngân sách'),
    d('post', '/api/budgets', 'Tạo ngân sách theo danh mục và kỳ', 'Ngân sách'),
    d('put', '/api/budgets/{id}', 'Cập nhật ngân sách', 'Ngân sách'),
    d('delete', '/api/budgets/{id}', 'Xoá ngân sách', 'Ngân sách'),

    // Giao dịch định kỳ
    d('get', '/api/recurring', 'Danh sách giao dịch định kỳ', 'Định kỳ'),
    d('post', '/api/recurring', 'Tạo giao dịch định kỳ', 'Định kỳ'),
    d('put', '/api/recurring/{id}', 'Cập nhật giao dịch định kỳ', 'Định kỳ'),
    d('delete', '/api/recurring/{id}', 'Xoá giao dịch định kỳ', 'Định kỳ'),
    d('post', '/api/recurring/run', 'Sinh ngay các giao dịch tới hạn (cron cũng chạy hằng ngày)', 'Định kỳ'),
    d('get', '/api/recurring/{id}/runs', 'Lịch sử các lần sinh giao dịch định kỳ', 'Định kỳ'),

    // Nợ - cho vay
    d('get', '/api/debts', 'Danh sách khoản nợ/cho vay kèm lãi và tiến độ', 'Nợ - cho vay'),
    d('post', '/api/debts', 'Tạo khoản nợ/cho vay có lãi suất', 'Nợ - cho vay'),
    d('post', '/api/debts/split-bill', 'Chia hoá đơn: tạo khoản chi của mình + nợ cho từng người', 'Nợ - cho vay'),
    d('get', '/api/debts/{id}', 'Chi tiết khoản nợ', 'Nợ - cho vay'),
    d('put', '/api/debts/{id}', 'Cập nhật khoản nợ', 'Nợ - cho vay'),
    d('delete', '/api/debts/{id}', 'Xoá khoản nợ', 'Nợ - cho vay'),
    d('get', '/api/debts/{id}/schedule', 'Lịch trả nợ theo kỳ', 'Nợ - cho vay'),
    d('post', '/api/debts/{id}/payments', 'Ghi nhận trả nợ (tách lãi/gốc)', 'Nợ - cho vay'),

    // Mục tiêu tiết kiệm
    d('get', '/api/goals', 'Danh sách mục tiêu tiết kiệm kèm tiến độ', 'Mục tiêu'),
    d('post', '/api/goals', 'Tạo mục tiêu tiết kiệm gắn ví', 'Mục tiêu'),
    d('get', '/api/goals/{id}', 'Chi tiết mục tiêu', 'Mục tiêu'),
    d('put', '/api/goals/{id}', 'Cập nhật mục tiêu', 'Mục tiêu'),
    d('delete', '/api/goals/{id}', 'Xoá mục tiêu', 'Mục tiêu'),
    d('post', '/api/goals/{id}/contributions', 'Nạp tiền vào mục tiêu', 'Mục tiêu'),

    // Báo cáo
    d('get', '/api/reports/categories', 'Báo cáo theo danh mục', 'Báo cáo'),
    d('get', '/api/reports/monthly', 'Báo cáo theo tháng', 'Báo cáo'),
    d('get', '/api/reports/compare', 'So sánh kỳ này với kỳ liền trước', 'Báo cáo'),
    d('get', '/api/reports/top-expenses', 'Top khoản chi lớn nhất', 'Báo cáo'),
    d('get', '/api/reports/forecast', 'Dự báo chi tiêu cuối tháng', 'Báo cáo'),
    d('get', '/api/reports/cashflow', 'Dòng tiền theo ngày', 'Báo cáo'),
    d('get', '/api/reports/dashboard', 'Bảng điều khiển tổng hợp', 'Báo cáo'),
    d('get', '/api/stats/overview', 'Thống kê tổng quan (dạng dữ liệu cũ)', 'Báo cáo'),
    d('get', '/api/stats/dashboard', 'Bảng điều khiển qua nhóm stats', 'Báo cáo'),
    d('get', '/api/insights', 'Gợi ý tài chính theo luật (tiết kiệm, xu hướng, cảnh báo, dự báo)', 'Báo cáo'),

    // Dữ liệu: xuất, sao lưu, đồng bộ, tiền tệ
    d('get', '/api/exports/transactions.csv', 'Xuất giao dịch đã lọc ra CSV', 'Dữ liệu'),
    d('get', '/api/exports/categories.csv', 'Xuất báo cáo danh mục ra CSV', 'Dữ liệu'),
    d('get', '/api/exports/monthly.pdf', 'Xuất báo cáo tháng ra PDF', 'Dữ liệu'),
    d('get', '/api/backup/export', 'Tải file JSON sao lưu toàn bộ dữ liệu', 'Dữ liệu'),
    d('post', '/api/backup/restore', 'Phục hồi dữ liệu từ file sao lưu', 'Dữ liệu'),
    d('get', '/api/sync/pull', 'Lấy thay đổi từ server kể từ mốc thời gian', 'Đồng bộ offline'),
    d('post', '/api/sync/push', 'Đẩy thao tác đã làm khi offline lên server', 'Đồng bộ offline'),
    d('get', '/api/currencies', 'Danh sách tiền tệ và tỷ giá', 'Đa tiền tệ'),
    d('put', '/api/currencies/{code}', 'Cập nhật tỷ giá', 'Đa tiền tệ'),

    // Phản hồi người dùng & hệ thống
    d('post', '/api/feedback', 'Người dùng gửi đánh giá ứng dụng hoặc báo lỗi', 'Phản hồi'),
    d('get', '/health', 'Kiểm tra server còn sống', 'Hệ thống')
];

/** Schema dùng lại ở nhiều chỗ (khai trong components.schemas). */
const SCHEMAS = {
    Error: {
        type: 'object',
        description: 'Lỗi trả về thống nhất: 400 dữ liệu vào, 401 token, 403 quyền, 404 không thấy, 429 hạn mức',
        properties: {
            message: { type: 'string', example: 'Dữ liệu vào không hợp lệ' },
            details: { type: 'array', items: { type: 'string' }, example: ['Email là bắt buộc'] }
        }
    },
    CategoryInput: {
        type: 'object',
        required: ['name', 'type'],
        properties: {
            name: { type: 'string', maxLength: 60, example: 'Ăn uống' },
            type: { type: 'string', enum: ['INCOME', 'EXPENSE'], example: 'EXPENSE' }
        }
    },
    WalletInput: {
        type: 'object',
        required: ['name'],
        properties: {
            name: { type: 'string', maxLength: 80, example: 'Ví tiền mặt' },
            type: { type: 'string', enum: ['CASH', 'BANK', 'EWALLET', 'CREDIT', 'SAVINGS', 'OTHER'], example: 'CASH' },
            currency: { type: 'string', example: 'VND' },
            opening_balance: { type: 'number', example: 1000000 }
        }
    },
    TransactionInput: {
        type: 'object',
        required: ['category_id', 'amount', 'type'],
        properties: {
            category_id: { type: 'integer', example: 2 },
            amount: { type: 'number', exclusiveMinimum: 0, example: 50000 },
            type: { type: 'string', enum: ['INCOME', 'EXPENSE'], example: 'EXPENSE' },
            transaction_date: { type: 'string', format: 'date', example: '2026-12-13' },
            wallet_id: { type: 'integer', example: 40 },
            currency: { type: 'string', example: 'VND' },
            note: { type: 'string', maxLength: 255, example: 'Ăn trưa' },
            client_ref: { type: 'string', maxLength: 64, description: 'Khoá chống trùng khi đồng bộ offline' }
        }
    }
};

/** Thân request của từng endpoint có dữ liệu vào; khoá là "<method> <path>". */
const REQUEST_BODIES = {
    // ---------- Xác thực ----------
    'post /api/auth/register': {
        type: 'object',
        required: ['email', 'full_name', 'password'],
        properties: {
            email: { type: 'string', format: 'email', example: 'nguoidung@example.com' },
            full_name: { type: 'string', minLength: 2, maxLength: 120, example: 'Nguyễn Văn A' },
            password: { type: 'string', format: 'password', minLength: 8, maxLength: 100, example: 'matkhau123' }
        }
    },
    'post /api/auth/verify-register': {
        type: 'object',
        required: ['email', 'code'],
        properties: {
            email: { type: 'string', format: 'email', example: 'nguoidung@example.com' },
            code: { type: 'string', minLength: 6, maxLength: 6, example: '123456' }
        }
    },
    'post /api/auth/login': {
        type: 'object',
        required: ['email', 'password'],
        properties: {
            email: { type: 'string', format: 'email', example: 'nguoidung@example.com' },
            password: { type: 'string', format: 'password', example: 'matkhau123' }
        }
    },
    'post /api/auth/refresh': {
        type: 'object',
        required: ['refresh_token'],
        properties: { refresh_token: { type: 'string', description: 'Refresh token nhận được khi đăng nhập' } }
    },
    'post /api/auth/logout': {
        type: 'object',
        properties: { refresh_token: { type: 'string', description: 'Bỏ trống để thu hồi mọi phiên của tài khoản' } }
    },
    'post /api/auth/forgot-password': {
        type: 'object',
        required: ['email'],
        properties: { email: { type: 'string', format: 'email', example: 'nguoidung@example.com' } }
    },
    'post /api/auth/reset-password': {
        type: 'object',
        required: ['email', 'code', 'new_password'],
        properties: {
            email: { type: 'string', format: 'email' },
            code: { type: 'string', example: '123456' },
            new_password: { type: 'string', format: 'password', minLength: 8, maxLength: 100 }
        }
    },
    'post /api/auth/change-password': {
        type: 'object',
        required: ['current_password', 'new_password'],
        properties: {
            current_password: { type: 'string', format: 'password' },
            new_password: { type: 'string', format: 'password', minLength: 8, maxLength: 100 }
        }
    },
    'put /api/auth/profile': {
        type: 'object',
        properties: {
            full_name: { type: 'string', minLength: 2, maxLength: 120 },
            default_currency: { type: 'string', example: 'VND' },
            alert_threshold: { type: 'integer', minimum: 1, maximum: 100, description: 'Phần trăm ngân sách bắt đầu cảnh báo' }
        }
    },

    // ---------- Danh mục ----------
    'post /api/categories': { $ref: '#/components/schemas/CategoryInput' },
    'put /api/categories/{id}': { $ref: '#/components/schemas/CategoryInput' },

    // ---------- Giao dịch ----------
    'post /api/transactions': { $ref: '#/components/schemas/TransactionInput' },
    'put /api/transactions/{id}': {
        type: 'object',
        properties: {
            amount: { type: 'number', exclusiveMinimum: 0 },
            type: { type: 'string', enum: ['INCOME', 'EXPENSE'] },
            transaction_date: { type: 'string', format: 'date' },
            currency: { type: 'string' },
            note: { type: 'string', maxLength: 255 }
        }
    },

    // ---------- Ví ----------
    'post /api/wallets': { $ref: '#/components/schemas/WalletInput' },
    'put /api/wallets/{id}': {
        type: 'object',
        properties: {
            name: { type: 'string', maxLength: 80 },
            type: { type: 'string', enum: ['CASH', 'BANK', 'EWALLET', 'CREDIT', 'SAVINGS', 'OTHER'] },
            currency: { type: 'string' },
            is_archived: { type: 'boolean', description: 'true = lưu trữ ví (giữ lịch sử)' }
        }
    },
    'post /api/wallets/transfer': {
        type: 'object',
        required: ['from_wallet_id', 'to_wallet_id', 'amount'],
        properties: {
            from_wallet_id: { type: 'integer', example: 40 },
            to_wallet_id: { type: 'integer', example: 42 },
            amount: { type: 'number', exclusiveMinimum: 0, example: 500000 },
            fee: { type: 'number', minimum: 0, example: 0 },
            transfer_date: { type: 'string', format: 'date' },
            note: { type: 'string', maxLength: 255 },
            client_ref: { type: 'string', maxLength: 64 }
        }
    },
    'post /api/wallets/{id}/reconcile': {
        type: 'object',
        required: ['actual_balance'],
        properties: {
            actual_balance: { type: 'number', description: 'Số dư đếm được thực tế', example: 1250000 },
            transaction_date: { type: 'string', format: 'date' },
            note: { type: 'string', maxLength: 255 },
            dry_run: { type: 'boolean', description: 'true = chỉ xem trước, không ghi bút toán', example: true }
        }
    },
    'post /api/wallets/{id}/members': {
        type: 'object',
        required: ['email'],
        properties: { email: { type: 'string', format: 'email', description: 'Email tài khoản đã đăng ký', example: 'thanhvien@example.com' } }
    },
    'post /api/wallets/approvals/{approvalId}/review': {
        type: 'object',
        required: ['decision'],
        properties: {
            decision: { type: 'string', enum: ['APPROVE', 'REJECT'], example: 'APPROVE' }
        }
    },
    'put /api/wallets/{id}/approval-threshold': {
        type: 'object',
        required: ['amount'],
        properties: {
            amount: { type: 'number', minimum: 0, description: '0 = tắt chế độ duyệt khoản chi', example: 500000 }
        }
    },

    // ---------- Ngân sách ----------
    'post /api/budgets': {
        type: 'object',
        required: ['category_id', 'amount'],
        properties: {
            category_id: { type: 'integer', example: 2 },
            amount: { type: 'number', exclusiveMinimum: 0, example: 3000000 },
            period: { type: 'string', enum: ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'], example: 'MONTHLY' },
            start_date: { type: 'string', format: 'date' },
            alert_threshold: { type: 'integer', minimum: 1, maximum: 100, example: 80 },
            rollover: { type: 'boolean', description: 'Cộng dồn phần chưa dùng sang kỳ sau' },
            wallet_id: { type: 'integer' },
            currency: { type: 'string' }
        }
    },
    'put /api/budgets/{id}': {
        type: 'object',
        properties: {
            amount: { type: 'number', exclusiveMinimum: 0 },
            period: { type: 'string', enum: ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'] },
            alert_threshold: { type: 'integer', minimum: 1, maximum: 100 },
            rollover: { type: 'boolean' },
            is_active: { type: 'boolean' },
            start_date: { type: 'string', format: 'date' }
        }
    },

    // ---------- Giao dịch định kỳ ----------
    'post /api/recurring': {
        type: 'object',
        required: ['category_id', 'amount', 'type'],
        properties: {
            category_id: { type: 'integer' },
            amount: { type: 'number', exclusiveMinimum: 0 },
            type: { type: 'string', enum: ['INCOME', 'EXPENSE'] },
            frequency: { type: 'string', enum: ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'], example: 'MONTHLY' },
            interval_count: { type: 'integer', minimum: 1, maximum: 60, description: 'Lặp mỗi bao nhiêu đơn vị tần suất' },
            start_date: { type: 'string', format: 'date' },
            end_date: { type: 'string', format: 'date' },
            wallet_id: { type: 'integer' },
            note: { type: 'string', maxLength: 255 }
        }
    },
    'put /api/recurring/{id}': {
        type: 'object',
        properties: {
            amount: { type: 'number', exclusiveMinimum: 0 },
            frequency: { type: 'string', enum: ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'] },
            interval_count: { type: 'integer', minimum: 1, maximum: 60 },
            is_active: { type: 'boolean' },
            end_date: { type: 'string', format: 'date' }
        }
    },
    'post /api/recurring/run': {
        type: 'object',
        properties: {
            as_of: { type: 'string', format: 'date', description: 'Bỏ trống = hôm nay; dùng để demo cron' }
        }
    },

    // ---------- Nợ - cho vay ----------
    'post /api/debts': {
        type: 'object',
        required: ['counterparty', 'direction', 'principal'],
        properties: {
            counterparty: { type: 'string', maxLength: 120, example: 'Nguyễn Văn B' },
            direction: { type: 'string', enum: ['LENT', 'BORROWED'], description: 'LENT = cho vay, BORROWED = đi vay', example: 'LENT' },
            principal: { type: 'number', exclusiveMinimum: 0, example: 5000000 },
            interest_rate: { type: 'number', minimum: 0, maximum: 200, description: 'Phần trăm mỗi năm', example: 12 },
            interest_type: { type: 'string', enum: ['SIMPLE', 'COMPOUND'] },
            term_months: { type: 'integer', minimum: 0, maximum: 600, example: 12 },
            start_date: { type: 'string', format: 'date' },
            due_date: { type: 'string', format: 'date' },
            currency: { type: 'string' },
            note: { type: 'string', maxLength: 255 }
        }
    },
    'put /api/debts/{id}': {
        type: 'object',
        properties: {
            counterparty: { type: 'string', maxLength: 120 },
            status: { type: 'string', enum: ['OPEN', 'CLOSED'] },
            principal: { type: 'number', exclusiveMinimum: 0 },
            interest_rate: { type: 'number', minimum: 0 },
            interest_type: { type: 'string', enum: ['SIMPLE', 'COMPOUND'] },
            term_months: { type: 'integer', minimum: 0, maximum: 600 },
            due_date: { type: 'string', format: 'date' }
        }
    },
    'post /api/debts/{id}/payments': {
        type: 'object',
        required: ['amount'],
        properties: {
            amount: { type: 'number', exclusiveMinimum: 0, example: 500000 },
            wallet_id: { type: 'integer', description: 'Ví bị trừ tiền khi trả nợ' },
            paid_at: { type: 'string', format: 'date' },
            note: { type: 'string', maxLength: 255 }
        }
    },
    'post /api/debts/split-bill': {
        type: 'object',
        required: ['bill_name', 'total_amount', 'mode', 'participants', 'category_id', 'client_ref'],
        properties: {
            bill_name: { type: 'string', maxLength: 120, example: 'Ăn tối nhóm' },
            total_amount: { type: 'number', exclusiveMinimum: 0, example: 600000 },
            mode: { type: 'string', enum: ['EQUAL', 'ITEMS'], description: 'EQUAL = chia đều, ITEMS = theo món từng người' },
            payer: { type: 'string', maxLength: 120, description: 'Người đứng ra trả tiền' },
            participants: {
                type: 'array',
                description: 'EQUAL: [{name, amount?}] — ITEMS: [{name, amount}]',
                items: {
                    type: 'object',
                    properties: {
                        name: { type: 'string', example: 'Trần Thị C' },
                        amount: { type: 'number', description: 'Bỏ trống khi chia đều' }
                    }
                },
                example: [{ name: 'Trần Thị C' }, { name: 'Lê Văn D' }]
            },
            category_id: { type: 'integer', minimum: 1 },
            wallet_id: { type: 'integer', minimum: 1 },
            transaction_date: { type: 'string', format: 'date' },
            client_ref: { type: 'string', maxLength: 64, description: 'Bắt buộc: khoá chống tạo trùng khi gửi lại' }
        }
    },

    // ---------- Mục tiêu tiết kiệm ----------
    'post /api/goals': {
        type: 'object',
        required: ['name', 'target_amount'],
        properties: {
            name: { type: 'string', maxLength: 80, example: 'Mua laptop' },
            target_amount: { type: 'number', exclusiveMinimum: 0, example: 20000000 },
            wallet_id: { type: 'integer' },
            target_date: { type: 'string', format: 'date' },
            currency: { type: 'string' }
        }
    },
    'put /api/goals/{id}': {
        type: 'object',
        properties: {
            name: { type: 'string', maxLength: 80 },
            target_amount: { type: 'number', exclusiveMinimum: 0 },
            wallet_id: { type: 'integer' },
            target_date: { type: 'string', format: 'date' },
            status: { type: 'string', enum: ['ACTIVE', 'DONE', 'CANCELLED'] }
        }
    },
    'post /api/goals/{id}/contributions': {
        type: 'object',
        required: ['amount'],
        properties: {
            amount: { type: 'number', exclusiveMinimum: 0, example: 1000000 },
            from_wallet_id: { type: 'integer', description: 'Có ví nguồn thì tiền được chuyển khỏi ví đó' },
            contributed_at: { type: 'string', format: 'date' },
            client_ref: { type: 'string', maxLength: 64 }
        }
    },

    // ---------- Tiền tệ ----------
    'put /api/currencies/{code}': {
        type: 'object',
        required: ['rate_to_vnd'],
        properties: {
            rate_to_vnd: { type: 'number', exclusiveMinimum: 0, description: '1 đơn vị tiền tệ = bao nhiêu VND', example: 25400 }
        }
    },

    // ---------- Sao lưu, đồng bộ, phản hồi ----------
    'post /api/backup/restore': {
        type: 'object',
        description: 'Gửi chính nội dung file sao lưu, hoặc bọc trong trường payload',
        properties: {
            payload: { type: 'object', description: 'Nội dung file JSON tải từ /api/backup/export' },
            mode: { type: 'string', enum: ['merge'], default: 'merge', description: 'merge = bỏ qua bản ghi đã có' }
        }
    },
    'post /api/sync/push': {
        type: 'object',
        required: ['operations'],
        properties: {
            device_id: { type: 'string', description: 'Mã thiết bị, dùng để ghi nhật ký đồng bộ' },
            since: { type: 'string', format: 'date-time', description: 'Mốc để trả về phần thay đổi kèm theo' },
            operations: {
                type: 'array',
                maxItems: 200,
                description: 'Tối đa 200 thao tác mỗi lần; gửi lại cùng client_ref không tạo dữ liệu trùng',
                items: {
                    type: 'object',
                    required: ['op'],
                    properties: {
                        op: { type: 'string', enum: ['UPSERT_TRANSACTION', 'DELETE_TRANSACTION', 'UPSERT_WALLET'] },
                        client_ref: { type: 'string', maxLength: 64 },
                        payload: { type: 'object', description: 'Dữ liệu của thao tác, ví dụ transaction_id khi xoá' }
                    }
                },
                example: [
                    {
                        op: 'UPSERT_TRANSACTION',
                        client_ref: 'offline-2026-12-13-001',
                        payload: { category_id: 2, amount: 45000, type: 'EXPENSE', wallet_id: 40, note: 'Cà phê' }
                    }
                ]
            }
        }
    },
    'post /api/feedback': {
        type: 'object',
        required: ['type', 'content'],
        properties: {
            type: { type: 'string', enum: ['RATING', 'BUG', 'OTHER'], example: 'RATING' },
            content: { type: 'string', minLength: 3, maxLength: 2000, example: 'Ứng dụng dễ dùng, biểu đồ rõ ràng.' },
            rating: { type: 'integer', minimum: 1, maximum: 5, description: 'Chỉ dùng khi type = RATING', example: 5 },
            title: { type: 'string', maxLength: 120 },
            app_version: { type: 'string', maxLength: 40 },
            device_info: { type: 'string', maxLength: 160 }
        }
    }
};

/** Tham số query của các endpoint lọc/tìm kiếm; khoá là "<method> <path>". */
const p = (name, schema, description) => ({ name, in: 'query', required: false, schema, description });

const DATE_RANGE_QUERY = [
    p('from', { type: 'string', format: 'date' }, 'Từ ngày (YYYY-MM-DD)'),
    p('to', { type: 'string', format: 'date' }, 'Đến ngày (YYYY-MM-DD)'),
    p('month', { type: 'string' }, 'Cả tháng theo dạng YYYY-MM; thay cho from/to'),
    p('type', { type: 'string', enum: ['INCOME', 'EXPENSE'] }, 'Chỉ lấy thu hoặc chi'),
    p('limit', { type: 'integer', minimum: 1, maximum: 50 }, 'Số dòng tối đa')
];

const QUERY_PARAMS = {
    'get /api/transactions': [
        p('page', { type: 'integer', minimum: 1 }, 'Trang, bắt đầu từ 1'),
        p('limit', { type: 'integer', minimum: 1, maximum: 200 }, 'Số dòng mỗi trang (tối đa 200)'),
        p('type', { type: 'string', enum: ['INCOME', 'EXPENSE'] }, 'Lọc theo loại giao dịch'),
        p('category_id', { type: 'integer' }, 'Lọc theo danh mục'),
        p('wallet_id', { type: 'integer' }, 'Lọc theo ví'),
        p('from', { type: 'string', format: 'date' }, 'Từ ngày'),
        p('to', { type: 'string', format: 'date' }, 'Đến ngày'),
        p('min_amount', { type: 'number', minimum: 0 }, 'Số tiền nhỏ nhất'),
        p('max_amount', { type: 'number', minimum: 0 }, 'Số tiền lớn nhất'),
        p('q', { type: 'string' }, 'Tìm theo ghi chú, danh mục, ví hoặc tên thành viên'),
        p('sort', { type: 'string', enum: ['date', 'amount', 'created', 'category'] }, 'Cột sắp xếp'),
        p('order', { type: 'string', enum: ['asc', 'desc'] }, 'Thứ tự sắp xếp')
    ],
    'get /api/wallets': [p('include_archived', { type: 'string', enum: ['true', 'false'] }, 'true = lấy cả ví đã lưu trữ')],
    'get /api/budgets/envelopes': [
        p('month', { type: 'string' }, 'Tháng neo theo dạng YYYY-MM'),
        p('periods', { type: 'integer', minimum: 1, maximum: 12 }, 'Số kỳ cộng dồn')
    ],
    'get /api/sync/pull': [p('since', { type: 'string', format: 'date' }, 'Mốc thời gian, bỏ trống = lấy từ đầu')],
    'get /api/insights': [p('month', { type: 'string' }, 'Tháng phân tích theo dạng YYYY-MM')],
    'get /api/exports/transactions.csv': DATE_RANGE_QUERY,
    'get /api/reports/categories': DATE_RANGE_QUERY,
    'get /api/reports/monthly': DATE_RANGE_QUERY,
    'get /api/reports/top-expenses': DATE_RANGE_QUERY,
    'get /api/reports/forecast': DATE_RANGE_QUERY,
    'get /api/reports/cashflow': DATE_RANGE_QUERY,
    'get /api/reports/dashboard': DATE_RANGE_QUERY,
    'get /api/reports/compare': DATE_RANGE_QUERY.concat([
        p('period', { type: 'string', enum: ['WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY'] }, 'Kỳ so sánh')
    ])
};

/** Kiểu của tham số đường dẫn theo tên; mặc định là số nguyên (các bảng đều dùng khoá số). */
const PATH_PARAM_TYPES = {
    code: { type: 'string', description: 'Mã tiền tệ, ví dụ VND, USD' }
};

/** Sinh tham số cho các {placeholder} trong path để Swagger UI hiện ô nhập. */
function pathParameters(path) {
    return (path.match(/\{[^}]+\}/g) || []).map((raw) => {
        const name = raw.slice(1, -1);
        const custom = PATH_PARAM_TYPES[name];
        return {
            name,
            in: 'path',
            required: true,
            schema: custom ? { type: custom.type } : { type: 'integer', minimum: 1 },
            description: custom ? custom.description : 'Khoá số của bản ghi'
        };
    });
}

/** Sinh tài liệu OpenAPI từ danh sách endpoint ở trên. */
function buildSwaggerSpec() {
    const paths = {};
    ENDPOINTS.forEach((endpoint) => {
        paths[endpoint.path] = paths[endpoint.path] || {};
        const secured = !['/api/auth/register', '/api/auth/verify-register', '/api/auth/login',
            '/api/auth/refresh', '/api/auth/forgot-password', '/api/auth/reset-password', '/health'].includes(endpoint.path);

        const key = `${endpoint.method} ${endpoint.path}`;
        const parameters = pathParameters(endpoint.path).concat(QUERY_PARAMS[key] || []);
        const body = REQUEST_BODIES[key];

        paths[endpoint.path][endpoint.method] = {
            tags: [endpoint.tag],
            summary: endpoint.summary,
            security: secured ? [{ bearerAuth: [] }] : [],
            ...(parameters.length > 0 ? { parameters } : {}),
            ...(body ? { requestBody: { required: true, content: { 'application/json': { schema: body } } } } : {}),
            responses: {
                200: { description: 'Thành công' },
                400: { description: 'Dữ liệu vào không hợp lệ', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
                401: { description: 'Thiếu hoặc sai token', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
                429: { description: 'Vượt giới hạn số lần gọi API', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } }
            }
        };
    });

    return {
        openapi: '3.0.0',
        info: {
            title: 'NT118 Expense Manager API',
            version: '2.0.0',
            description: 'API quản lý thu chi cá nhân (Express + PostgreSQL) cho app Android Java. '
                + 'Bảo mật: helmet, rate-limit, JWT access token + refresh token, validate dữ liệu vào.'
        },
        // URL tương đối: Swagger UI gọi đúng host đang phục vụ trang /api-docs. Trước đây hardcode
        // http://localhost:<port> nên mở trên Render mà bấm "Try it out" là gọi vào máy đang xem.
        servers: [{ url: '/' }],
        components: {
            securitySchemes: {
                bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
            },
            schemas: SCHEMAS
        },
        paths
    };
}

module.exports = { buildSwaggerSpec, ENDPOINTS, REQUEST_BODIES, QUERY_PARAMS };
