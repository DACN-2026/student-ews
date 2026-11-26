# Kết quả kiểm thử SEWS — 26/11/2026

Theo [kế hoạch đã duyệt](../KE_HOACH_KIEM_THU_UI_UX_DU_LIEU_2026-11-26.md), phương án B. Chỉ kiểm thử, **không sửa mã**.

## 1. Kết luận

| Câu hỏi | Trả lời |
|---|---|
| Xử lý đúng chưa? | Bộ tính cảnh báo (phần đã đối chiếu) và phân quyền đúng. Một số **màn hình trình bày sai** kết quả của bộ tính. |
| Dữ liệu đúng chưa? | CSDL không phát hiện mất, trùng hay sai khoảng giá trị. Lỗi nằm ở **cách Tổng quan, CTĐT và Can thiệp lấy và hiển thị** dữ liệu. |
| Có lỗi UI/UX không? | Có. **7 lỗi P1, 12 lỗi P2, 10 nhóm P3.** Không phát hiện lỗi P0. |

Hệ thống **chưa nên nghiệm thu** khi các lỗi P1 còn mở.

## 2. Phạm vi và môi trường

- Mã: bản sao thư mục chính (HEAD `b62d37c` và thay đổi chưa commit). Đối chiếu 451 tệp sau kiểm thử: thư mục chính không đổi.
- **CSDL A:** bản sao `cntt-portal`, là **dữ liệu giả lập theo dữ liệu Trường**, dùng kiểm dữ liệu và API. CSDL gốc chỉ được đọc; kiểm lại: 625 sinh viên, không có tài khoản thử.
- **CSDL B:** bộ `TEST-*` (373 sinh viên), dùng kiểm quyền và giao diện.
- Giao diện: Chromium (khung trình duyệt của ứng dụng và Playwright), 1440 / 768 / 375 px.
- Ghi chú nguồn bằng chứng: **A** = CSDL A, **B** = giao diện/API trên CSDL B, **M** = đọc mã.

## 3. Những gì đạt

| Tầng | Kết quả |
|---|---|
| Tự động | Backend 436 test (435 đạt, 1 bỏ qua), frontend 60/60. Typecheck đạt. Lint 0 lỗi (16 cảnh báo). Build production hai ứng dụng đạt. Smoke test có đăng nhập và xuất tệp đạt. |
| Dữ liệu (A) | Khớp mốc 18/10: 625 hồ sơ, 31.141 lượt học và bản ghi điểm, 912 quyết định, 41 miễn giảm, 9.375 rèn luyện. Không có bản ghi mồ côi/trùng định danh, điểm/GPA ngoài thang, lỗi mã hoá tên. Cờ đạt khớp dữ liệu nguồn. Điểm D không đạt chỉ gặp ở GDTC/GDQP. |
| Cảnh báo (A) | Tính lại độc lập cho 623 kết quả đã lưu, kỳ HK02 2025–2026: GPA kỳ, GPA tích lũy, ngưỡng theo trình độ, tỷ lệ tín chỉ không đạt và mức phân loại **đều khớp**. |
| Tốt nghiệp (A) | GPA khớp nguồn 624/624; tổng tín chỉ bằng bắt buộc cộng tự chọn; không có hồ sơ "chưa đủ" mà mọi chỉ tiêu đều đạt. |
| Tiến độ, kế hoạch (A) | 300 đáp ứng / 322 chậm; chênh lệch tín chỉ tính đúng. 12 kế hoạch 2026–2027 khớp bảng đã trích từ PDF ở rà soát 06/10. |
| Phân quyền (B) | Gọi 89 endpoint đọc: không thấy lộ dữ liệu ngoài lớp, kể cả số tổng (một số trả 404 với mọi vai trò do bộ thử thiếu bản ghi). Thử 87 thao tác ghi với vai trò trái quyền: không lệnh nào ghi được, bảng nghiệp vụ không đổi. Hai API "xem trước" cho phép vai trò chỉ xem vì không ghi dữ liệu. |
| Phiên (B) | Đăng xuất, khoá tài khoản, làm mới phiên, chặn khác nguồn, giới hạn sau 5 lần sai, quay lại đúng trang sau đăng nhập: đạt. |
| Giao diện (B) | Trang không tràn ngang cả trang ở 3 kích thước; bảng và thẻ rộng cuộn được; vòng focus có ở các điểm đã duyệt bàn phím; ghi nhận can thiệp lưu đúng và đổi trạng thái; cấu hình chặn giá trị sai và cảnh báo khi rời trang. |
| Tốc độ (A, máy cục bộ) | API trung vị 5–340 ms; Tổng quan lượt đầu khoảng 1,2 giây. Chưa có ngưỡng nghiệm thu. |

## 4. Lỗi P1 — cần sửa trước

### E01. Không chọn được đợt khi "Chạy đánh giá đợt mới" (Dự kiến tốt nghiệp) — B, M

- **Tái hiện:** Dự kiến tốt nghiệp → "Chạy đánh giá đợt mới".
- **Thực tế:** Khóa và CTĐT hiện toàn `-`, năm học để trống, học kỳ hiện `undefined - undefined`.
- **Nguyên nhân:** `graduation-forecast/page.tsx:1173,1191,1213,1230` đọc `sCohortCode`, `sProgramCode`, `sYearCode`, `sTermCode`; API trả `cohortCode`, `programCode`, `yearCode`, `termCode` (đã đối chiếu cả A).
- ![Hộp thoại](evidence-qa-20261126/x-grad-run.jpg)

### E02. Thẻ "Dự kiến tốt nghiệp" lấy số tiến độ thay thế — A, M

- **Tái hiện:** Tổng quan → chọn 2025–2026 / HK02.
- **Thực tế:** mặc định hiện 76/104 (khóa tốt nghiệp); chọn đúng kỳ đó bằng bộ lọc hiện **294/622**, chính là số tiến độ. HK01 2023–2024 hiện 202/272; HK02 2026–2027 hiện 0/622.
- **Nguyên nhân:** `lib/services/dashboard.ts` — kỳ không có đợt xét tốt nghiệp thì nhánh dự phòng gán `scheduleAll` (tiến độ). Nhánh này đã có ở bản commit.
- **Mong đợi:** báo "chưa có đợt xét cho kỳ này".

### E03. Kỳ chưa đánh giá hiện "0 cảnh báo" — A, B

- **Tái hiện:** Tổng quan → chọn 2026–2027.
- **Thực tế:** "CẢNH BÁO HỌC TẬP **0** · 0 Đỏ · 0 Vàng" trong khi 622 sinh viên **chưa được đánh giá** (API trả `evaluatedStudents=0`).
- **Mong đợi:** "Chưa đánh giá", không phải 0.
- ![Kỳ hiện tại](evidence-qa-20261126/e-dash-current.jpg)

### E04. Có chức năng thêm, sửa, xoá, nhập sinh viên trái thiết kế — B, M

- Bạn xác nhận ngày 26/11: hệ thống chỉ cập nhật theo dữ liệu Trường, **không có chức năng thêm sinh viên**.
- **Thực tế:** trang Sinh viên có "Thêm sinh viên", "Import JSON", nút sửa và xoá; API `POST/PATCH/DELETE /students` và `/students/import` vẫn nhận. Lượt thử trước khi có xác nhận này đã tạo và xoá mềm được một hồ sơ trong CSDL B.
- **Hướng sửa:** bỏ nút và chặn các API ghi tương ứng; giữ đường đồng bộ.
- **Cần bạn xác nhận phạm vi:** trang Đào tạo cũng cho thêm/xoá năm học, học kỳ, học phần, khóa, lớp, học phần CTĐT; hồ sơ sinh viên có "Gán chính sách mới"; API còn nhập điểm, quyết định, học phí.

### E05. Hồ sơ can thiệp còn mở bị biến mất — A, B, M

- **Thực tế:** CSDL A có **85 hồ sơ trạng thái mở** nhưng mức mới nhất là Bình thường. Danh sách "Cần can thiệp" chỉ lấy mức cảnh báo, "Lịch sử" chỉ lấy hồ sơ đã hoàn tất, hồ sơ sinh viên ghi "Chưa có hồ sơ can thiệp để cập nhật". Cố vấn không có đường mở để đóng.
- **Tái hiện trên B:** đổi mức của một hồ sơ mở thành Bình thường → mất khỏi cả ba nơi.
- **Vị trí:** `lib/services/intervention-cases.ts:512-526`.
- **Cần quy tắc nghiệp vụ:** tự đóng kèm lý do, hoặc hiện ở một nhóm riêng.
- ![Hồ sơ sinh viên](evidence-qa-20261126/x-normalcase.jpg)

### E06. Chi tiết CTĐT hiển thị sai loại môn và tự điền giờ học — A, B, M

- **Thực tế:** 4 dòng ở `CQ22CT-PM` và `CQ25CT` lưu `mandatory`/`elective`: giao diện in nguyên chữ tiếng Anh, **đếm môn bắt buộc này thành tự chọn** và bộ lọc "Bắt buộc" bỏ sót. 125/593 dòng không có giờ lý thuyết nhưng hiện **"45h"**.
- **Vị trí:** `academics/training-programs/[id]/page.tsx:290-297` và ô `theoryHours ?? 45`.
- Bộ tính tiến độ nhận đúng cả hai cách viết; lỗi ở hiển thị. Trên B tái hiện bằng cách đổi 2 dòng thử.
- ![Chi tiết CTĐT](evidence-qa-20261126/x-program-raw.jpg)

### E29. Quyết định cảnh báo không được đánh dấu, chuỗi liên tiếp hiện 0 — A, M (bổ sung sau đợt đối chiếu quy chế)

- Dữ liệu có 171 quyết định "Cảnh báo học vụ" (110 sinh viên) ở `FullText`, nhưng lệnh nạp chỉ tìm trong `DecisionName` và `Reason` nên cờ luôn `false`.
- 30 sinh viên đang theo dõi có quyết định ở hai kỳ liên tiếp gần nhất đã ban hành, hệ thống hiện chuỗi 0.
- Chi tiết ở mục 3.1a của [bản đối chiếu quy chế](../PHAN_TICH_QUY_CHE_VA_DE_XUAT_SUA_2026-11-26.md).
## 5. Lỗi P2

| Mã | Vấn đề | Chi tiết | Nguồn |
|---|---|---|---|
| E07 | Lỗi tải bị hiện thành số 0 hoặc rỗng | Phân quyền báo **0 tài khoản, "Tất cả tài khoản sẵn sàng"**, không báo lỗi ([ảnh](evidence-qa-20261126/f-500-rbac.jpg)). Tiến độ hiện 0 và "không có sinh viên", kẹt "Đang tải thống kê", không có nút thử lại. Tổng quan hiện 0 sinh viên, 0 cảnh báo dưới banner lỗi. Quản trị thấy bộ lọc khoá "Lớp phụ trách" khi tải lớp lỗi. | B |
| E08 | Cùng một kỳ, hai bộ số | Mặc định và chọn đúng HK02 2025–2026: 366/206/28,1% so với 365/207/30,3% ([1](evidence-qa-20261126/e-dash-default.jpg), [2](evidence-qa-20261126/e-dash-explicit.jpg)). | B, A |
| E09 | Mẫu số kỳ cũ gồm cả người chưa nhập học | HK02 2023–2024: cảnh báo 135/**623** trong khi chỉ 272 được đánh giá; rèn luyện cũng tính người chưa vào là "chờ". | A |
| E10 | Tổng quan và Tiến độ khác số, khác tên | 294 (đến hết HK02 2025–2026) so với 300 (trước HK01 2026–2027). Khác mốc là có chủ đích, nhưng dùng ba tên "Đúng hạn / Đúng tiến độ / Đáp ứng yêu cầu đến mốc". | A, B |
| E11 | Nhóm đợt tốt nghiệp mâu thuẫn | Nhóm mặc định báo "Chưa có đợt đánh giá" nhưng ngay dưới hiện chi tiết đợt của nhóm khác. | B |
| E12 | "Kiểm tra trước" báo hợp lệ khi 0 sinh viên | "Dữ liệu hợp lệ, có thể chạy", 0 sinh viên, 0 kế hoạch, kèm mã quy tắc tiếng Anh (quan sát với lựa chọn mặc định của E01). | B |
| E13 | Cố vấn chưa được phân công không được giải thích | Màn hình rỗng, tiêu đề cụt "• Lớp"; Tốt nghiệp bảo bấm nút mà tài khoản không có. | B |
| E14 | Breadcrumb dẫn tới 404 | Chi tiết CTĐT → "Chương trình đào tạo" → `/academics/training-programs` không tồn tại. | B |
| E15 | Mất bộ lọc và trang | Vào hồ sơ rồi quay lại, hoặc tải lại: bộ lọc về mặc định. | B |
| E16 | Tệp xuất chứa mã nội bộ | Cột "Nguyên nhân" trong Excel/PDF là `TRAINING_PROGRESS_DEFICIT_RED`…; Excel tốt nghiệp có `NOT_PASSED`. Số dòng và số tổng khớp. | A, B |
| E17 | Còn tiếng Anh và thuật ngữ kỹ thuật | `Invalid credentials or inactive account`, `Too many failed login attempts`, `Failed to fetch`, `Internal server error`, trang 404 mặc định, "điểm **lastScore**". | B |
| E18 | Khó đọc, thiếu nhãn | Chữ xanh chủ đạo trên trắng và chữ trắng trên nút xanh chỉ đạt khoảng **1,9–2,0:1** (chuẩn 4,5:1). Ô lọc ở Tổng quan, Sinh viên, Tiến độ, Tốt nghiệp không gắn nhãn; nhiều chữ dưới 12 px. | B |

## 6. Lỗi P3

| Mã | Vấn đề |
|---|---|
| E19 | Ngày sinh hiện dạng `2003-01-01`. |
| E20 | Bộ lọc lớp ở Cảnh báo bị trùng (CSDL A: `ITK46A` hai lần). |
| E21 | Cố vấn thấy thoáng nhãn "Quản trị viên / Quản trị hệ thống" khi trang đang tải. |
| E22 | Vai trò thử chỉ xem bị gọi là "Giáo vụ Khoa", thấy "Dashboard Quản trị Hệ thống". |
| E23 | Breadcrumb "Báo cáo" khác menu "Cảnh báo học tập"; 1 sinh viên hiện "0%"; xuất danh sách sinh viên chỉ có JSON. |
| E24 | Thông báo lỗi chưa đúng: lỗi 500 lại bảo "kiểm tra quyền"; thẻ Rèn luyện lỗi tải vẫn ghi "chưa có dữ liệu"; xác nhận đóng biểu mẫu ghi "Rời trang". |
| E25 | Trang 403 Phân quyền vẫn gọi 4 API bị từ chối và hiện "Mã lỗi: 403 Forbidden". |
| E26 | Trợ năng: menu di động không đóng bằng Escape, liên kết ẩn vẫn nhận focus; thẻ không có vai trò `tab`; tiêu đề cột thiếu `scope`; mọi trang cùng tiêu đề tab trình duyệt, hai `h1`. |
| E27 | Nhãn lớp dài chồng nhau ở biểu đồ tiến độ (tên lớp thử); ở 375 px ô chọn lớp của Tổng quan lấn khỏi khung. |
| E28 | Phiên: bật lại tài khoản thì token cũ dùng lại được đến khi hết hạn; dùng lại refresh token cũ bị từ chối nhưng phiên mới không bị thu hồi; vài API kiểm dữ liệu trước khi kiểm quyền. |

## 7. Điểm cần bạn biết (chưa tính là lỗi)

- CSDL A: 410/411 hồ sơ can thiệp mở chưa được phân công; 1 hồ sơ mở thuộc sinh viên đã rời lớp.
- Hồ sơ khoá API công khai (AT01 của báo cáo 03/11) chưa được kiểm lại, coi như còn mở.

## 8. Chưa kiểm hoặc kiểm một phần

- Nợ tích lũy chỉ kiểm tính nhất quán của ngưỡng, **chưa tính lại độc lập**; tiến độ và tốt nghiệp chưa tính lại từng môn. Không chọn tay 20 hồ sơ như kế hoạch vì đã đối chiếu cảnh báo toàn bộ.
- Đợt hiện không có sinh viên "đủ điều kiện" nên nhánh này chưa được kiểm trên CSDL A.
- Không chạy lại runner BI/NV của đợt 03/11 (chỉ unit test); không đọc lại PDF CTĐT.
- Chưa bấm chạy đợt đánh giá từ giao diện; chưa lưu thay đổi ở CTĐT, kế hoạch, vai trò, cấu hình.
- Giao diện xem trên CSDL B; lỗi chỉ thấy ở A được kiểm qua API/CSDL.
- Chưa kiểm Firefox/Safari, trình đọc màn hình, tải đồng thời; chưa mở tệp bằng Excel.
- Chưa xác định lỗi nào do thay đổi chưa commit, trừ E02 (có từ bản commit).

## 9. Thay đổi trong môi trường thử và thứ tự sửa đề xuất

Chỉ trong hai CSDL thử: tạo tài khoản `qa.admin` (A); đặt mật khẩu thử, tạo và xoá mềm `TEST-QA-1126`, thêm một hoạt động can thiệp, sửa 2 dòng CTĐT và 1 hồ sơ can thiệp để tái hiện, thêm các bản ghi xuất tệp/nhật ký (B). Máy chủ và hai CSDL thử đã dừng. Dữ liệu và kịch bản nằm ở `.codex-qa/qa-20261126` trong worktree (khoảng 2,5 GB, không đưa vào Git).

1. **E01, E02, E03:** phạm vi nhỏ, sai rõ.
2. **E04:** sau khi bạn chốt phạm vi chức năng ghi.
3. **E05:** sau khi chốt quy tắc đóng hồ sơ.
4. **E06, E07–E10:** số liệu và trạng thái lỗi.
5. Các lỗi còn lại.

## 10. Kiểm lại sau đợt 0 (26/11/2026)

Đã sửa E01, E02, E03, E06, E29 và lỗi chọn kỳ hè trên nhánh `claude/system-testing-plan-2c403d`. Kiểm trên bản sao CSDL A, không ghi vào `cntt-portal`.

| Mục | Kết quả |
|---|---|
| Test | Backend 459 (458 đạt, 1 bỏ qua), frontend 71/71; typecheck đạt; lint 0 lỗi, số cảnh báo như trước (2 và 14) |
| Build | Đạt trên bản sao mã trong môi trường thử (webpack, như đợt trước). Build ngay trong worktree không chạy được vì worktree không có `node_modules` |
| E01 | Ô chọn hiện khóa, chương trình, năm học 2026–2027, HK01 ([ảnh](evidence-qa-20261126/dot0-grad-dialog.jpg)) |
| E02 | HK02 2025–2026 và HK01 2023–2024 ghi "Chưa có đợt". Sửa thêm: chỉ chọn năm học vẫn hiện đợt của năm khác (2023–2024 hiện 76/104 của đợt 2026–2027) |
| E03 | 2026–2027 ghi "Chưa đánh giá"; HK01 2023–2024 ghi kèm "351 chưa đánh giá" |
| Kỳ hè | Không còn lỗi; ghi "Xét theo kỳ chính HK02 2025-2026", nút chuyển kỳ hoạt động ([ảnh](evidence-qa-20261126/dot0-dash-summer.jpg)) |
| E06 | `CQ22CT-PM` 38 bắt buộc + 29 tự chọn, `CQ25CT` 24 + 16; không còn chữ tiếng Anh; dòng thiếu giờ hiện "—" ([ảnh](evidence-qa-20261126/dot0-program-CQ22CT-PM.jpg)) |
| E29 cờ | Điền lại cờ: đặt 169, bỏ 0; chạy lại 0/0; 2 dòng chỉ cứu xét không đánh dấu |
| E29 hồ sơ | 30/30 sinh viên nêu ở E29 hiện 2 lần theo quyết định ([ảnh](evidence-qa-20261126/dot0-profile-breached.jpg)) |
| Đợt đánh giá mới | Chạy lại HK02 2025–2026 trên bản sao: 7/8 phạm vi, 622 sinh viên; kết quả Điều 18 không đổi (0 khác biệt); chuỗi trong đợt khớp hồ sơ ở cả 622 |
| Giao diện | Không lỗi trang hay lỗi API; hồ sơ trên màn hình 390 px không tràn ngang |

**30 sinh viên ở E29 trong HK02 2025–2026:** 18 hệ thống tính chạm tiêu chí (đúng con số đã báo), hiện "+ 1 dự kiến"; 2 không chạm, chuỗi hiện tại 0; 10 chưa đủ căn cứ vì đợt không có tín chỉ đăng ký hoặc GPA kỳ.

**625 sinh viên đang theo dõi:** 18 ở mức nguy cơ buộc thôi học (2 quyết định + 1 dự kiến), 28 cần chú ý (18 gồm 1 quyết định + 1 dự kiến, 10 có 2 quyết định và kỳ sau chưa đủ căn cứ).

### Rà soát toàn nhánh

Một agent rà soát độc lập không thấy lỗi nghiêm trọng. Đã sửa thêm ba điểm, mỗi điểm có test chuyển từ trượt sang đạt:

- Đợt đã lưu chỉ ghi kỳ ban hành đến kỳ xét, để quyết định của kỳ sau không làm đợt cũ bị báo "dữ liệu đã đổi".
- Chi tiết quyết định không phải cảnh báo ghi "Quyết định khác", không còn "Khen thưởng / Khác".
- Dự kiến nằm sau một kỳ chưa đủ căn cứ ghi "chưa cộng dồn", không viết "+ 1 dự kiến".

Sau ba sửa này đã chạy lại phép so đợt đánh giá trên bản sao (kết quả như dòng "Đợt đánh giá mới"); giao diện không kiểm lại.

Để sau: hồ sơ sinh viên đọc rộng hơn mức cần (chưa ảnh hưởng ở quy mô hiện tại); lệnh điền cờ không kiểm đủ trường của xác minh tay; hồ sơ có thể lấy nhầm đợt chạy theo bộ quy tắc cũ; chưa đánh dấu kỳ hiện tại thì kỳ đang học bị coi là đã chốt; quyết định chỉ nhận ra qua tên loại không làm kỳ được tính là đã ban hành.

### Việc người vận hành cần làm trên CSDL thật

1. Xem thử: `npm run db:backfill-warning-flags` (trong `apps/backend`); kiểm dòng "Cơ sở dữ liệu" đúng đích.
2. Ghi: `npm run db:backfill-warning-flags -- --apply`.
3. Đợt đã lưu giữ nguyên kết quả cũ (bộ tính v26). Muốn chuỗi mới trong danh sách cảnh báo thì chạy đánh giá lại.

### Còn lại, chưa sửa trong đợt này

- Tổng quan khi không lọc kỳ: tiêu đề ghi HK02 2025–2026 nhưng thẻ tốt nghiệp lấy đợt HK01 2026–2027 (có từ trước; thuộc bộ chọn kỳ dùng chung ở đợt 2).
- Sinh viên không đăng ký học phần ở kỳ chưa ban hành quyết định đang là "chưa đủ căn cứ"; xử lý ở tín hiệu trong kỳ (đợt 3).
- Một phạm vi đã lưu của HK02 2025–2026 không chạy lại được: "Khóa sinh viên không thuộc chương trình đào tạo đã chọn" (kiểm tra có từ trước đợt này).
- E04, E05, E07–E28.

## 11. Kiểm lại sau đợt 1a (26/11/2026)

Đã sửa E04 (dữ liệu của Trường chỉ đọc). Kiểm trên bản sao CSDL A.

| Mục | Kết quả |
|---|---|
| Test | Backend 462 (461 đạt, 1 bỏ qua), frontend 73/73; typecheck đạt; lint 0 lỗi, số cảnh báo như trước |
| Migration | Chạy trên bản sao: quyền 39 → 25, lượt gán quyền 89 → 62; dữ liệu học vụ không đổi |
| API đã bỏ | Gọi bằng quản trị: 404 hoặc 405; số dòng và thời điểm cập nhật dữ liệu Trường không đổi |
| Việc của hệ thống | Tạo phiên bản, khoá, lưu trữ kế hoạch đào tạo; lưu quyền vai trò; xuất danh sách sinh viên chạy được; đường chốt điểm còn hoạt động (kỳ hè bị từ chối 422 như quy tắc) |
| Giao diện | Sinh viên, hồ sơ, Đào tạo (năm, kỳ, học phần, khóa, lớp, kế hoạch), chi tiết CTĐT không còn nút ghi và có dòng "chỉ xem"; nút chốt điểm và "Tạo Kế hoạch mới" còn ([ảnh](evidence-qa-20261126/dot1a-academics-terms.jpg)) |

Việc người vận hành cần làm trên CSDL thật: trong thư mục gốc chạy `npm run db:deploy`, rồi build lại và khởi động lại backend và frontend.


## 12. Kiểm lại sau đợt 1b (26/11/2026)

Đã thay lệnh nạp xoá trắng bằng cập nhật theo khác biệt, có nút trên trang Cấu hình và lịch sử. Kiểm trên bản sao mới của CSDL A với nguồn giả lập tại máy; chưa gọi nguồn thật và chưa chạm CSDL thật.

| Mục | Kết quả |
|---|---|
| Migration | Hai migration (1a, 1b) chạy sạch trên bản sao mới |
| Xem trước | 477 thay đổi; chỉ bảng lượt cập nhật và lịch sử được ghi; giải thích từng nhóm trong [báo cáo lần đầu](dong-bo-lan-dau-2026-11-26.md) |
| Áp dụng lần 1 | Hoàn tất trong 79 giây, bốn bước tính lại đều đạt. Không dòng nào bị đổi ở: tài khoản, phân quyền, phân công cố vấn, chính sách, quy tắc tốt nghiệp, kế hoạch đào tạo, đợt đánh giá cũ, cột tiến độ khoá, ngày và chốt điểm học kỳ |
| Phát sinh do tính lại | 49 đợt cảnh báo (7 học kỳ), 13 đợt tiến độ, 7 đợt tốt nghiệp, 324 sự kiện phát hiện. 409 hồ sơ hỗ trợ chỉ đổi liên kết tới đợt mới và thời điểm; trạng thái, ghi chú, người phụ trách không đổi |
| Áp dụng lần 2 | 0 thay đổi; ngoài dòng lượt cập nhật, 57 bảng còn lại không đổi |
| Hai lượt cùng lúc | Một lượt 202, một lượt 409 `SYNC_ALREADY_RUNNING` |
| Mất nguồn giữa chừng | Lượt "Thất bại" ở sinh viên 150/625; không dữ liệu nào đổi |
| Khởi động lại máy chủ khi đang chạy | Trong 2 phút đầu lượt dở vẫn giữ chỗ (409), sau đó thành "Thất bại" và chạy lại được |
| API | Chưa đăng nhập 401; mã lượt sai 400; không có 404; chế độ hoặc danh sách lớp sai 422; cố vấn gọi 403 |
| Giao diện | [Panel](evidence-qa-20261126/dot1b-panel.jpg), [đang chạy](evidence-qa-20261126/dot1b-running.jpg), [chờ xác nhận](evidence-qa-20261126/dot1b-needs-confirmation.jpg), [thay đổi](evidence-qa-20261126/dot1b-history-changes.jpg), [điện thoại](evidence-qa-20261126/dot1b-mobile.jpg), [quyền](evidence-qa-20261126/dot1b-rbac.jpg). Tắt một lớp thì hệ thống hỏi trước khi gỡ. Cố vấn chỉ thấy dòng "Dữ liệu cập nhật lúc …", không có nút và không có mục Cấu hình |
| Test | Backend 507 (506 đạt, 1 bỏ qua), frontend 79/79, typecheck đạt (sau khi sửa theo rà soát) |

**Rà soát độc lập và sửa**

Không có lỗi nghiêm trọng; bốn lỗi quan trọng đã sửa, mỗi lỗi có test:

1. Nguồn trả rỗng cho riêng một sinh viên hoặc một lớp – học kỳ thì dữ liệu của họ bị xoá mà không hỏi. Nay dừng chờ xác nhận.
2. Xác nhận cập nhật bỏ qua mọi kiểm tra ở lần lấy nguồn mới. Nay xác nhận chỉ cho phép gỡ đúng những dòng đã xem; có thêm dòng thì hỏi lại.
3. Bấm "Chạy lại tính toán" hai lần cùng lúc thì tính hai lượt song song. Nay chỉ một lượt được nhận.
4. Tính lại tốt nghiệp chỉ làm mới một đợt cho mỗi khóa – chương trình. Nay làm mới theo từng chuyên ngành và đối tượng xét.

Kiểm lại trên bản sao: tắt một lớp thì chờ xác nhận và chưa ghi gì; xác nhận thì gỡ 57 sinh viên; bật lại thì khôi phục đủ số dòng, mã nội bộ sinh viên và ngày chốt điểm không đổi; chạy thêm lần nữa 0 thay đổi. Giao diện sau sửa chưa chụp lại.

Còn lại (mức nhỏ, chưa sửa):

- Lượt chạy bị coi là đã chết sau 2 phút im lặng vẫn có thể ghi đè trạng thái nếu thực ra còn sống.
- Máy chủ dừng đúng lúc vừa ghi xong dữ liệu thì lượt bị ghi "Thất bại" và không có nút tính lại.
- Hai dòng miễn giảm trùng mã của một sinh viên thì chỉ giữ dòng sau.
- Đợt cảnh báo đang chạy dở được tính là đạt ở bước tính lại.
- Dòng "Đang cập nhật dữ liệu…" hiện cả khi chỉ xem trước; lượt xem trước không báo trước việc bảng sẽ co lại.
- Lịch sử thay đổi chứa dữ liệu cá nhân và chưa có hạn lưu.
- Tên loại quyết định lấy theo dòng đầu tiên của nguồn nên có thể đổi khi danh sách lớp đổi.

**Khối tốt nghiệp (đã quyết và đã sửa):** theo đúng nguồn thì 521 sinh viên K47–K49 mất hai học phần tốt nghiệp (18 TC). Đã thêm quy tắc đọc theo tài liệu của Trường, không ghi vào CSDL. Trên bản sao, tiến độ của 625 sinh viên không khác trước khi cập nhật và đợt tốt nghiệp mới có đủ hai học phần. Hai quy tắc nhỏ còn thiếu ở mục 3 của báo cáo lần đầu. Test backend sau thay đổi: 512 (511 đạt, 1 bỏ qua).

**Ghi nhận thêm**

- Một lần máy chủ giao diện bị ngắt kết nối với máy chủ nền khi hỏi lịch sử (lỗi 500 qua bước chuyển tiếp); trang tự hỏi lại và chạy tiếp.
- Mỗi lượt chờ xác nhận hoặc xem trước đều lưu danh sách thay đổi (tắt một lớp: 9.856 dòng); lịch sử sẽ lớn dần.
- Các lệnh bổ sung tay (`add-graduation-courses-to-programs.cjs`, `fix-training-program-semesters.cjs`, `update-elective-credits.cjs`) ghi dữ liệu nguồn không có; lần cập nhật sau sẽ hoàn lại. Không nên chạy nữa.

**Việc người vận hành cần làm trên CSDL thật, theo thứ tự**

1. Sao lưu CSDL.
2. Dừng backend. Chạy `npm install` nếu cần, `npm run db:deploy`, `npm run db:generate`, build lại và khởi động backend, frontend.
3. Đặt `APIDOG_SOURCE_API_KEY` trong `apps/backend/.env.local`. Khoá cũ đã nằm công khai trên trang tài liệu nên đổi khoá mới.
4. Bấm **Kiểm tra thay đổi** (hoặc `npm run db:sync`), đối chiếu với báo cáo lần đầu.
5. Danh sách thay đổi đúng như mong đợi thì bấm **Cập nhật dữ liệu** rồi xác nhận. Lần này tự đặt lại cờ cảnh báo của đợt 0.

## 13. Kế hoạch chuyên ngành K48 (26/11/2026)

Lần cập nhật đầu trên CSDL thật (17:31) đạt 477 thay đổi, trùng bản sao, bốn bước tính lại đều đạt. Sau đó thấy ba kế hoạch học kỳ 2 của K48 (`CQ24CT-MMT`, `CQ24CT-PM`, `CQ24CT-KHDL`) trỏ tới chương trình đã bị ẩn vì nguồn không có sinh viên hay học phần.

Đã sửa theo quyết định của người dùng:

- Cập nhật dữ liệu không ẩn chương trình đang có kế hoạch đào tạo chưa lưu trữ; chương trình đã bị ẩn được hiện lại ở lần cập nhật tiếp theo (ghi trong lịch sử là "Khôi phục"). Việc giữ này không tính vào ngưỡng bảng co lại.
- Chương trình chuyên ngành K48 mà nguồn không liệt kê học phần nào được bổ sung 7 học phần học kỳ 6 theo Kế hoạch giảng dạy 2026–2027 khi đọc để tính, hiển thị tiến độ, khoá và sao chép kế hoạch. Không ghi vào CSDL. Nguồn có bất kỳ học phần nào cho chương trình thì chỉ theo nguồn.

| Kiểm trên bản sao của CSDL thật sau cập nhật | Kết quả |
|---|---|
| Cập nhật lần kế tiếp | 3 thay đổi (khôi phục 3 chương trình), không hỏi xác nhận; lần sau nữa 0 |
| Chương trình dùng để tính, 3 chương trình K48 | 47 học phần mỗi chương trình, giống hệt trước lần cập nhật đầu |
| Kế hoạch học kỳ 6 | Bản dự thảo KHDL khoá được; MMT, PM tạo phiên bản mới và khoá được |
| Tiến độ hiển thị của 625 sinh viên | 0 khác biệt |
| Test backend | 516 (515 đạt, 1 bỏ qua) |

Chưa kiểm trên giao diện. Trang Đào tạo chỉ hiện dữ liệu nguồn nên ba chương trình này sẽ hiện không có học phần.

Việc cần làm trên máy chạy thật: dừng backend, `npm run build:backend`, khởi động lại, rồi bấm **Cập nhật dữ liệu** một lần.
