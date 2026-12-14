// Tài liệu OpenAPI 3.0 của API "Sổ thu chi NT118".
// Danh sách endpoint được khai báo ngắn gọn ở đây để Swagger UI luôn khớp với routes/index.js.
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
    d('post', '/api/wallets/transfer', 'Chuyển khoản nội bộ giữa hai ví (ghi sổ kép)', 'Ví & tài khoản'),
    d('get', '/api/wallets/transfers', 'Lịch sử chuyển khoản nội bộ', 'Ví & tài khoản'),
    d('get', '/api/wallets/{id}/ledger', 'Sổ cái bút toán kép của ví', 'Ví & tài khoản'),
    d('get', '/api/wallets/{id}/members', 'Thành viên được chia sẻ ví', 'Ví chia sẻ gia đình'),
    d('post', '/api/wallets/{id}/members', 'Chia sẻ ví cho thành viên theo email', 'Ví chia sẻ gia đình'),
    d('delete', '/api/wallets/{id}/members/{memberId}', 'Thu hồi quyền chia sẻ ví', 'Ví chia sẻ gia đình'),

    // Ngân sách
    d('get', '/api/budgets', 'Ngân sách kèm tiến độ, cảnh báo >= ngưỡng, rollover', 'Ngân sách'),
    d('get', '/api/budgets/alerts', 'Các ngân sách đang cảnh báo', 'Ngân sách'),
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
    d('get', '/health', 'Kiểm tra server còn sống', 'Hệ thống')
];

/** Sinh tài liệu OpenAPI từ danh sách endpoint ở trên. */
function buildSwaggerSpec() {
    const paths = {};
    ENDPOINTS.forEach((endpoint) => {
        paths[endpoint.path] = paths[endpoint.path] || {};
        const secured = !['/api/auth/register', '/api/auth/verify-register', '/api/auth/login',
            '/api/auth/refresh', '/api/auth/forgot-password', '/api/auth/reset-password', '/health'].includes(endpoint.path);
        paths[endpoint.path][endpoint.method] = {
            tags: [endpoint.tag],
            summary: endpoint.summary,
            security: secured ? [{ bearerAuth: [] }] : [],
            responses: {
                200: { description: 'Thành công' },
                400: { description: 'Dữ liệu vào không hợp lệ' },
                401: { description: 'Thiếu hoặc sai token' },
                429: { description: 'Vượt giới hạn số lần gọi API' }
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
            }
        },
        paths
    };
}

module.exports = { buildSwaggerSpec, ENDPOINTS };
