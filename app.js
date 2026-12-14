const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const swaggerUi = require('swagger-ui-express');
const config = require('./config');
const routes = require('./routes');
const { apiLimiter } = require('./middlewares/rateLimit');
const { notFoundHandler, errorHandler } = require('./middlewares/error');

/**
 * Tạo Express app (không listen) để vừa chạy server vừa dùng trong test supertest.
 */
function createApp() {
    const app = express();

    app.disable('x-powered-by');
    // Chạy sau proxy của hosting: lấy IP thật từ X-Forwarded-For để rate-limit theo từng client
    if (config.trustProxy) app.set('trust proxy', config.trustProxy);
    // helmet: đặt các header bảo mật; CSP tắt vì Swagger UI cần tải tài nguyên ngoài
    app.use(helmet({
        contentSecurityPolicy: false,
        crossOriginResourcePolicy: { policy: 'cross-origin' }
    }));
    app.use(cors());
    // Giới hạn kích thước body: file phục hồi sao lưu có thể lớn
    app.use(express.json({ limit: '10mb' }));
    app.use(apiLimiter);

    /** @openapi /health: kiểm tra server còn sống */
    app.get('/health', (req, res) => {
        res.json({
            status: 'ok',
            service: 'So Thu Chi NT118 API',
            env: config.env,
            time: new Date().toISOString()
        });
    });

    // Trang /api-docs chỉ mở ngoài production (hoặc khi bật rõ bằng SWAGGER_ENABLED=true):
    // ở production nó liệt kê miễn phí toàn bộ endpoint cho người lạ.
    if (config.swagger.enabled) {
        const { buildSwaggerSpec } = require('./config/swagger');
        app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(buildSwaggerSpec()));
    }
    // Trang quản trị (web-admin) cho đồ án: một file HTML tự chứa ở public/index.html,
    // dùng chính REST API bên dưới nên không cần endpoint riêng.
    app.use('/admin', express.static(path.join(__dirname, 'public')));

    app.use('/api', routes);

    app.use(notFoundHandler);
    app.use(errorHandler);

    return app;
}

module.exports = createApp;
module.exports.createApp = createApp;
