# Kế hoạch sửa theo đánh giá vai người dùng (28/11/2026)

Căn cứ: [đánh giá theo vai](../../reports/DANH_GIA_THEO_VAI_2026-11-28.md). Số trong ngoặc là số dòng ở mục 3 của báo cáo đó.

**Chốt thêm ngày 28/11/2026** (sau khi lập kế hoạch):
- Mốc buộc thôi học theo [Thông báo 1270](../../1270_TB-DHDL%20Thong%20bao%20xu%20ly%20hoc%20vu%20hoc%20ky%20II_2024-2025.pdf): từ 2 học kỳ liên tiếp, thay cho mốc 3 chốt ngày 27/11 (đợt F, Task 8).
- Trang tốt nghiệp làm theo hướng A: [thiết kế](../specs/2026-11-28-xet-tot-nghiep-khoa-cuoi-design.md) (đợt K).

Giữ nguyên từ [kế hoạch 27/11](2026-11-27-sua-phan-con-lai.md): dữ liệu nào không có trong APIdog thì không hiện; không ghi vào CSDL `cntt-portal`; chỉ kiểm trên bản sao.

## 1. Cần bạn quyết

Kế hoạch đang viết theo cột "Đề xuất". Chỉ câu 0 và 1 chặn đợt F; các câu sau trả lời khi tới đợt cũng được.

| # | Câu hỏi | Đề xuất | Cách khác | Đợt |
|---|---|---|---|---|
| 0 | Đợt E chưa commit và đụng cùng tệp với đợt F. Làm sao? | Commit đợt E và các báo cáo trước, rồi làm F | Gộp E và F vào một lần commit sau | F |
| 1 | Cấu hình ngưỡng có coi trạng thái rèn luyện `1` là "đã công nhận" như phần còn lại của hệ thống? | Có. Hai tiêu chí vẫn tắt cho đến khi Quản trị tự bật và lưu | Giữ khoá, chỉ viết lại lời giải thích | F |
| 2 | Dòng "Phát hiện cảnh báo mới" lặp lại | Không ghi thêm khi cùng kỳ, cùng mức; dòng cũ gộp lúc hiển thị, không xoá | Chỉ gộp lúc hiển thị | G |
| 3 | "Mới nhất" mỗi trang một kỳ | Mỗi trang giữ cách chọn kỳ, ô chọn ghi rõ kỳ đang hiện | Ép mọi trang về cùng một kỳ | H |
| 4 | Số lớn trên thẻ tốt nghiệp | **Đã chốt theo hướng A:** số sinh viên đủ yêu cầu, chỉ tính khóa cuối | — | K |
| 5 | Khoa có được phân công cố vấn không? | Không đổi quyền. Ghi "do Quản trị phân công"; vai không xử lý thấy nút "Xem" kèm lý do | Cho Ban chủ nhiệm Khoa phân công | I |
| 6 | Xét tốt nghiệp cho cả khóa năm đầu | **Đã chốt theo hướng A:** vẫn đánh giá mọi nhóm, trang chỉ hiện khóa cuối | — | K |
| 7 | Với mốc 2, chuỗi cảnh báo không còn mức "Cần chú ý". Có thêm tín hiệu cho người đã 1 lần cảnh báo? | Chưa; xem số sau đợt F rồi quyết | Thêm ngay trong đợt F | F |

## 2. Các đợt

| Đợt | Việc | Tệp chính | Xong khi |
|---|---|---|---|
| **F. Sửa chỗ nói sai và mốc thôi học** (1, 2, 3, 5, 6, 7, 8, 12) | Câu kết luận tốt nghiệp; điểm rèn luyện đã công nhận; câu ở thẻ chuỗi cảnh báo; dòng lịch sử mất tên; chữ "toàn khoa", "toàn trường", "cập nhật thông tin"; câu nợ lặp; tên bộ lọc mức; mốc buộc thôi học theo Thông báo 1270 | Xem [kế hoạch chi tiết](2026-11-28-dot-f-sua-cho-sai.md) | Mỗi mục có test; số trên bản sao chỉ đổi ở hai mã tín hiệu chuỗi cảnh báo |
| **K. Xét tốt nghiệp khóa cuối** (10 một phần, 11) | Đổi tên trang; chỉ hiện khóa cuối; mục "Môn còn vướng"; cột "Còn vướng gì"; chi tiết gọn, xếp môn theo học kỳ, liên kết sang Tiến độ; thẻ Tổng quan | Trang `graduation-forecast`, `ForecastDetail.tsx`, `dashboard-cards.ts`, thêm một API tổng hợp | Số khớp mục Nghiệm thu của [thiết kế](../specs/2026-11-28-xet-tot-nghiep-khoa-cuoi-design.md). **Đã viết mã, rà và kiểm trên bản sao 28/11/2026, đã commit 34f9418, gộp và đang chạy:** [kế hoạch chi tiết](2026-11-28-dot-k-xet-tot-nghiep.md), [kết quả](../../reports/KET_QUA_SUA_DOT_K_2026-11-28.md) |
| **G. Lịch sử hỗ trợ** (4) | Ngừng ghi dòng trùng; gộp dòng cũ kèm số lần; nhật ký chia theo từng đợt hỗ trợ | `intervention-cases.ts` (phần đồng bộ hồ sơ), `warning-history.ts`, `StudentWarningWorkspace.tsx` | Tính lại hai lần không thêm dòng; hồ sơ nhiều đợt thấy ranh giới từng đợt. **Đã viết mã, rà và kiểm trên bản sao 28/11/2026, đã commit e27c035, gộp và đang chạy:** [kế hoạch chi tiết](2026-11-28-dot-g-lich-su-ho-tro.md), [kết quả](../../reports/KET_QUA_SUA_DOT_G_2026-11-28.md) |
| **H. Mốc và tên** (9, 10, 13) | Ô chọn kỳ ghi kỳ đang hiện; ghi "năm thứ 4 theo tín chỉ tích lũy"; danh sách cảnh báo: bỏ cột "Cập nhật", chỉ hiện "Theo dõi tiếp" khi có dữ liệu, lọc kỳ chỉ liệt kê kỳ có kết quả, trong cùng mức xếp theo số lý do | `TermSelect.tsx`, `use-term-choice.ts`, `ThesisList.tsx`, `thesis-eligibility.ts`, `reports/page.tsx` | Bốn trang ghi rõ kỳ; cùng một số không còn hai cách hiểu. **Đã viết mã và kiểm trên bản sao 28/11/2026, đã commit, gộp và chạy 29/11/2026, chưa push:** [kế hoạch chi tiết](2026-11-28-dot-h-moc-va-ten.md), [kết quả](../../reports/KET_QUA_SUA_DOT_H_2026-11-28.md) |
| **I. Việc theo vai** | Cố vấn: khối "Cần liên hệ" trên Tổng quan (hồ sơ quá hạn và tín hiệu khẩn), bảng tín hiệu dạng thẻ trên điện thoại. Khoa: nút theo vai, xuất Excel/PDF và cột cố vấn ở Tín hiệu sớm. Chung: cột đủ/chậm ở Tiến độ và lọc ngay khi chọn; GPA, tín chỉ nợ, cố vấn ở danh sách sinh viên; thống nhất tên mức; lọc "nghỉ học" | `dashboard/page.tsx`, `EarlySignals.tsx`, API `academic-warnings/signals`, `StudentProgressLookupTab.tsx`, `students/page.tsx` | Bốn vai làm được việc mà không phải đổi trang; 375 px không cuộn ngang. **Đã viết mã, rà và kiểm trên bản sao 29/11/2026, đã commit, gộp và chạy 29/11/2026, chưa push:** [kế hoạch chi tiết](2026-11-28-hoan-thien-he-thong.md), [kết quả](../../reports/KET_QUA_HOAN_THIEN_2026-11-28.md) |
| **J. Dọn thông tin thừa** | Hồ sơ: bỏ "Số lượt học phần đã tải", chỉ hiện tab học phí khi có dữ liệu, ẩn kỳ chưa có điểm rèn luyện, một cách viết học kỳ, bỏ giờ vô nghĩa; viết lại chữ kỹ thuật; Đào tạo: trạng thái tiếng Việt, ẩn cột trùng, gom kế hoạch lưu trữ; Phân quyền: ẩn "Chưa có email", sửa mô tả vai CTSV; ẩn thẻ tốt nghiệp với vai không có quyền xem | `students/[id]/page.tsx`, `academics/page.tsx`, `rbac/page.tsx`, `dashboard/page.tsx` | Không còn mục trống hay chữ tiếng Anh ở các trang này. **Đã viết mã, rà và kiểm trên bản sao 29/11/2026, đã commit, gộp và chạy 29/11/2026, chưa push:** [kế hoạch chi tiết](2026-11-28-hoan-thien-he-thong.md), [kết quả](../../reports/KET_QUA_HOAN_THIEN_2026-11-28.md) |

Thứ tự F → K → G → H → I → J. F không phụ thuộc quyết định nào ngoài câu 0 và 1. Đợt K và G đến J có kế hoạch chi tiết riêng trước khi viết mã.

## 3. Không làm

| Mục trong báo cáo | Lý do |
|---|---|
| Hình thức hỗ trợ: phụ huynh, đơn cam kết, đơn cứu xét; ô kết quả riêng | Đã loại 27/11 vì nguồn không có; kết quả ghi trong ghi chú, việc khác chọn "Khác" |
| Ghi điều kiện tốt nghiệp chưa xét (ngoại ngữ, tin học, hình sự) | Đã loại 27/11: không có dữ liệu thì không hiện |
| Vai sinh viên | Ngoài phạm vi hệ thống hiện tại |
| Xoá ghi chú thử, khoá tài khoản demo trong dữ liệu thật | Bạn tự làm trên ứng dụng; kế hoạch không ghi vào CSDL thật |

## 4. Cách làm

Mỗi đợt: viết test thấy trượt rồi sửa; chạy toàn bộ test, kiểm kiểu, lint, build; kiểm trên bản sao CSDL rồi xoá bản sao; ghi báo cáo kết quả. Commit, gộp và chạy khi bạn yêu cầu.
