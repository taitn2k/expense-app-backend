const pool = require('../db');

/** Loại phản hồi người dùng gửi từ màn hình "Phản hồi & báo lỗi" của app. */
const TYPES = ['RATING', 'BUG', 'OTHER'];

const RATING_MIN = 1;
const RATING_MAX = 5;

function mapFeedback(row) {
    return {
        ...row,
        feedback_id: Number(row.feedback_id),
        user_id: row.user_id === null ? null : Number(row.user_id),
        rating: row.rating === null ? null : Number(row.rating)
    };
}

/** Số sao chỉ có ý nghĩa với đánh giá: rỗng hoặc ngoài 1..5 thì lưu NULL. */
function normalizeRating(value) {
    if (value === undefined || value === null || value === '') return null;
    const rating = Number(value);
    return Number.isInteger(rating) && rating >= RATING_MIN && rating <= RATING_MAX ? rating : null;
}

/**
 * Lưu một phản hồi của người dùng. Email được chụp lại tại thời điểm gửi để phản hồi vẫn
 * đọc được sau khi tài khoản bị xoá (khi đó user_id thành NULL).
 */
async function create(user, data) {
    const { rows } = await pool.query(
        `INSERT INTO feedback (user_id, email, type, rating, title, content, app_version, device_info)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING feedback_id, user_id, email, type, rating, title, content,
                   app_version, device_info, status, created_at`,
        [
            user.user_id,
            user.email || null,
            String(data.type).toUpperCase(),
            normalizeRating(data.rating),
            data.title || null,
            data.content,
            data.app_version || null,
            data.device_info || null
        ]
    );

    return { message: 'Cảm ơn bạn đã gửi phản hồi', feedback: mapFeedback(rows[0]) };
}

module.exports = { create, TYPES, RATING_MIN, RATING_MAX };
