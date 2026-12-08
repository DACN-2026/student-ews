# Hoàn thiện hệ thống (đợt I, J và việc tồn đọng) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Làm hết phần còn lại để người dùng test một lần trên hệ thống hoàn chỉnh.

**Architecture:** Giữ nguyên cấu trúc. Số mới trên màn hình lấy từ đúng nguồn các trang khác đang dùng, không thêm cách tính thứ hai. Luật hiển thị đặt trong `lib/` để kiểm bằng test.

**Tech Stack:** Next.js 16 (đọc `node_modules/next/dist/docs/` trước khi dùng API mới), Prisma, PostgreSQL, `node:test`.

**Spec:** [kế hoạch tổng](2026-11-28-sua-theo-danh-gia-vai.md) (đợt I, J, câu 5), [đánh giá theo vai](../../reports/DANH_GIA_THEO_VAI_2026-11-28.md) mục 4, 5, và yêu cầu ngày 28/11: "làm hết một hệ thống hoàn hảo rồi tôi sẽ tự test 1 lần… đặt người dùng lên hàng đầu, ưu tiên dễ nhìn, thuận tiện, không sai dữ liệu và chức năng xử lý".

Người dùng đã giao làm thẳng, không duyệt từng đợt. Những chỗ phải chọn được chốt ở mục "Đã chốt" và ghi lại trong báo cáo.

## Global Constraints

- Không đổi cấu trúc CSDL, quyền, dữ liệu mẫu, cách tính cảnh báo, tín hiệu, tiến độ, xét tốt nghiệp.
- Trường hoặc tính năng cần dữ liệu không có trong Apidog thì không hiện.
- Không ghi vào CSDL `cntt-portal`; chỉ kiểm trên bản sao, nguồn dữ liệu tắt.
- Không đưa tên, mã sinh viên, số điện thoại vào tệp commit; test dùng dữ liệu tự đặt.
- Chữ từ 12 px; không cuộn ngang trang ở 375 px.
- Số điện thoại chỉ hiện cho người đang được phép xem (`canViewStudentPhones`); không đưa vào tệp xuất mới.
- Tên mức cảnh báo: "Nguy cơ cao", "Cần chú ý". Tên mức tín hiệu giữ "Khẩn", "Cần chú ý", "Lưu ý".
- Một cách viết học kỳ cho người đọc: "HK01 2026-2027" ở bảng và thẻ, "Học kỳ 1 · 2026–2027" chỉ ở ô chọn kỳ.
- Mỗi sửa đổi hành vi: viết test, thấy trượt, rồi sửa. Test: `npm --prefix apps/backend test -- tests/<tệp>`, `npm --prefix apps/frontend test`.
- Sau build hoặc typecheck: `git checkout -q -- apps/backend/next-env.d.ts apps/frontend/next-env.d.ts`.
- Không commit, gộp, chạy bản đang dùng cho đến khi người dùng yêu cầu; vì vậy các task không có bước commit.

## Đã chốt (thay người dùng, có thể đổi)

| # | Việc | Chọn | Lý do |
|---|---|---|---|
| 1 | Hai số tiến độ "mới nhất" (294 trên Tổng quan, 300 ở trang Tiến độ) | Giữ hai cách tính; trang Tiến độ ghi rõ "yêu cầu đến trước kỳ đang học, kết quả tính đến hôm nay" | Tổng quan phải cùng một kỳ với các thẻ khác; trang Tiến độ cần kết quả mới nhất để làm việc |
| 2 | GPA, tín chỉ nợ ở danh sách sinh viên | Lấy từ kết quả cảnh báo của kỳ đã đánh giá gần nhất, ghi tên kỳ trên đầu cột | Trùng số với trang Cảnh báo và hồ sơ |
| 3 | Ai thấy khối "Cần liên hệ" | Vai ghi được hỗ trợ (Cố vấn, Quản trị) | Vai không ghi được thì danh sách việc không có tác dụng |
| 4 | Khoa không xử lý được hồ sơ | Nút "Xem", ngăn kéo ghi "Cố vấn của lớp hoặc Quản trị ghi hỗ trợ; Quản trị phân công cố vấn" | Câu 5 kế hoạch tổng |
| 5 | Mật khẩu bị đổi | Kết thúc mọi phiên của tài khoản đó, trừ phiên đang thao tác nếu tự đổi cho mình | Đổi mật khẩu để chặn người đang dùng |

## Review Focus

1. Cố vấn chưa có lớp, hoặc không có hồ sơ quá hạn và tín hiệu khẩn: các khối mới ghi câu rỗng đúng lý do, không ghi "0" gây hiểu nhầm, không lộ sinh viên ngoài phạm vi.
2. Vai không có `academic_warning.read`: danh sách sinh viên và tệp xuất không có cột cảnh báo, tín chỉ nợ; Tổng quan không gọi API bị cấm.
3. Sinh viên chưa có kết quả đánh giá hoặc kết quả thiếu dữ liệu: GPA, tín chỉ nợ ghi "—", không ghi 0.
4. Tải lỗi của khối hoặc cột mới: hiện lỗi và nút thử lại, không hiện rỗng như thể không có việc.
5. Tên, ghi chú, quyết định rất dài ở 375 px: xuống dòng trong thẻ, không đẩy trang ngang.

---

### Task 1: Lỗi dữ liệu và bảo mật

**Files:** `apps/backend/lib/services/rbac.ts`, `app/api/v1/rbac/users/[id]/route.ts`, `app/api/v1/graduation-*`, `app/api/v1/reports/export`, `lib/services/intervention-cases.ts`; `apps/frontend/app/(dashboard)/reports/page.tsx`, `academics/page.tsx`, `components/graduation/ForecastDetail.tsx`, `lib/graduation-detail-view.ts`, `lib/term-choice.ts`, `lib/intervention-queue.ts`, `components/TermSelect.tsx`, `components/training-progress/StudentProgressLookupTab.tsx`, `components/warnings/*`.

- [x] Đổi mật khẩu thu hồi phiên (chốt 5): `RbacService.updateUser(userId, data, keepSessionId?: string)`.
- [x] Trang Cảnh báo ở kỳ cũ: mục "Tình hình can thiệp" không ghi "0 sinh viên có nguy cơ" khi hồ sơ hiện hành đã chuyển sang kỳ khác; ghi đúng số hồ sơ hiện hành và chỉ chỗ xem.
- [x] Chi tiết xét tốt nghiệp: nhóm tự chọn có học phần chờ điểm ghi "Đang chờ kết quả N tín chỉ" qua `electiveShortfall`.
- [x] Trang Tiến độ ở "Mới nhất" ghi rõ cách tính (chốt 1).
- [x] Ô "Học kỳ lộ trình": nhãn, giới hạn ô nhập và kiểm ở máy chủ dùng cùng một khoảng.
- [x] Máy chủ từ chối xuất tệp cho kỳ chưa đánh giá bằng 404 kèm câu đúng lý do; câu của tệp xuất xét tốt nghiệp phân biệt "chưa có đợt xét" và "chưa có khóa năm cuối".
- [x] Kỳ hè được chọn ở trang Cảnh báo vẫn có dải lớp chưa có cố vấn và số "Chờ đóng".
- [x] Danh sách học kỳ tải lỗi: ô chọn không ghi "Mới nhất" khi địa chỉ đang ghi một kỳ.
- [x] Ô lọc kỳ của hàng đợi chỉ gồm kỳ có hồ sơ hoặc lượt đánh giá trong phạm vi người xem; ngày theo dõi tiếp hỏng không in "Invalid Date".
- [x] Hồ sơ hỗ trợ và tiến độ tải lỗi nêu lý do máy chủ trả về.
- [x] Cố vấn chưa có lớp không thấy thêm câu "Chưa có đợt đánh giá".
- [x] Xét tốt nghiệp: mã kỳ không đọc từ nhãn hiển thị; thẻ Tổng quan không ghi "ở kỳ này" khi chưa chọn kỳ; hai nhóm cùng khối có tên phân biệt; chi tiết ghi "chưa xác định" cho số tự chọn không xác định được.

### Task 2: Đợt I, việc theo vai

**Files:** tạo `apps/frontend/components/dashboard/ContactToday.tsx`, `lib/contact-today.ts`, `apps/backend/app/api/v1/academic-warnings/signals/export/route.ts`; sửa `dashboard/page.tsx`, `components/warnings/EarlySignals.tsx`, `lib/term-signals.ts`, `backend/lib/services/term-signals.ts`, `students/page.tsx`, `backend/lib/services/students.ts`, `lib/student-list-query.ts`, `StudentProgressLookupTab.tsx`, `reports/page.tsx`, `lib/dashboard-cards.ts`, `backend/lib/services/dashboard.ts`, `backend/lib/services/export.ts`.

**Interfaces:**
- `signals` API: mỗi dòng thêm `advisorName: string | null`.
- `students` API: mỗi dòng thêm `cumulativeGpa4: number | null`, `debtCredits: number | null`, `advisorName: string | null`; đáp án thêm `warningTermLabel: string | null`; tham số `status=suspended`.
- `GET /academic-warnings/signals/export?format=xlsx|pdf` cùng bộ lọc với danh sách, quyền `report.export`, ghi nhật ký `academic_signals.export`.

- [x] Khối "Cần liên hệ" (chốt 3): hồ sơ quá hạn và tín hiệu khẩn, tối đa 5 dòng mỗi loại, tổng số, số điện thoại bấm gọi được, liên kết sang danh sách đầy đủ.
- [x] Tín hiệu sớm: cột cố vấn; ẩn cột lớp khi người xem chỉ có một lớp; dạng thẻ dưới 768 px; xuất Excel, PDF.
- [x] Nút và ngăn kéo hồ sơ theo vai (chốt 4).
- [x] Tiến độ: cột "Trạng thái"; ô tìm kiếm lọc ngay khi gõ, bỏ nút "Tìm kiếm"; dạng thẻ dưới 768 px.
- [x] Danh sách sinh viên và tệp Excel: GPA tích lũy, tín chỉ nợ, cố vấn, tên kỳ của mức cảnh báo; lọc "Đang nghỉ tạm thời"; dạng thẻ dưới 768 px.
- [x] Thống nhất tên mức cảnh báo.

### Task 3: Đợt J, dọn thông tin thừa

**Files:** `students/[id]/page.tsx`, `lib/decision-label.ts`, `academics/page.tsx`, `rbac/page.tsx`, `reports/page.tsx`, `WarningVerification.tsx`, `dashboard/page.tsx`, `backend/lib/services/export.ts`, dịch vụ xuất PDF hồ sơ, `backend/lib/services/reports.ts`.

- [x] Hồ sơ: bỏ "Số lượt học phần đã tải"; tab học phí chỉ hiện khi có dữ liệu; bỏ kỳ chưa có điểm rèn luyện; một cách viết học kỳ; bỏ giờ vô nghĩa; quyết định ghi tên đọc được thay "Quyết định khác".
- [x] Viết lại chữ kỹ thuật ("Khớp dữ liệu kỳ xét", "Đánh giá một phần", "Đợt tiến độ chuẩn", câu về kết quả lưu).
- [x] Nhật ký hỗ trợ trong PDF hồ sơ bằng tiếng Việt.
- [x] Đào tạo: trạng thái tiếng Việt; bỏ chữ lặp mã – tên; sĩ số và cố vấn của lớp; bỏ "Thời gian tạo" của khóa; gom kế hoạch lưu trữ; bỏ tiêu đề "Quản trị" ở trang chỉ xem.
- [x] Phân quyền: bỏ "Chưa có email"; mô tả vai Công tác sinh viên đúng là chỉ xem.
- [x] Vai không có quyền xem xét tốt nghiệp không thấy thẻ tốt nghiệp.

### Task 4: Điểm nhỏ về giao diện

- [x] 375 px: bảng điểm thấy cột "Kết quả" không phải cuộn; cột "Trạng thái" của đợt xét không xuống dòng từng chữ.
- [x] Đổi tab ở Xét tốt nghiệp giữ bộ lọc đã chọn.
- [x] 1440 px: bảng "Cần can thiệp" thấy cột "Thao tác" không phải cuộn.
- [x] Khối kỳ hè chỉ có quyết định không hiện hai câu "chưa có".

### Task 5: Kiểm toàn hệ thống trên bản sao

- [x] Toàn bộ test, kiểm kiểu, lint, build.
- [x] Mọi trang, bốn vai, 1440 và 375 px: không tràn ngang, không lỗi tải, không lỗi console, không chữ dưới 12 px.
- [x] Mọi thao tác ghi: hoạt động hỗ trợ, đóng hồ sơ, tài khoản, ngưỡng cảnh báo, kế hoạch đào tạo, xuất tệp (mở nội dung).
- [x] Đối chiếu số giữa Tổng quan, Cảnh báo, Tín hiệu, Tiến độ, Xét tốt nghiệp, Sinh viên, tệp xuất và CSDL.
- [x] Một lượt rà độc lập toàn bộ thay đổi; sửa lỗi nghiêm trọng và quan trọng.
- [x] Xoá bản sao, dừng máy chủ thử; viết `docs/reports/KET_QUA_HOAN_THIEN_2026-11-28.md` kèm danh sách việc bạn test; cập nhật `docs/USER_GUIDE.md` và kế hoạch tổng.

## Không làm

- Hình thức hỗ trợ phụ huynh, đơn; điều kiện tốt nghiệp chưa xét; vai sinh viên: không có dữ liệu hoặc ngoài phạm vi.
- Xoá ghi chú thử, khoá tài khoản demo trong dữ liệu thật: người dùng tự làm.
- Trạng thái kế hoạch K48, học phần bắt buộc còn thiếu của hai chương trình: xem mục 5 của báo cáo kết quả. Thời gian học tối đa đã bỏ (02/12/2026).
