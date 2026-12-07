# Backend - Sổ Thu Chi (NT118)

API Node.js/Express + PostgreSQL cho ứng dụng Android quản lý thu chi cá nhân.
Kiến trúc đã được tách lớp: `routes` (khai báo endpoint + validate) → `controllers` (đọc request) →
`services` (nghiệp vụ + truy vấn) → `utils`/`middlewares` (dùng chung).

## 1. Yêu cầu môi trường

- Node.js 18 trở lên (`node -v`)
- PostgreSQL 13 trở lên, hoặc một PostgreSQL cloud (Aiven, Neon, Supabase...)
- Tài khoản Gmail có App Password để gửi OTP (không bắt buộc: đặt `OTP_DEV_MODE=true` để in OTP ra console)

## 2. Các bước chạy từ số 0

```bash
# 1) Tạo database (local)
createdb expense_manager
# hoặc trong psql:  CREATE DATABASE expense_manager;

# 2) Tạo bảng (database.sql) và danh mục mặc định (seed.sql) - chạy lại KHÔNG mất dữ liệu
npm run migrate
# hoặc bằng psql:
#   psql -h localhost -U postgres -d expense_manager -f database.sql
#   psql -h localhost -U postgres -d expense_manager -f seed.sql

# 3) Cài thư viện
npm install

# 4) Tạo file cấu hình từ mẫu rồi điền giá trị thật
copy .env.example .env      # Windows (PowerShell): Copy-Item .env.example .env
#   DB_HOST / DB_PORT / DB_USER / DB_PASSWORD / DB_NAME : thông tin PostgreSQL
#   JWT_SECRET : chuỗi bí mật bất kỳ, càng dài càng tốt
#   SMTP_USER / SMTP_PASS : Gmail + App Password để gửi OTP
#   OTP_DEV_MODE : true = in mã OTP ra console server (không cần Gmail khi demo)
#   RECURRING_CRON / RECURRING_CRON_ENABLED : lịch cron sinh giao dịch định kỳ (mặc định "5 0 * * *")
#   KEEP_ALIVE_ENABLED / KEEP_ALIVE_CRON / KEEP_ALIVE_URL : job tự ping giữ service không ngủ (xem mục 11)

# 5) Chạy server
npm start
```

`npm start` chạy migration idempotent trước khi mở API; có thể giữ bước `npm run migrate` để kiểm tra schema thủ công.

Sau khi chạy:

- API: `http://localhost:3000/api`
- Swagger UI: `http://localhost:3000/api-docs` (tài liệu mọi endpoint mới)
- Health check: `http://localhost:3000/health`

Nếu dùng PostgreSQL cloud (Aiven...) thì lấy `host`, `port`, `user`, `password`, `database` từ trang quản trị và điền vào `.env`, không cần bước `createdb`. `db.js` đã bật SSL sẵn cho kết nối cloud.

## 3. Cấu trúc thư mục

| Đường dẫn | Vai trò |
| --- | --- |
| `server.js` | Entry point: tạo app, listen, bật cron định kỳ + chạy bù kỳ hạn bị lỡ |
| `app.js` | Tạo Express app (helmet, cors, rate-limit, JSON, mount routes, xử lý lỗi) - không listen để test được bằng supertest |
| `routes/*.js` | Khai báo endpoint theo nhóm + gắn middleware validate |
| `controllers/*.js` | Đọc tham số và trả JSON, không chứa nghiệp vụ |
| `services/*.js` | Nghiệp vụ + truy vấn SQL (ví, ngân sách, định kỳ, nợ, mục tiêu, báo cáo, xuất dữ liệu, sao lưu, đồng bộ, xác thực) |
| `services/*Math.js` | Hàm thuần không truy vấn DB (ngân sách, lãi nợ, số liệu báo cáo) - dễ test |
| `middlewares/` | `auth` (JWT), `validate` (kiểm tra đầu vào), `rateLimit`, `error` |
| `jobs/recurringJob.js` | Cron sinh giao dịch định kỳ (node-cron, giờ Việt Nam) |
| `config/` | Đọc biến môi trường và tài liệu Swagger |
| `db.js` | Pool kết nối PostgreSQL đọc từ `.env` |
| `database.sql` | Tạo bảng + index, **chạy lại không mất dữ liệu** (IF NOT EXISTS / ON CONFLICT) |
| `seed.sql` | Danh mục và tiền tệ mặc định |
| `tests/` | Jest + supertest: test đơn vị/API (`npm test`) và test tích hợp DB (`npm run test:integration`) |

## 4. Danh sách API

| Method | Đường dẫn | Token | Ghi chú |
| --- | --- | --- | --- |
| POST | `/api/auth/register` | không | Gửi OTP, chặn gửi lại trong 60 giây |
| POST | `/api/auth/verify-register` | không | Sai tối đa 5 lần cho mỗi mã OTP |
| POST | `/api/auth/login` | không | Trả access token + refresh token |
| POST | `/api/auth/refresh` | không | Đổi refresh token lấy access token mới (token cũ bị thu hồi) |
| POST | `/api/auth/logout` | **có** | Thu hồi refresh token |
| POST | `/api/auth/forgot-password` | không | Gửi OTP đặt lại mật khẩu |
| POST | `/api/auth/reset-password` | không | Đặt lại mật khẩu bằng OTP, thu hồi mọi phiên cũ |
| POST | `/api/auth/change-password` | **có** | Đổi mật khẩu khi đang đăng nhập |
| GET/PUT | `/api/auth/me`, `/api/auth/profile` | **có** | Hồ sơ, số dư theo từng loại tiền tệ, ngưỡng cảnh báo |
| GET | `/api/auth/sessions` | **có** | Danh sách phiên (refresh token) |
| GET/POST/PUT/DELETE | `/api/categories` | **có** | Danh mục thu/chi |
| GET | `/api/transactions` | **có** | Lọc `from,to,type,category_id,wallet_id,min_amount,max_amount,q`, phân trang `page,limit`, sắp xếp `sort,order` |
| POST/PUT/DELETE | `/api/transactions[/:id]` | **có** | Xoá mềm, hoàn số dư; nhận `client_ref` để chống trùng khi đồng bộ |
| GET/POST/PUT/DELETE | `/api/wallets[/:id]` | **có** | Nhiều ví/tài khoản, lưu trữ ví |
| POST | `/api/wallets/transfer` | **có** | Chuyển khoản nội bộ, ghi sổ kép (2 bút toán cân bằng) |
| GET | `/api/wallets/transfers`, `/api/wallets/:id/ledger` | **có** | Lịch sử chuyển khoản, sổ cái bút toán kép |
| GET/POST/DELETE | `/api/wallets/:id/members[/:memberId]` | **có** | Ví chia sẻ gia đình theo email |
| GET | `/api/wallets/:id/activity` | **có** | Nhật ký người thêm/sửa/xóa giao dịch và quyết định duyệt |
| PUT | `/api/wallets/:id/approval-threshold` | **có, chủ ví** | Đặt ngưỡng yêu cầu duyệt chi; 0 để tắt |
| GET | `/api/wallets/:id/approvals` | **có, chủ ví** | Danh sách khoản chi đang chờ duyệt |
| POST | `/api/wallets/approvals/:approvalId/review` | **có, chủ ví** | Duyệt hoặc từ chối khoản chi; số dư chỉ đổi khi duyệt |
| GET | `/api/budgets`, `/api/budgets/alerts` | **có** | Ngân sách theo danh mục + theo kỳ, cảnh báo >= ngưỡng / vượt, rollover |
| POST/PUT/DELETE | `/api/budgets[/:id]` | **có** | Tạo/sửa/xoá ngân sách |
| GET/POST/PUT/DELETE | `/api/recurring[/:id]` | **có** | Giao dịch định kỳ (DAILY/WEEKLY/MONTHLY/YEARLY + chu kỳ lặp) |
| POST | `/api/recurring/run` | **có** | Sinh ngay các giao dịch tới hạn (cron cũng gọi hàm này mỗi ngày) |
| GET | `/api/recurring/:id/runs` | **có** | Lịch sử các lần sinh giao dịch |
| GET/POST/PUT/DELETE | `/api/debts[/:id]` | **có** | Nợ - cho vay có lãi suất, kỳ hạn |
| POST | `/api/debts/split-bill` | **có** | Chia đều/theo món, ghi phần cá nhân thành chi và phần bạn bè thành khoản cho vay |
| GET | `/api/debts/:id/schedule` | **có** | Lịch trả nợ từng kỳ (lãi/gốc/dư nợ) |
| POST | `/api/debts/:id/payments` | **có** | Ghi nhận trả nợ, tách lãi trước rồi tới gốc |
| GET/POST/PUT/DELETE | `/api/goals[/:id]` | **có** | Mục tiêu tiết kiệm gắn ví |
| POST | `/api/goals/:id/contributions` | **có** | Nạp tiền vào mục tiêu (chuyển khoản ví nếu có ví nguồn) |
| GET | `/api/reports/categories` | **có** | Báo cáo theo danh mục |
| GET | `/api/reports/monthly` | **có** | Báo cáo theo tháng (tự bù tháng trống) |
| GET | `/api/reports/compare` | **có** | So sánh kỳ này với kỳ liền trước + biến động theo danh mục |
| GET | `/api/reports/top-expenses` | **có** | Top khoản chi lớn nhất |
| GET | `/api/reports/forecast` | **có** | Dự báo chi tiêu cuối tháng + ngân sách có nguy cơ vượt |
| GET | `/api/reports/cashflow` | **có** | Dòng tiền theo ngày |
| GET | `/api/reports/dashboard`, `/api/stats/overview` | **có** | Bảng điều khiển tổng hợp / thống kê dạng cũ |
| GET | `/api/exports/transactions.csv`, `/api/exports/categories.csv` | **có** | Xuất CSV (có BOM, mở đúng tiếng Việt trong Excel) |
| GET | `/api/exports/monthly.pdf` | **có** | Xuất PDF báo cáo tháng (tự sinh PDF, không cần thư viện ngoài) |
| GET | `/api/backup/export`, POST `/api/backup/restore` | **có** | Sao lưu JSON toàn bộ dữ liệu và phục hồi (bỏ qua bản ghi đã có) |
| GET | `/api/sync/pull`, POST `/api/sync/push` | **có** | Đồng bộ offline-first, `client_ref` giúp gửi lại không tạo dữ liệu trùng |
| GET | `/api/currencies`, PUT `/api/currencies/:code` | **có** | Đa tiền tệ: tỷ giá quy về VND |

Mọi API cần token đều nhận header `Authorization: Bearer <access token>`.

## 5. Quy ước nghiệp vụ quan trọng

- **Thời gian:** mọi ngày nghiệp vụ theo giờ Việt Nam (UTC+7). Cột `DATE` của PostgreSQL được đọc theo
  thành phần ngày địa phương để không lệch một ngày ở múi giờ UTC+7.
- **OTP:** hiệu lực 5 phút, tối đa 5 lần nhập sai cho mỗi mã, mỗi email chỉ được yêu cầu mã mới sau 60 giây.
  Mã đăng ký có `purpose = REGISTER`, mã quên mật khẩu có `purpose = RESET_PASSWORD`.
- **Phiên đăng nhập:** access token ngắn hạn (mặc định 30 phút) + refresh token 30 ngày lưu dạng hash trong
  bảng `refresh_tokens`. Mỗi lần làm mới thì token cũ bị thu hồi (rotation), đổi/đặt lại mật khẩu thu hồi mọi phiên.
- **Ví và sổ kép:** mỗi người dùng có ít nhất một ví mặc định; `users.balance` luôn được tính lại bằng tổng
  giá trị các ví quy về VND. Chuyển khoản nội bộ sinh 1 bút toán Nợ và 1 bút toán Có trong `ledger_entries`
  với tổng bằng 0; phí chuyển khoản ghi thành một giao dịch chi ở ví nguồn.
- **Ngân sách:** `limit = amount + rollover_in`, cảnh báo ở mức `WARNING` khi đạt ngưỡng (mặc định 80%) và
  `EXCEEDED` khi vượt hạn mức; giao dịch chi trả kèm mảng `warnings` cho app hiển thị.
- **Định kỳ:** cron chạy 00:05 hằng ngày và chạy bù khi server khởi động; bảng `recurring_runs` có ràng buộc
  UNIQUE `(recurring_id, run_date)` nên chạy lại không sinh giao dịch trùng.
- **Nợ/cho vay:** `interest_rate` là %/năm; `SIMPLE` trả gốc đều và lãi trên dư nợ giảm dần, `COMPOUND` trả góp
  đều; khoản trả được phân bổ theo lịch trả nợ, phần vượt lịch tính vào gốc.
- **Dữ liệu:** người dùng thấy dữ liệu của chính mình và của ví được chia sẻ cho mình; mọi truy vấn đều tham số hoá.
- **Bảo mật:** helmet đặt header an toàn, rate-limit theo IP (tắt trong môi trường test), validate mọi dữ liệu vào
  và trả `400` kèm mảng `errors`.
- **Lỗi:** tất cả lỗi trả về JSON dạng `{ "message": "..." }`, không trả HTML và không lộ chi tiết lỗi hệ thống.

## 6. Kiểm thử

```bash
npm test                  # 63 test Jest + supertest: không cần DB (logic thuần, validate, 401/404, helmet)
npm run test:integration  # 30 test tích hợp với PostgreSQL thật: đăng ký/OTP/refresh token,
                          # ví + chuyển khoản sổ kép, ngân sách + cảnh báo + rollover, cron định kỳ,
                          # nợ + lịch trả, mục tiêu, báo cáo, CSV/PDF, sao lưu - phục hồi, đồng bộ offline
```

Test tích hợp tự tạo người dùng riêng (`itest.<timestamp>@example.com`) và xoá sau khi chạy xong.

## 7. Kiểm thử nhanh bằng curl

```bash
# Đăng nhập lấy token
curl -X POST http://localhost:3000/api/auth/login \
  -H "Content-Type: application/json" \
  -d "{\"email\":\"ban@gmail.com\",\"password\":\"123456\"}"

# Danh sách ví + tổng tài sản
curl http://localhost:3000/api/wallets -H "Authorization: Bearer <token>"

# Lọc giao dịch phía server
curl "http://localhost:3000/api/transactions?type=EXPENSE&q=an&page=1&limit=20" -H "Authorization: Bearer <token>"

# Ngân sách đang cảnh báo
curl http://localhost:3000/api/budgets/alerts -H "Authorization: Bearer <token>"

# Xuất PDF báo cáo tháng
curl -o bao-cao.pdf "http://localhost:3000/api/exports/monthly.pdf?month=2026-12" -H "Authorization: Bearer <token>"

# Không có token -> 401 JSON
curl -i http://localhost:3000/api/transactions
```

## 8. Xử lý sự cố

| Hiện tượng | Cách xử lý |
| --- | --- |
| `Thiếu token xác thực` (401) | Chưa gắn header `Authorization: Bearer <token>` |
| `Token không hợp lệ hoặc đã hết hạn` (401) | Access token hết hạn: gọi `/api/auth/refresh` (app Android tự làm việc này) |
| Không nhận được email OTP | Xem log server: nếu có `[OTP-DEV] ... -> mã` thì đang ở `OTP_DEV_MODE=true`, dùng mã đó |
| `Không gửi được email OTP` (502) | `SMTP_USER`/`SMTP_PASS` sai: tạo App Password mới, hoặc tạm đặt `OTP_DEV_MODE=true` |
| `Vui lòng chờ ... giây` (429) | Chống spam OTP, chờ đủ 60 giây rồi thử lại |
| `Quá nhiều lần thử đăng nhập` (429) | Rate-limit: chờ hết cửa sổ 15 phút hoặc tăng `RATE_LIMIT_AUTH_MAX` |
| `Lỗi hệ thống, vui lòng thử lại sau` (500) | Xem log console của server; thường do sai thông tin kết nối trong `.env` |
| Cron không sinh giao dịch | Kiểm tra `RECURRING_CRON_ENABLED`, cột `next_run_date` của bản ghi định kỳ, hoặc gọi `POST /api/recurring/run` |

## 9. Chạy app Android (Frontend)

```bash
cd ../Frontend/ExpenseAppJava
# Mở bằng Android Studio (Open project) rồi Run, hoặc build bằng dòng lệnh:
gradlew.bat :app:assembleDebug        # Windows
./gradlew :app:assembleDebug          # macOS/Linux
```

APK: `app/build/outputs/apk/debug/app-debug.apk`.

- Giả lập Android trên cùng máy tính gọi backend qua `http://10.0.2.2:3000/` (đã đặt trong `ApiClient.java`).
- Chạy trên điện thoại thật cùng Wi-Fi: sửa `ApiClient.BASE_URL` thành `http://<IP-máy-tính>:3000/` và mở firewall cổng 3000.
- Chạy trên điện thoại qua 4G/5G (không cần chung Wi-Fi): deploy backend lên VPS theo **mục 10** rồi trỏ `BASE_URL` vào địa chỉ VPS.
- `ApiClient` tự gắn `Authorization: Bearer <access token>` và tự làm mới token một lần khi gặp `401`
  (nhờ refresh token lưu trong `SharedPreferences` `auth_prefs`).
- Menu trên màn hình chính mở các màn hình mới: Ví & tài khoản, Ngân sách, Định kỳ, Nợ - cho vay,
  Mục tiêu tiết kiệm, Báo cáo - thống kê, Đồng bộ offline, Cài đặt.
- Bộ nhớ offline (`OfflineStore`): giao dịch mới tạo khi mất mạng được xếp hàng đợi và tự đồng bộ khi có mạng;
  danh sách giao dịch xem được từ bộ nhớ đệm khi offline.
- File xuất CSV/PDF và file sao lưu JSON lưu ở `Android/data/com.uit.nt118.expenseapp/files/exports/`.
- MÃ OTP khi đăng ký: xem console backend nếu `OTP_DEV_MODE=true`, ngược lại xem hộp thư email.
- Android SDK: đường dẫn khai báo trong `local.properties` (`sdk.dir=...`), không commit file này.

## 10. Deploy backend lên VPS bằng Docker (điện thoại dùng được 4G/5G)

Sau bước này backend có địa chỉ công khai, điện thoại cài app rồi dùng bất kỳ mạng nào.
PostgreSQL vẫn nằm ở cloud (Aiven) nên container chỉ chạy Node, không cần cài DB trên VPS.

**1. Cài Docker trên VPS** (Ubuntu 22.04/24.04):

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2
sudo usermod -aG docker $USER      # đăng nhập lại để dùng docker không cần sudo
```

**2. Đưa mã nguồn lên VPS** — chọn một cách:

```bash
# Cách 1 (dễ cập nhật sau này): đẩy thư mục 2_Source_Code/Backend lên GitHub rồi clone trên VPS
git clone <repo-cua-ban> ~/so-thu-chi && cd ~/so-thu-chi/Backend

# Cách 2: nén ở máy Windows rồi scp sang (bỏ node_modules, build)
#   PowerShell: Compress-Archive -Path 2_Source_Code\Backend\* -DestinationPath backend.zip
#   scp backend.zip user@<IP-VPS>:~/
#   unzip backend.zip -d ~/so-thu-chi && cd ~/so-thu-chi
```

**3. Tạo `.env` trên VPS** (không copy `.env` của máy local, không commit):

```bash
cp .env.example .env && nano .env
```

Bắt buộc điền: `DB_HOST`/`DB_PORT`/`DB_USER`/`DB_PASSWORD`/`DB_NAME` của PostgreSQL cloud và `JWT_SECRET` là chuỗi ngẫu nhiên dài.
Chưa có Gmail thì để `OTP_DEV_MODE=true`, mã OTP sẽ in ra log container.

**4. Chạy container**:

```bash
docker compose up -d --build
docker compose ps
curl http://127.0.0.1:3000/health        # phải trả JSON {"status":"ok"...}
sudo ufw allow 3000/tcp                 # mở cổng cho điện thoại (bỏ qua nếu VPS không dùng ufw)
```

- DB đã tạo bảng sẵn (Aiven) thì không cần migrate; DB mới thì chạy `docker compose run --rm api node scripts/migrate.js`.
- Aiven mặc định cho phép mọi IP; nếu bật allowlist thì thêm IP của VPS.

**5. Nối app Android vào backend**:

1. Mở `http://<IP-VPS>:3000/health` bằng trình duyệt trên điện thoại (đang dùng 4G/5G) — thấy JSON là VPS đã vào được.
2. Sửa `BASE_URL` trong `app/src/main/java/com/uit/nt118/expenseapp/ApiClient.java` thành `http://<IP-VPS>:3000/`, rồi:

```bash
gradlew.bat :app:assembleDebug          # rồi cài APK lên điện thoại
```

3. Đăng ký ngay trên điện thoại, lấy mã OTP bằng `docker compose logs -f api` (tìm dòng `[OTP-DEV]`).

**6. Cập nhật phiên bản mới**: `git pull` (hoặc scp lại) rồi `docker compose up -d --build`.

**HTTPS (tuỳ chọn, cần tên miền)**: trỏ tên miền về VPS rồi thêm service Caddy vào `docker-compose.yml` để tự cấp chứng chỉ, khi đó `BASE_URL` dùng `https://<ten-mien>/`.

**Sự cố thường gặp**

| Hiện tượng | Cách xử lý |
| --- | --- |
| `docker compose ps` báo `unhealthy` | Xem `docker compose logs api`: thường do sai `DB_*` trong `.env` hoặc Aiven chặn IP của VPS |
| Máy tính vào được nhưng điện thoại báo lỗi mạng | Chưa mở cổng 3000: `sudo ufw allow 3000/tcp` và mở cả ở firewall của nhà cung cấp VPS |
| Sau vài phút mọi người dùng đều bị 429 | Rate-limit lấy sai IP client: giữ `TRUST_PROXY=1` (đã mặc định khi `NODE_ENV=production`) |
| Quên mã OTP | `docker compose logs api` khi đang để `OTP_DEV_MODE=true` |

## 11. CI/CD tự động bằng GitHub Actions

Repo đã có sẵn 2 workflow, không cần cài gì thêm trên máy:

| File | Chạy khi nào | Việc làm |
| --- | --- | --- |
| `.github/workflows/ci.yml` | mỗi push lên `main` và mỗi pull request | `npm ci` + `npm test` (bộ test tự cấu hình, không cần DB) |
| `.github/workflows/deploy.yml` | push lên `main` hoặc bấm Run workflow | chạy test trước, rồi gọi Render Deploy Hook và chờ `/health` trả 200 |

Nghĩa là: **push code lên `main` là backend tự cập nhật**, nhưng chỉ khi bộ test xanh.

**Bật bước deploy (làm một lần)**

1. Render → service backend → **Settings → Deploy Hook** → Copy URL.
2. GitHub → repo → **Settings → Secrets and variables → Actions** → **New repository secret**: tên `RENDER_DEPLOY_HOOK`, giá trị là URL vừa copy.
3. Render → **Settings → Auto-Deploy = No**, để việc deploy chỉ do workflow quyết định (tránh deploy 2 lần cho cùng một commit).

Chưa tạo secret thì workflow vẫn xanh: nó chỉ bỏ qua bước deploy (có dòng cảnh báo) và vẫn kiểm tra `/health` của bản đang chạy. Muốn chạy lại: tab **Actions** → chọn workflow → **Re-run jobs**.

**Kiểm tra kết quả**

```bash
curl https://expense-app-backend-eak0.onrender.com/health
```

- Tab **Actions** hiện dấu xanh = test qua, deploy xong, `/health` = 200.
- Muốn đổi URL service thì khai báo biến `API_BASE_URL` (Settings → Secrets and variables → Actions → Variables) thay vì sửa code.

**APK Android cũng tự build**: file `2_Source_Code/Frontend/ExpenseAppJava/.github/workflows/android.yml` build `assembleDebug` và lưu APK thành artifact `app-debug` (giữ 30 ngày) mỗi lần push. File này chỉ hoạt động khi thư mục `ExpenseAppJava` được đẩy lên một repo GitHub riêng.

**Lưu ý về gói Free của Render**: service ngủ sau ~15 phút không có request, nên lần gọi đầu tiên có thể chậm; bước chờ `/health` trong workflow đã thử lại tối đa 10 phút để không báo lỗi oan.

**Giữ service không ngủ (job keep-alive)**

Code nằm gọn trong một file `jobs/keepAliveJob.js`, `server.js` chỉ gọi thêm `startKeepAlive()`:

| Việc | Cách làm |
| --- | --- |
| Xem job có chạy không | Log lúc khởi động: `Keep-alive đã bật: gọi <url> theo lịch ...` hoặc `Keep-alive đang tắt (...)` |
| Tắt nhanh | Render → service → **Environment** → `KEEP_ALIVE_ENABLED=false` → Save (service khởi động lại, không ping nữa) |
| Tắt ngay khi đang chạy, không deploy lại | Gọi `require('./jobs/keepAliveJob').stopKeepAlive()` (hoặc `keepAliveStatus()` để xem trạng thái) |
| Đổi lịch ping | `KEEP_ALIVE_CRON=*/10 7-22 * * *` (mặc định: 10 phút/lần, 07:00-22:50 giờ Việt Nam) |
| Đổi địa chỉ ping | `KEEP_ALIVE_URL=https://ten-service.onrender.com/health`; không khai báo thì lấy `RENDER_EXTERNAL_URL` do Render tự cấp |

App tự gọi `/health` của chính mình nên không cần cron-job.org hay VPS nào khác. Khi service đang ngủ thì tiến trình đã tắt nên không còn timer chạy — lúc đó cần đánh thức bằng một request từ ngoài (app có thử lại, hoặc mở `/health` trên trình duyệt).

Khung 07:00-22:50 giữ service thức ~16 giờ/ngày ≈ **490 giờ/tháng**, nằm trong 750 giờ miễn phí của Render; bật 24/7 sẽ tốn ~730 giờ và gần như không còn dự phòng cho service Free nào khác trong cùng workspace.
