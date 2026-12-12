# Sổ Thu Chi (NT118) — hướng dẫn chạy dự án từ số 0

Ứng dụng quản lý thu chi cá nhân gồm **app Android (Java)** và **API Node.js/Express + PostgreSQL**
(`routes` → `controllers` → `services` → `utils`/`middlewares`).

Tài liệu này đi từ một máy trắng đến lúc app chạy được. Chọn đúng mức bạn cần ở mục 1; các mục sau
đi theo thứ tự từ dưới lên.

## 0. Dự án gồm những gì

| Thành phần | Công nghệ | Thư mục | Đang chạy ở đâu |
| --- | --- | --- | --- |
| App Android | Java, Gradle 9.5, AGP 9.3.3, Retrofit, MPAndroidChart, WorkManager, ML Kit | `2_Source_Code/Frontend/ExpenseAppJava` | APK phát hành ở tab **Releases** |
| Backend API | Node.js (>= 18; CI và Docker dùng 24), Express 5, `pg`, Jest | `2_Source_Code/Backend` | Render: `https://expense-app-backend-eak0.onrender.com` |
| Cơ sở dữ liệu | PostgreSQL | `database.sql` (bảng), `seed.sql` (danh mục/tiền tệ) | PostgreSQL cloud (Aiven) |

Hai repo GitHub riêng, mỗi cái có CI riêng: `taitn2k/ExpenseAppJava` (app) và
`taitn2k/expense-app-backend` (API). Push lên `main` là tự chạy test và phát hành — xem mục 10.

## 1. Chọn mức chạy

| Mức | Bạn cần | Làm gì |
| --- | --- | --- |
| **A. Chỉ dùng app** | một chiếc điện thoại | Tải `app-debug.apk` ở https://github.com/taitn2k/ExpenseAppJava/releases rồi cài (cho phép "cài từ nguồn không xác định"). App đã trỏ sẵn vào backend Render nên chỉ cần internet. |
| **B. Sửa/dựng app** | JDK 21 + Android Studio (kèm SDK) | Mục 4 — backend vẫn dùng bản trên Render, không phải cài gì ở máy. |
| **C. Chạy cả backend** | Node.js + PostgreSQL | Mục 3 (backend) rồi mục 5 (trỏ app vào backend của bạn). |

**Đường nhanh nhất cho người mới (mức B):**

```powershell
Set-Location 'D:\Nhom20_THT\2_Source_Code\Frontend\ExpenseAppJava'
& .\gradlew.bat ':app:testDebugUnitTest' ':app:assembleDebug' --console=plain
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r app\build\outputs\apk\debug\app-debug.apk
```

APK nằm ở `app\build\outputs\apk\debug\app-debug.apk`.

## 2. Yêu cầu môi trường

| Phần mềm | Phiên bản | Ghi chú |
| --- | --- | --- |
| Git | bản mới | `git --version` |
| Node.js | >= 18 (khuyến nghị 22 hoặc 24 LTS) | CI và `Dockerfile` đang dùng Node 24 |
| PostgreSQL | 13+ | Chỉ cần khi chạy backend ở máy; hoặc dùng PostgreSQL cloud |
| JDK | **21** | `gradle\gradle-daemon-jvm.properties` ghim toolchain 21; máy chưa có thì Gradle tự tải (plugin foojay trong `settings.gradle.kts`) |
| Android SDK | `platforms;android-36.1`, `build-tools;36.0.0`, `platform-tools` | Đúng bộ gói CI cài; `compileSdk 36.1`, `targetSdk 36`, `minSdk 24` |
| Android Studio | bản mới, hỗ trợ AGP 9.3.3 | Cách gọn nhất để có SDK (SDK Manager) và trình giả lập |

Ghi chú Windows: shell là **PowerShell 5.1** — mỗi dòng một lệnh, `;` thay cho `&&`, tên task Gradle
đặt trong dấu nháy, và một đường dẫn có dấu cách phải gọi bằng `&` (ví dụ `& .\gradlew.bat`).
`adb` không có trong PATH, dùng đường dẫn đầy đủ như trên.

## 3. Backend từ số 0 (mức C)

### 3.1 Cài thư viện và cấu hình

```powershell
Set-Location 'D:\Nhom20_THT\2_Source_Code\Backend'
Copy-Item .env.example .env      # rồi mở .env điền giá trị thật
npm ci                           # cài đúng theo package-lock.json
```

`.env` tối thiểu phải có `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` và `JWT_SECRET`.
**Không commit `.env`** (đã bị `.gitignore` chặn); muốn thêm biến mới thì sửa `.env.example`.

### 3.2 Tạo database rồi chạy migration

Database phải **tồn tại trước**; migration chỉ tạo bảng và dữ liệu mẫu bên trong nó:

```powershell
createdb expense_manager                       # hoặc: psql -U postgres -c "CREATE DATABASE expense_manager;"
npm run migrate                                # chạy database.sql + seed.sql, chạy lại KHÔNG mất dữ liệu
```

> `db.js` **luôn bật SSL**. PostgreSQL cài ở máy thường không bật SSL nên sẽ báo
> `The server does not support SSL connections`. Cách nhanh nhất là trỏ `.env` vào PostgreSQL cloud
> (Aiven/Neon/Supabase — lấy host/port/user/password/database ở trang quản trị, `db.js` đã sẵn SSL);
> hoặc bật SSL cho PostgreSQL local rồi mới chạy migration.

### 3.3 Chạy server

```powershell
npm start        # migration (idempotent) rồi mở API — dùng khi muốn chạy như production
npm run dev      # node --watch server.js: sửa code tự nạp lại, KHÔNG tự migration
```

`npm run dev` không chạy migration, nên lần đầu hãy `npm run migrate` trước (hoặc `npm start` một lần).

Kiểm tra:

- API: `http://localhost:3000/api`
- Health check: `http://localhost:3000/health` → `{"status":"ok", ...}`
- Swagger UI: `http://localhost:3000/api-docs` (tài liệu mọi endpoint)

**Mã OTP khi đăng ký/đặt lại mật khẩu:** nếu chưa cấu hình Gmail thì in ra console của server
(`[OTP-DEV] ... -> mã`). `OTP_DEV_MODE` tự bật khi thiếu `SMTP_USER`/`SMTP_PASS`, nên demo không cần Gmail.

### 3.4 Các biến môi trường

| Biến | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `PORT` | `3000` | Cổng API |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | — | Kết nối PostgreSQL (SSL luôn bật) |
| `JWT_SECRET` | chuỗi ngẫu nhiên mỗi lần chạy (có cảnh báo) | Khoá ký token — **phải đặt** ở production |
| `ACCESS_TOKEN_TTL` / `REFRESH_TOKEN_DAYS` | `30m` / `30` | Hạn access token / refresh token |
| `SMTP_USER`, `SMTP_PASS` | — | Gmail + App Password 16 ký tự để gửi OTP |
| `OTP_DEV_MODE` | tự bật khi thiếu SMTP | `true` = in OTP ra console, không gửi email |
| `RATE_LIMIT_MAX` / `RATE_LIMIT_AUTH_MAX` | `300` / `30` mỗi 15 phút | Chống spam; tự tắt ở môi trường test |
| `BASE_CURRENCY` | `VND` | Tiền tệ gốc để quy đổi |
| `RECURRING_CRON_ENABLED`, `RECURRING_CRON` | `true`, `5 0 * * *` | Cron sinh giao dịch định kỳ (giờ Việt Nam) |
| `KEEP_ALIVE_ENABLED`, `KEEP_ALIVE_CRON`, `KEEP_ALIVE_URL` | `true`, `*/10 7-22 * * *`, `RENDER_EXTERNAL_URL + /health` | Job tự ping giữ service không ngủ (mục 10.3) |
| `NODE_ENV`, `TRUST_PROXY` | `development`, tự bật 1 hop khi production | Chạy sau proxy (Render/Nginx) |

### 3.5 Lệnh thường dùng

| Lệnh | Việc làm |
| --- | --- |
| `npm start` | Migration + chạy API |
| `npm run dev` | Chạy API ở chế độ theo dõi file |
| `npm run migrate` | Chạy `database.sql` + `seed.sql` |
| `npm test` | Bộ test đơn vị/API — **không cần DB** |
| `npm run test:integration` | Test tích hợp đầu-cuối — **cần DB thật** |
| `npm run recurring:run` | Sinh ngay các giao dịch định kỳ tới hạn |

### 3.6 Cấu trúc thư mục

| Đường dẫn | Vai trò |
| --- | --- |
| `server.js` | Entry point: tạo app, listen, bật cron định kỳ + chạy bù kỳ bị lỡ |
| `app.js` | Tạo Express app (helmet, cors, rate-limit, JSON, mount routes, xử lý lỗi) — không listen để test bằng supertest |
| `routes/*.js` | Khai báo endpoint theo nhóm + gắn middleware `validate` |
| `controllers/*.js` | Đọc tham số, trả JSON; không chứa nghiệp vụ |
| `services/*.js` | Nghiệp vụ + truy vấn SQL |
| `services/*Math.js` | Hàm thuần không truy vấn DB (dễ test) |
| `middlewares/` | `auth` (JWT), `validate`, `rateLimit`, `error` |
| `jobs/` | Cron định kỳ (`recurringJob.js`) và job giữ service thức (`keepAliveJob.js`) |
| `config/` | Đọc biến môi trường + tài liệu Swagger |
| `db.js` | Pool kết nối PostgreSQL đọc từ `.env` |
| `scripts/` | `start.js` (migration rồi chạy), `migrate.js` |
| `database.sql`, `seed.sql` | Schema + dữ liệu mẫu, chạy lại không mất dữ liệu |
| `tests/` | Jest + supertest |

## 4. App Android từ số 0 (mức B)

### 4.1 Chuẩn bị

1. Cài **JDK 21** (hoặc để Gradle tự tải) và **Android Studio**.
2. Trong Android Studio: **SDK Manager** → cài `Android SDK Platform 36.1`, `Android SDK Build-Tools 36.0.0`,
   `Android SDK Platform-Tools`.
3. Mở project: **Open** → chọn thư mục `2_Source_Code\Frontend\ExpenseAppJava`.
4. `local.properties` (Android Studio tự tạo) phải có `sdk.dir=...` trỏ tới SDK — **không commit file này**.

Dự án dùng **Gradle wrapper** (Gradle 9.5) — không cần cài Gradle ngoài và không dùng lệnh `gradle` trực tiếp.

### 4.2 Build và cài bằng dòng lệnh

```powershell
Set-Location 'D:\Nhom20_THT\2_Source_Code\Frontend\ExpenseAppJava'

# Test đơn vị (JVM) + build APK debug
& .\gradlew.bat ':app:testDebugUnitTest' ':app:assembleDebug' --console=plain

# Cài lên máy ảo/điện thoại đang kết nối (adb không có trong PATH)
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" devices
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" install -r app\build\outputs\apk\debug\app-debug.apk
```

Hoặc đơn giản hơn: mở Android Studio và bấm **Run**.

Mở app bằng dòng lệnh: `MainActivity` không `exported` nên `am start` sẽ báo lỗi — dùng:

```powershell
& "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe" shell monkey -p com.uit.nt118.expenseapp -c android.intent.category.LAUNCHER 1
```

### 4.3 Số phiên bản APK

`app/build.gradle.kts` lấy `versionCode`/`versionName` từ biến `GITHUB_RUN_NUMBER`: APK do CI dựng có
`1.0.<số lần chạy>` nên cài đè lên nhau được; build trong Android Studio vẫn là `1` / `"1.0"`.
Vì vậy **cài bản CI mới nhất thì gỡ bản cũ nếu thấy xung đột phiên bản.**

### 4.4 File app tạo ra

CSV/PDF xuất khẩu và file sao lưu JSON nằm trong thư mục riêng của app:

`Android/data/com.uit.nt118.expenseapp/files/exports/` (trên máy: Settings → Sao lưu/dữ liệu để xem và phục hồi).

## 5. Trỏ app vào backend khác

Mặc định `ApiClient.BASE_URL` đã là backend Render, nên mức A và B chạy được ngay.
Chỉ đổi khi bạn muốn app dùng backend ở máy mình — sửa `ApiClient.java`:

| Chạy app ở đâu | `BASE_URL` |
| --- | --- |
| Máy ảo Android, backend ở máy tính | `http://10.0.2.2:3000/` |
| Điện thoại thật, cùng Wi-Fi | `http://<IP-máy-tính>:3000/` (mở firewall cổng 3000) |
| Điện thoại dùng 4G/5G | địa chỉ công khai: VPS (mục 10.2) hoặc Render |

> **Lưu ý quan trọng:** app **chặn HTTP thường** (không còn `usesCleartextTraffic`, không có
> `network_security_config`), nên `http://...` ở bảng trên sẽ bị Android chặn. Muốn thử backend HTTP ở máy,
> tạo `app/src/main/res/xml/network_security_config.xml` cho phép cleartext với `10.0.2.2`/IP LAN và khai báo
> tạm `android:networkSecurityConfig="@xml/network_security_config"` trong `AndroidManifest.xml` (chỉ dùng khi
> thử ở máy, đừng đưa bản này lên production). Cách gọn hơn: để backend sau HTTPS như Render.

Sau khi sửa `BASE_URL`, build lại và cài như mục 4.2.

## 6. Kiểm thử

| Bộ test | Lệnh | Cần gì |
| --- | --- | --- |
| Backend — đơn vị + API | `npm test` (13 file, **106 test**) | Không cần DB, không cần secret (`tests/setup.js` tự cấu hình) |
| Backend — tích hợp đầu-cuối | `npm run test:integration` | PostgreSQL thật; tự tạo user riêng `itest.<timestamp>@example.com` rồi xoá |
| App — đơn vị JVM | `& .\gradlew.bat ':app:testDebugUnitTest' --console=plain` | Không cần thiết bị; báo cáo ở `app\build\reports\tests\testDebugUnitTest\index.html` |
| App — instrumented | `& .\gradlew.bat ':app:connectedDebugAndroidTest'` | Máy ảo/điện thoại đang kết nối (hiện chỉ có test mẫu) |

Test tích hợp phủ: đăng ký/OTP/refresh token, ví + chuyển khoản sổ kép, ngân sách + rollover, cron định kỳ,
nợ + lịch trả, mục tiêu, báo cáo, CSV/PDF, sao lưu - phục hồi, đồng bộ offline.

## 7. Tính năng

**App (15 màn hình, giao diện tiếng Việt, dark theme):** Đăng nhập/Đăng ký + Quên mật khẩu · Trang chủ
(danh sách giao dịch, tìm kiếm, lọc, tổng thu/chi) · Thêm tính năng · Ví & tài khoản · Lịch tài chính ·
Tài sản ròng · Ngân sách · Giao dịch định kỳ · Nợ - cho vay · Mục tiêu tiết kiệm · Báo cáo - thống kê ·
Báo cáo chi tiết (dạng văn bản) · Gợi ý thông minh · Cài đặt.

**Ngoài giao diện:** tự làm mới token khi 401, nhớ đăng nhập, hàng đợi giao dịch khi mất mạng và tự đồng bộ
khi có mạng, đọc số tiền từ hoá đơn bằng ML Kit (trên máy), thông báo nhắc định kỳ/cảnh báo ngân sách chạy
nền bằng WorkManager, xuất CSV/PDF và sao lưu - phục hồi JSON.

**Backend:** xem bảng nhóm API ở mục 8.

## 8. API

Mọi endpoint (trừ đăng ký/đăng nhập/quên mật khẩu) đều cần header `Authorization: Bearer <access token>`.
Tài liệu đầy đủ, có thử trực tiếp: `http://localhost:3000/api-docs`.

| Nhóm | Endpoint chính | Ghi chú |
| --- | --- | --- |
| Xác thực | `/api/auth/register`, `/verify-register`, `/login`, `/refresh`, `/logout`, `/forgot-password`, `/reset-password`, `/change-password`, `/me`, `/profile`, `/sessions` | OTP 5 phút, chặn gửi lại trong 60 giây |
| Danh mục | `/api/categories` | CRUD |
| Giao dịch | `/api/transactions` | Lọc `from,to,type,category_id,wallet_id,min_amount,max_amount,q`, phân trang `page,limit`, sắp xếp `sort,order`; xoá mềm; `client_ref` chống trùng khi đồng bộ |
| Ví | `/api/wallets`, `/wallets/transfer`, `/wallets/transfers`, `/wallets/:id/ledger`, `/members`, `/activity`, `/approval-threshold`, `/approvals`, `/wallets/approvals/:id/review` | Sổ kép, ví chia sẻ gia đình, ngưỡng duyệt khoản chi |
| Ngân sách | `/api/budgets`, `/budgets/alerts`, `/budgets/envelopes` | Ngưỡng cảnh báo, rollover, envelope |
| Định kỳ | `/api/recurring`, `/recurring/run`, `/recurring/:id/runs` | DAILY/WEEKLY/MONTHLY/YEARLY |
| Nợ - cho vay | `/api/debts`, `/debts/split-bill`, `/debts/:id/schedule`, `/debts/:id/payments`, `/debts/payoff-plan` | Lãi đơn/lãi kép, chia hoá đơn, kế hoạch trả nợ |
| Mục tiêu | `/api/goals`, `/goals/:id/contributions` | Gắn ví, nạp tiền |
| Báo cáo | `/api/reports/categories`, `/monthly`, `/compare`, `/top-expenses`, `/forecast`, `/cashflow`, `/dashboard`, `/api/stats/overview` | Bảng điều khiển tổng hợp |
| Gợi ý | `/api/insights` | Gợi ý theo luật |
| Xuất dữ liệu | `/api/exports/transactions.csv`, `/categories.csv`, `/monthly.pdf` | CSV có BOM (mở đúng tiếng Việt trong Excel) |
| Sao lưu | `/api/backup/export`, `/backup/restore` | JSON toàn bộ dữ liệu |
| Đồng bộ | `/api/sync/pull`, `/sync/push` | Offline-first |
| Tiền tệ | `/api/currencies`, `/api/currencies/:code` | Tỷ giá quy về VND |

Thử nhanh bằng `curl.exe` (PowerShell dùng `curl.exe` để không gọi alias `Invoke-WebRequest`):

```powershell
$api = 'http://localhost:3000/api'
$token = (curl.exe -s -X POST "$api/auth/login" -H "Content-Type: application/json" -d '{\"email\":\"ban@gmail.com\",\"password\":\"123456\"}' | ConvertFrom-Json).access_token
curl.exe -s "$api/wallets" -H "Authorization: Bearer $token"
curl.exe -i "$api/transactions"          # không token -> 401 JSON
```

## 9. Quy ước nghiệp vụ

- **Thời gian:** mọi ngày nghiệp vụ theo giờ Việt Nam (UTC+7).
- **OTP:** hiệu lực 5 phút, sai tối đa 5 lần cho mỗi mã, mỗi email chờ 60 giây mới được yêu cầu mã mới.
- **Phiên:** access token ngắn hạn (mặc định 30 phút) + refresh token 30 ngày lưu dạng hash; mỗi lần làm mới
  thì token cũ bị thu hồi; đổi/đặt lại mật khẩu thu hồi mọi phiên.
- **Ví và sổ kép:** chuyển khoản sinh 1 bút toán Nợ + 1 bút toán Có với tổng bằng 0; phí chuyển khoản ghi
  thành một giao dịch chi ở ví nguồn; `users.balance` luôn tính lại bằng tổng giá trị các ví quy về VND.
- **Ngân sách:** hạn mức = `amount + rollover_in`, `WARNING` khi đạt ngưỡng (mặc định 80%), `EXCEEDED` khi vượt;
  giao dịch chi trả kèm `warnings` để app hiển thị.
- **Định kỳ:** cron 00:05 hằng ngày + chạy bù khi khởi động; ràng buộc UNIQUE `(recurring_id, run_date)` nên
  chạy lại không sinh trùng.
- **Nợ:** `interest_rate` là %/năm; `SIMPLE` lãi trên dư nợ giảm dần, `COMPOUND` trả góp đều; khoản trả phân bổ
  lãi trước, rồi tới gốc.
- **Bảo mật:** mọi truy vấn tham số hoá; người dùng chỉ thấy dữ liệu của mình và ví được chia sẻ cho mình;
  helmet, rate-limit, validate đầu vào trả `400` kèm mảng `errors`; lỗi luôn là JSON, không lộ chi tiết hệ thống.

## 10. Deploy và CI/CD

### 10.1 Đang dùng: Render

- Backend: `https://expense-app-backend-eak0.onrender.com` (`/health` để kiểm tra).
- GitHub Actions: mỗi push lên `main` chạy `.github/workflows/ci.yml` (`npm ci` + `npm test`);
  `.github/workflows/deploy.yml` gọi CI làm điều kiện, POST Render Deploy Hook rồi chờ `/health` trả 200
  (tối đa 10 phút). Cần secret `RENDER_DEPLOY_HOOK`; đổi địa chỉ service thì khai báo biến `API_BASE_URL`.
  Chưa có secret thì workflow vẫn xanh, chỉ bỏ qua bước deploy.
- Trên Render: **Settings → Auto-Deploy = No** để một commit chỉ deploy một lần.

### 10.2 Tùy chọn: VPS bằng Docker

`Dockerfile` (node:24-alpine, `npm ci --omit=dev`, healthcheck) + `docker-compose.yml` đã có sẵn:

```bash
sudo apt update && sudo apt install -y docker.io docker-compose-v2
git clone https://github.com/taitn2k/expense-app-backend.git ~/so-thu-chi && cd ~/so-thu-chi
cp .env.example .env && nano .env          # DB_* của PostgreSQL cloud + JWT_SECRET
docker compose up -d --build
docker compose ps && curl http://127.0.0.1:3000/health
sudo ufw allow 3000/tcp                    # nếu VPS dùng ufw
docker compose logs -f api                 # xem log, tìm dòng [OTP-DEV] để lấy mã OTP
```

Muốn HTTPS thì trỏ tên miền về VPS và thêm Caddy vào `docker-compose.yml`; khi đó `BASE_URL` dùng `https://<ten-mien>/`.

### 10.3 Giữ service Free của Render không ngủ

Gói Free tắt service sau ~15 phút không có request. Job `jobs/keepAliveJob.js` tự gọi `/health` mỗi 10 phút
trong khung 07:00-22:50 giờ Việt Nam:

| Việc | Cách làm |
| --- | --- |
| Tắt nhanh | Render → service → **Environment** → `KEEP_ALIVE_ENABLED=false` → Save |
| Tắt ngay, không deploy lại | `require('./jobs/keepAliveJob').stopKeepAlive()` (xem trạng thái: `keepAliveStatus()`) |
| Đổi lịch / địa chỉ ping | `KEEP_ALIVE_CRON=*/10 7-22 * * *`, `KEEP_ALIVE_URL=https://.../health` |

Khung 7h-22h50 tốn ~490 giờ/tháng, nằm trong 750 giờ Free; bật 24/7 sẽ tốn ~730 giờ nên gần như hết dự phòng.
Khi service đang ngủ thì tiến trình đã tắt, job không tự đánh thức được — lần gọi đầu trong ngày sẽ chậm
(khoảng 30-60 giây), app đã có timeout dài hơn và thử lại một lần.

### 10.4 Phát hành APK

Push lên `main` của repo app chạy `.github/workflows/android.yml`: unit test → `assembleDebug` →
artifact `app-debug` (giữ 30 ngày) → GitHub **Release** `v1.0.<số lần chạy>` (đang đánh dấu *Pre-release*).
Muốn tải APK cho người khác dùng tab **Releases**; test lỗi thì workflow dừng và không phát hành gì.

## 11. Xử lý sự cố

| Hiện tượng | Cách xử lý |
| --- | --- |
| `gradle: command not found` / `gradle is not recognized` | Dự án chỉ dùng wrapper: gọi `.\gradlew.bat`, đừng cài Gradle ngoài |
| Gradle báo thiếu JDK 21 | Cài JDK 21 hoặc để yên cho Gradle tự tải (plugin foojay) |
| Build báo thiếu `platforms;android-36.1` | SDK Manager → cài Platform 36.1 + Build-Tools 36.0.0 |
| `SDK location not found` | Tạo `local.properties` với `sdk.dir=...` (Android Studio tự làm) |
| `The server does not support SSL connections` | `db.js` luôn dùng SSL: dùng PostgreSQL cloud, hoặc bật SSL cho PostgreSQL local |
| `Thiếu token xác thực` (401) | Chưa gắn header `Authorization: Bearer <token>` |
| `Token không hợp lệ hoặc đã hết hạn` (401) | Access token hết hạn: gọi `/api/auth/refresh` (app tự làm) |
| 500 `Lỗi hệ thống, vui lòng thử lại sau` | Xem log server: thường do sai `DB_*` trong `.env` hoặc lỗi chưa bắt |
| Không nhận được OTP | Xem log server: có `[OTP-DEV]` nghĩa là `OTP_DEV_MODE=true`, dùng mã đó |
| `Không gửi được email OTP` (502) | `SMTP_USER`/`SMTP_PASS` sai — tạo App Password mới hoặc đặt `OTP_DEV_MODE=true` |
| 429 `Vui lòng chờ ... giây` | Chống spam OTP: chờ đủ 60 giây |
| 429 `Quá nhiều lần thử đăng nhập` | Rate-limit 15 phút, hoặc tăng `RATE_LIMIT_AUTH_MAX` |
| Cron không sinh giao dịch định kỳ | Kiểm tra `RECURRING_CRON_ENABLED`, `next_run_date`, hoặc gọi `POST /api/recurring/run` |
| Lần gọi đầu trong ngày rất chậm | Service Render Free vừa thức dậy — chờ 30-60 giây (mục 10.3) |
| Mọi người dùng cùng bị 429 khi deploy | Rate-limit lấy sai IP: giữ `TRUST_PROXY=1` (mặc định khi `NODE_ENV=production`) |
| App báo lỗi mạng dù backend chạy | `BASE_URL` sai, hoặc đang dùng `http://` mà app chặn cleartext (mục 5) |

## 12. Ghi chú chung

- **Không commit:** `.env`, `local.properties`, keystore (`*.jks`, `*.keystore`), `node_modules`, `*.apk`.
- Muốn thêm biến môi trường mới thì cập nhật `.env.example` (file này được commit) thay vì `.env`.
- Sửa endpoint thì cập nhật Swagger và test đi kèm trong cùng một lần thay đổi.
- App và backend là hai repo riêng: sửa cái nào thì push ở repo đó; push lên `main` là chạy test và phát hành.
