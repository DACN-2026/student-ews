# Academic 360

Hệ thống theo dõi kết quả học tập và cảnh báo học tập sinh viên của Khoa.

- Giao diện: React, Vite, Ant Design (`apps/frontend`)
- API: Go (`apps/backend`)
- Cơ sở dữ liệu: PostgreSQL, migration ở `apps/db/migrations`

## Cần cài trước

- [Git](https://git-scm.com/)
- [Node.js](https://nodejs.org/) 24 (đã chạy thử được cả với 22.18)
- [Go](https://go.dev/dl/) 1.27
- [PostgreSQL](https://www.postgresql.org/download/) (đã thử với bản 18)

Các lệnh dưới đây dùng PowerShell trên Windows.

## 1. Tải mã nguồn

```powershell
git clone https://github.com/DACN-2026/student-ews.git
cd student-ews
```

## 2. Tạo database

Dùng pgAdmin, hoặc chạy lệnh sau (đổi đường dẫn theo phiên bản PostgreSQL của bạn). Máy sẽ hỏi mật khẩu của tài khoản `postgres`.

```powershell
& "C:\Program Files\PostgreSQL\18\bin\psql.exe" -h 127.0.0.1 -U postgres -c "create database academic360"
```

## 3. Cấu hình

```powershell
Copy-Item apps/backend/.env.example apps/backend/.env
```

Mở `apps/backend/.env` và điền:

- `DB_PASSWORD`: mật khẩu PostgreSQL của bạn. Đổi `DB_PORT` nếu PostgreSQL không chạy ở cổng 5432.
- `ADMIN_PASSWORD`: mật khẩu bạn tự đặt cho tài khoản `admin`, ít nhất 12 ký tự. Mỗi lần API khởi động, mật khẩu `admin` được đặt lại theo giá trị này.

File `.env` không được đưa lên Git.

## 4. Chạy API

Mở một cửa sổ PowerShell tại thư mục dự án:

```powershell
cd apps/backend
```

Nạp cấu hình từ `.env` vào cửa sổ này:

```powershell
Get-Content .env | Where-Object { $_ -match '^[A-Z_0-9]+=.' } | ForEach-Object { $k, $v = $_ -split '=', 2; Set-Item "env:$k" $v }
```

Tạo bảng (chạy lần đầu, và mỗi khi có migration mới):

```powershell
go run github.com/pressly/goose/v3/cmd/goose@v3.24.3 -dir ../db/migrations postgres "postgres://$($env:DB_USER):$([uri]::EscapeDataString($env:DB_PASSWORD))@$($env:DB_HOST):$($env:DB_PORT)/$($env:DB_NAME)?sslmode=disable" up
```

Chạy API (cổng 8812), giữ cửa sổ này mở:

```powershell
go run ./cmd/api
```

## 5. Chạy giao diện

Mở cửa sổ PowerShell thứ hai tại thư mục dự án:

```powershell
cd apps/frontend
```

```powershell
npx -y pnpm@12.5.1 install --frozen-lockfile
```

```powershell
npx -y pnpm@12.5.1 dev
```

Mở http://localhost:8811 và đăng nhập bằng `admin` với mật khẩu đã đặt ở bước 3.

## Dữ liệu

Bản vừa cài là hệ thống **trống**: kho mã không chứa dữ liệu sinh viên. Có hai cách để có dữ liệu:

- Nạp dần bằng các chức năng nhập ngay trên giao diện. File mẫu cho danh mục nằm ở `apps/frontend/public/catalog-templates`.
- Khôi phục từ một bản sao database (file `.dump`) mà nhóm gửi riêng. Làm ngay sau bước 2, khi database còn trống:

  ```powershell
  & "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" -h 127.0.0.1 -U postgres -d academic360 --no-owner duong-dan-toi-file.dump
  ```

Không đưa file `.dump` lên Git.

## macOS và Linux

Có sẵn `Makefile` (cần thêm `pnpm`, `direnv` và `python3`):

```bash
make tools
make db-up
make frontend-install
make dev
```
