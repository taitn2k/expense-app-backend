const feedbackService = require('../services/feedbackService');

/** POST /api/feedback - người dùng gửi đánh giá hoặc báo lỗi lên server */
async function store(req, res) {
    res.status(201).json(await feedbackService.create(req.user, req.body));
}

module.exports = { store };
