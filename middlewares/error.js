/** Route không khớp: trả JSON thống nhất, không trả HTML. */
function notFoundHandler(req, res) {
    res.status(404).json({ message: 'Không tìm thấy API' });
}

// Error middleware: mọi lỗi (kể cả lỗi từ route async) đều trả JSON thống nhất,
// không trả HTML và không lộ chi tiết nội bộ ra ngoài.
function errorHandler(err, req, res, next) {
    if (!config_isSilent(err)) {
        console.error('API ERROR:', err.message || err);
    }
    if (res.headersSent) {
        return next(err);
    }
    const status = Number(err.status || err.statusCode) || 500;
    const body = {
        message: status >= 500
            ? 'Lỗi hệ thống, vui lòng thử lại sau'
            : (err.message || 'Yêu cầu không hợp lệ')
    };
    if (Array.isArray(err.details)) body.errors = err.details;
    return res.status(status).json(body);
}

function config_isSilent(err) {
    const status = Number(err.status || err.statusCode) || 500;
    return status < 500;
}

module.exports = { notFoundHandler, errorHandler };
