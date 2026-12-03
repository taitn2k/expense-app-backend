-- Dữ liệu mẫu: danh mục thu/chi mặc định cho ứng dụng "Sổ thu chi".
-- Chạy SAU database.sql:  psql -f database.sql -f seed.sql
-- File này chỉ thêm danh mục còn thiếu, KHÔNG xoá dữ liệu hiện có.
INSERT INTO categories (name, type)
SELECT seed.name, seed.type
FROM (VALUES
    ('Lương / Thưởng', 'INCOME'),
    ('Ăn uống', 'EXPENSE'),
    ('Di chuyển / KTX', 'EXPENSE'),
    ('Học tập / Tài liệu', 'EXPENSE'),
    ('Tiền điện nước', 'EXPENSE'),
    ('Phí giao dịch', 'EXPENSE'),
    ('Tiết kiệm', 'EXPENSE')
) AS seed(name, type)
WHERE NOT EXISTS (
    SELECT 1 FROM categories c WHERE c.name = seed.name AND c.type = seed.type
);

-- Tỷ giá mặc định (chạy lại không ghi đè tỷ giá người dùng đã chỉnh: chỉ thêm mã còn thiếu)
INSERT INTO currencies (code, name, symbol, rate_to_vnd) VALUES
    ('VND', 'Việt Nam Đồng', '₫', 1)
ON CONFLICT (code) DO NOTHING;
