# SEWS — Student Early Warning System

> **Hệ thống Theo dõi Học vụ và Cảnh báo Sớm Sinh viên**  
> Khoa Công nghệ Thông tin — Trường Đại học Đà Lạt (DLU).

---

## 1. Giới thiệu

**SEWS** giúp Khoa theo dõi kết quả học tập, điểm rèn luyện và tiến độ đào tạo của sinh viên. Dữ liệu học vụ lấy từ hệ thống của Trường và chỉ xem, không sửa trong SEWS.

- **Theo dõi tiến độ**: Tự động đối chiếu kết quả học tập của sinh viên với chương trình đào tạo; chi tiết có tín chỉ toàn chương trình, GPA tích lũy, GDTC và GDQP (hệ thống không xét tốt nghiệp).
- **Cảnh báo học tập**: Phát hiện nguy cơ từ GPA, học phần không đạt, điểm rèn luyện và quyết định của Trường, xếp thành hai mức **Nguy cơ cao** và **Cần chú ý**. Kết quả được tính khi cập nhật dữ liệu.
- **Hỗ trợ sinh viên**: Cố vấn học tập (CVHT) xem lý do cảnh báo kèm số liệu đối chiếu và đánh dấu sinh viên đã liên hệ.
- **Phân quyền**: Dữ liệu được giới hạn theo vai trò (Admin, Ban chủ nhiệm Khoa, CVHT). Admin và Ban chủ nhiệm Khoa phân công cố vấn cho từng lớp.

---

## 2. Công nghệ & Kiến trúc

Hệ thống được tổ chức theo mô hình **npm monorepo** gồm 2 ứng dụng độc lập:

| Thành phần | Công nghệ | Vai trò |
| :--- | :--- | :--- |
| **Frontend** (:3000) | Next.js 16 (App Router), React 19, Tailwind CSS 4, Zustand, Recharts | Giao diện người dùng, proxy `/api/v1` |
| **Backend** (:3001) | Next.js 16 Route Handlers, TypeScript | REST API, RBAC, Services |
| **Cơ sở dữ liệu** | PostgreSQL, Prisma ORM 6 | Quản lý schema, migrations và query type-safe |
| **Bảo mật** | JWT (`jose`), `bcryptjs`, HttpOnly Cookie | Xác thực, kiểm soát Origin và Data Scope |

```text
apps/
  frontend/     # Next.js: Giao diện, components, stores và proxy API (:3000)
  backend/      # API: Route handlers, services, auth, Prisma, migrations (:3001)
docs/           # Tài liệu kiến trúc, nghiệp vụ và quy định của Trường
scripts/        # Scripts chạy đồng thời 2 ứng dụng và kiểm thử
```

Thiết kế chi tiết: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## 3. Hướng dẫn cài đặt & Khởi chạy

### Yêu cầu tiên quyết
- **Node.js** >= 20.9.0 | **npm** >= 10.x | **PostgreSQL** >= 14
- Khoá truy cập nguồn dữ liệu của Trường (hiện là bộ giả lập trên Apidog)

### Bước 1: Clone mã nguồn và cài đặt dependencies
```bash
git clone https://github.com/DACN-2026/student-ews.git
cd student-ews
npm ci
```

### Bước 2: Cấu hình biến môi trường
Tạo file cấu hình từ file mẫu:

```bash
# Windows (PowerShell)
Copy-Item apps/backend/.env.example apps/backend/.env
Copy-Item apps/frontend/.env.example apps/frontend/.env.local

# Linux / macOS (Bash)
cp apps/backend/.env.example apps/backend/.env
cp apps/frontend/.env.example apps/frontend/.env.local
```

Cập nhật trong `apps/backend/.env`:
```env
DATABASE_URL="postgresql://postgres:your_password@127.0.0.1:5432/cntt-portal?schema=public"
JWT_SECRET="chuoi-ky-jwt-ngau-nhien-toi-thieu-32-ky-tu"
ALLOWED_ORIGINS="http://localhost:3000,http://127.0.0.1:3000"
```
Trong cùng file, đổi mật khẩu của các tài khoản demo (`SEED_ADMIN_PASSWORD`, `SEED_DEAN_PASSWORD`, `SEED_ADVISOR_PASSWORD`) trước khi sang bước 3.

Tạo file `apps/backend/.env.local` chứa khoá nguồn dữ liệu (không đưa file này lên Git):
```env
APIDOG_SOURCE_API_KEY=khoa-truy-cap-cua-ban
```
*(File `apps/frontend/.env.local` giữ mặc định `BACKEND_URL=http://127.0.0.1:3001`)*

### Bước 3: Khởi tạo cơ sở dữ liệu
Chạy đúng thứ tự dưới đây. Tài khoản demo cần có chương trình đào tạo trong dữ liệu, nên phải nạp dữ liệu trước khi chạy `db:seed`.

```bash
npm run db:generate              # 1. Sinh Prisma Client
npm run db:deploy                # 2. Tạo bảng trong PostgreSQL
npm run db:sync -- --apply       # 3. Nạp dữ liệu học vụ từ nguồn
npm run db:seed                  # 4. Tạo vai trò, quyền và tài khoản demo
npm run db:sync-apidog-progress  # 5. Tạo kế hoạch và tính tiến độ đào tạo
```

> **Lỗi đã biết ở lệnh 5:** lệnh dừng ở khoá K46 với thông báo *"Bao phủ chương trình đào tạo chưa hợp lệ"*. Kế hoạch đã được tạo và tiến độ K47–K49 đã tính xong; riêng K46 chưa có kết quả tiến độ toàn chương trình.

### Bước 4: Khởi chạy môi trường phát triển
```bash
npm run dev
```
- **Frontend**: [http://localhost:3000](http://localhost:3000)
- **Backend API**: [http://localhost:3001](http://localhost:3001) (Kiểm tra kết nối: `/api/v1/healthz`)

*(Dừng ứng dụng bằng tổ hợp phím `Ctrl + C`)*

---

## 4. Tài khoản demo

`npm run db:seed` tạo ba tài khoản. Mật khẩu lấy từ biến tương ứng trong `apps/backend/.env`.

| Vai trò | Tên đăng nhập | Biến mật khẩu | Phạm vi dữ liệu |
| :--- | :--- | :--- | :--- |
| **Quản trị hệ thống** | `admin` | `SEED_ADMIN_PASSWORD` | Toàn hệ thống |
| **Ban chủ nhiệm Khoa** | `dean.demo` | `SEED_DEAN_PASSWORD` | Toàn Khoa CNTT |
| **Cố vấn học tập** | `advisor.demo` | `SEED_ADVISOR_PASSWORD` | Lớp được phân công |

Chạy lại `db:seed` không đổi mật khẩu của tài khoản đã có. Giá trị trong `.env.example` là công khai, không dùng cho máy chủ thật.

---

## 5. Cập nhật dữ liệu

Bấm **Cập nhật dữ liệu** ở trang **Cấu hình**, hoặc chạy lệnh:

```bash
npm run db:sync                                  # xem trước, không ghi dữ liệu học vụ
npm run db:sync -- --apply                       # cập nhật
npm run db:sync -- --apply --confirm-shrink      # xác nhận lượt --apply đang chờ, sau khi đã xem danh sách thay đổi
```

Cập nhật chỉ thêm, sửa, gỡ dữ liệu học vụ theo nguồn; tài khoản, phân quyền, hồ sơ hỗ trợ, đợt đánh giá và kế hoạch đào tạo được giữ nguyên.

---

## 6. Danh mục câu lệnh thường dùng

| Lệnh | Chức năng |
| :--- | :--- |
| `npm run dev` | Chạy đồng thời Frontend (:3000) và Backend (:3001) |
| `npm run dev:frontend` / `npm run dev:backend` | Khởi chạy riêng từng ứng dụng |
| `npm run build` | Build production cho cả hai ứng dụng |
| `npm start` | Chạy bản build production |
| `npm run db:generate` | Sinh Prisma Client từ schema |
| `npm run db:deploy` | Áp dụng migration lên database |
| `npm run db:sync` | Xem trước hoặc cập nhật dữ liệu học vụ (mục 5) |
| `npm run db:seed` | Nạp vai trò, quyền và tài khoản demo |
| `npm run db:studio` | Mở giao diện quản lý dữ liệu Prisma Studio (:5555) |
| `npm test` | Chạy unit test và kiểm tra API contract |
| `npm run test:smoke` | Smoke test HTTP/Auth/Proxy |
| `npm run typecheck` | Kiểm tra kiểu TypeScript toàn bộ dự án |
