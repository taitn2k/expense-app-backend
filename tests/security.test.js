const config = require('../config');
const { isSwaggerEnabled } = require('../config');
const { userKeyGenerator } = require('../middlewares/rateLimit');
const { buildSwaggerSpec } = require('../config/swagger');

describe('Hạn mức theo tài khoản (thay vì theo IP)', () => {
    test('mỗi tài khoản có khoá riêng', () => {
        expect(userKeyGenerator({ user: { user_id: 7 }, ip: '203.0.113.9' })).toBe('u:7');
        expect(userKeyGenerator({ user: { user_id: 8 }, ip: '203.0.113.9' })).toBe('u:8');
    });

    test('cùng tài khoản ở hai IP khác nhau vẫn chung một hạn mức', () => {
        expect(userKeyGenerator({ user: { user_id: 7 }, ip: '198.51.100.4' }))
            .toBe(userKeyGenerator({ user: { user_id: 7 }, ip: '203.0.113.9' }));
    });

    test('hai tài khoản sau cùng một IP không bị gộp hạn mức', () => {
        expect(userKeyGenerator({ user: { user_id: 7 }, ip: '203.0.113.9' }))
            .not.toBe(userKeyGenerator({ user: { user_id: 8 }, ip: '203.0.113.9' }));
    });

    test('không có tài khoản thì quy về IP đã chuẩn hoá', () => {
        expect(userKeyGenerator({ ip: '203.0.113.9' })).toBe('ip:203.0.113.9');
    });
});

describe('Trang /api-docs chỉ mở ngoài production', () => {
    test('production: tắt mặc định, chỉ mở khi bật rõ SWAGGER_ENABLED', () => {
        expect(isSwaggerEnabled(undefined, true)).toBe(false);
        expect(isSwaggerEnabled('', true)).toBe(false);
        expect(isSwaggerEnabled('false', true)).toBe(false);
        expect(isSwaggerEnabled('true', true)).toBe(true);
    });

    test('ngoài production: mở sẵn cho việc phát triển', () => {
        expect(isSwaggerEnabled(undefined, false)).toBe(true);
    });

    test('giá trị đang dùng trong config là boolean', () => {
        expect(typeof config.swagger.enabled).toBe('boolean');
    });
});

/**
 * URL servers từng bị hardcode `http://localhost:<port>` nên trang /api-docs mở trên production vẫn
 * gọi vào máy đang xem: bấm "Try it out" là lỗi mạng. URL tương đối để Swagger UI dùng chính host
 * đang phục vụ trang, đúng cho cả localhost lẫn Render.
 */
describe('Swagger UI gọi đúng host đang phục vụ trang', () => {
    test('URL server là tương đối và không còn localhost', () => {
        const spec = buildSwaggerSpec();
        expect(spec.servers).toHaveLength(1);
        expect(spec.servers[0].url).toBe('/');
        expect(JSON.stringify(spec)).not.toContain('localhost');
    });
});

/**
 * Bản đầu chỉ khai method/path/summary nên Swagger UI hiện "No parameters" ở mọi endpoint POST/PUT:
 * không có ô nhập nên không bấm Execute được. Mọi endpoint có dữ liệu vào phải khai requestBody, và
 * mọi {placeholder} trong path phải có tham số để Swagger hiện ô nhập.
 */
describe('Swagger UI có ô nhập cho mọi endpoint có dữ liệu vào', () => {
    const spec = buildSwaggerSpec();
    const operations = [];
    Object.keys(spec.paths).forEach((path) => {
        Object.keys(spec.paths[path]).forEach((method) => {
            operations.push({ method, path, op: spec.paths[path][method] });
        });
    });

    test('mọi endpoint POST/PUT đều khai requestBody', () => {
        const missing = operations
            .filter((o) => o.method === 'post' || o.method === 'put')
            .filter((o) => !o.op.requestBody)
            .map((o) => `${o.method} ${o.path}`);
        expect(missing).toEqual([]);
    });

    test('requestBody của đăng nhập yêu cầu đúng email và mật khẩu', () => {
        const schema = spec.paths['/api/auth/login'].post.requestBody.content['application/json'].schema;
        expect(schema.required).toEqual(expect.arrayContaining(['email', 'password']));
    });

    test('mọi {placeholder} trong path đều có tham số đường dẫn tương ứng', () => {
        operations.forEach((o) => {
            const names = (o.path.match(/\{[^}]+\}/g) || []).map((raw) => raw.slice(1, -1));
            const declared = (o.op.parameters || []).filter((x) => x.in === 'path').map((x) => x.name);
            expect(declared.sort()).toEqual(names.sort());
        });
    });

    test('endpoint lọc giao dịch có tham số query để thử trên giao diện', () => {
        const names = spec.paths['/api/transactions'].get.parameters.map((x) => x.name);
        expect(names).toEqual(expect.arrayContaining(['page', 'limit', 'type', 'q', 'sort', 'order']));
    });
});

describe('Trần tài nguyên chống quá tải đã được khai báo', () => {
    test('pool, timeout kết nối và thời gian chạy câu SQL', () => {
        expect(config.db.poolMax).toBeGreaterThan(0);
        expect(config.db.connectionTimeoutMs).toBeGreaterThan(0);
        expect(config.db.idleTimeoutMs).toBeGreaterThan(0);
        expect(config.db.statementTimeoutMs).toBeGreaterThan(0);
    });

    test('timeout của server hợp lệ: headers > keep-alive, request rộng hơn cả hai', () => {
        expect(config.server.headersTimeoutMs).toBeGreaterThan(config.server.keepAliveTimeoutMs);
        expect(config.server.requestTimeoutMs).toBeGreaterThan(config.server.keepAliveTimeoutMs);
        expect(config.server.maxConnections).toBeGreaterThan(0);
    });

    test('hạn mức báo cáo/xuất file và cache báo cáo', () => {
        expect(config.rateLimit.reportMax).toBeGreaterThan(0);
        expect(config.rateLimit.exportMax).toBeGreaterThan(0);
        expect(config.rateLimit.reportCacheTtlMs).toBeGreaterThan(0);
        expect(config.rateLimit.reportMax).toBeLessThanOrEqual(config.rateLimit.max);
    });

    test('OTP có pepper riêng cho hash', () => {
        expect(typeof config.otp.pepper).toBe('string');
        expect(config.otp.pepper.length).toBeGreaterThan(0);
    });
});
