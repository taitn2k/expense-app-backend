const authService = require('../services/authService');

/** POST /api/auth/register */
async function register(req, res) {
    const result = await authService.register({
        email: req.body.email,
        fullName: req.body.full_name,
        password: req.body.password
    });
    res.status(201).json({ message: result.message, channel: result.channel });
}

/** POST /api/auth/verify-register */
async function verifyRegister(req, res) {
    res.json(await authService.verifyRegister({ email: req.body.email, code: req.body.code }));
}

/** POST /api/auth/login */
async function login(req, res) {
    res.json(await authService.login({
        email: req.body.email,
        password: req.body.password,
        userAgent: req.headers['user-agent']
    }));
}

/** POST /api/auth/refresh */
async function refresh(req, res) {
    res.json(await authService.refresh({ refreshToken: req.body.refresh_token, userAgent: req.headers['user-agent'] }));
}

/** POST /api/auth/logout */
async function logout(req, res) {
    res.json(await authService.logout({ refreshToken: req.body ? req.body.refresh_token : null, userId: req.user.user_id }));
}

/** POST /api/auth/forgot-password */
async function forgotPassword(req, res) {
    res.json(await authService.forgotPassword({ email: req.body.email }));
}

/** POST /api/auth/reset-password */
async function resetPassword(req, res) {
    res.json(await authService.resetPassword({
        email: req.body.email,
        code: req.body.code,
        newPassword: req.body.new_password
    }));
}

/** POST /api/auth/change-password */
async function changePassword(req, res) {
    res.json(await authService.changePassword({
        userId: req.user.user_id,
        currentPassword: req.body.current_password,
        newPassword: req.body.new_password
    }));
}

/** GET /api/auth/me */
async function me(req, res) {
    res.json(await authService.profile(req.user.user_id));
}

/** PUT /api/auth/profile */
async function updateProfile(req, res) {
    res.json(await authService.updateProfile({
        userId: req.user.user_id,
        fullName: req.body.full_name,
        defaultCurrency: req.body.default_currency,
        alertThreshold: req.body.alert_threshold
    }));
}

/** GET /api/auth/sessions */
async function sessions(req, res) {
    res.json(await authService.listSessions(req.user.user_id, req.query));
}

module.exports = {
    register,
    verifyRegister,
    login,
    refresh,
    logout,
    forgotPassword,
    resetPassword,
    changePassword,
    me,
    updateProfile,
    sessions
};
