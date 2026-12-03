// Cấu hình chung cho Jest: chạy ở chế độ test, secret cố định, không gửi email thật.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'jest-secret-cho-bo-test-n118';
process.env.OTP_DEV_MODE = 'true';
process.env.RECURRING_CRON_ENABLED = 'false';
process.env.RATE_LIMIT_MAX = '100000';
process.env.RATE_LIMIT_AUTH_MAX = '100000';
