/** Lỗi có mã HTTP để error middleware trả JSON thống nhất cho app Android. */
class ApiError extends Error {
    constructor(status, message, details) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        if (details) this.details = details;
    }
}

const badRequest = (message, details) => new ApiError(400, message, details);
const unauthorized = (message = 'Thiếu token xác thực') => new ApiError(401, message);
const forbidden = (message = 'Bạn không có quyền truy cập tài nguyên này') => new ApiError(403, message);
const notFound = (message = 'Không tìm thấy dữ liệu') => new ApiError(404, message);
const conflict = (message) => new ApiError(409, message);
const tooMany = (message) => new ApiError(429, message);
const badGateway = (message) => new ApiError(502, message);

module.exports = { ApiError, badRequest, unauthorized, forbidden, notFound, conflict, tooMany, badGateway };
