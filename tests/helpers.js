const jwt = require('jsonwebtoken');

/** Token truy cập hợp lệ dùng cho các test không cần dữ liệu thật. */
function tokenFor(userId = 1, role = 'USER', email = 'test@example.com') {
    return jwt.sign({ user_id: userId, email, role }, process.env.JWT_SECRET, { expiresIn: '1h' });
}

function bearer(userId = 1, role = 'USER') {
    return `Bearer ${tokenFor(userId, role)}`;
}

module.exports = { tokenFor, bearer };
