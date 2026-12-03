const nodemailer = require('nodemailer');
const config = require('../config');

const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
        user: config.smtp.user,
        pass: config.smtp.pass
    }
});

if (config.otpDevMode) {
    console.warn('CHẾ ĐỘ DEV OTP: mã OTP sẽ in ra console server, không gửi email. Đặt OTP_DEV_MODE=false và điền SMTP thật để gửi mail.');
}

const SUBJECTS = {
    REGISTER: 'Mã OTP xác nhận đăng ký Sổ Thu Chi',
    RESET_PASSWORD: 'Mã OTP đặt lại mật khẩu Sổ Thu Chi'
};

const INTROS = {
    REGISTER: 'mã OTP xác nhận đăng ký của bạn là',
    RESET_PASSWORD: 'mã OTP đặt lại mật khẩu của bạn là'
};

/**
 * Gửi mã OTP cho người dùng.
 * @param {'REGISTER'|'RESET_PASSWORD'} purpose
 * @returns {Promise<'dev'|'email'>} kênh đã dùng, để route trả thông báo đúng cho app.
 */
async function deliverOtp(email, fullName, code, purpose = 'REGISTER') {
    if (config.otpDevMode) {
        console.log(`[OTP-DEV] ${email} -> ${code} (${purpose}, hết hạn sau ${config.otp.ttlMinutes} phút)`);
        return 'dev';
    }
    await transporter.sendMail({
        from: `"Sổ Thu Chi NT118" <${config.smtp.user}>`,
        to: email,
        subject: SUBJECTS[purpose] || SUBJECTS.REGISTER,
        text: `Chào ${fullName}, ${INTROS[purpose] || INTROS.REGISTER}: ${code}. Mã có hiệu lực trong ${config.otp.ttlMinutes} phút.`
    });
    return 'email';
}

module.exports = { deliverOtp, transporter };
