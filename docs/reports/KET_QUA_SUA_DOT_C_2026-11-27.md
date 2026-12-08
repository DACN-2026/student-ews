# Kết quả đợt C: bộ chọn học kỳ dùng chung và bảng điểm theo học kỳ đã học (27–28/11/2026)

Theo [kế hoạch đợt C](../superpowers/plans/2026-11-27-dot-c-ky-va-bang-diem.md). Đã commit, gộp và chạy ở `b900976`; bản đang chạy mới kiểm khi chưa đăng nhập. Không đổi cấu trúc CSDL, không ghi vào `cntt-portal`.

## Đã làm

| Phần | Sau khi sửa |
|---|---|
| Chọn học kỳ | Tổng quan, Tiến độ, Cảnh báo, Tốt nghiệp dùng chung một ô chọn. Kỳ nằm trên địa chỉ trang (`?term=2025-2026-HK02`), giữ khi đổi trang bằng menu và khi tải lại |
| Mặc định | Mỗi trang giữ mặc định cũ; Tiến độ ghi rõ mốc đang tính |
| Kỳ hè | Cảnh báo và Tốt nghiệp ghi "xét theo kỳ chính …" kèm nút chuyển; không gọi dữ liệu đánh giá |
| Kỳ chưa có kết quả | Cảnh báo ghi "Chưa đánh giá", không cho xuất tệp; Tốt nghiệp ghi "Chưa có đợt …" kèm nút sang kỳ gần nhất có đợt |
| Tổng quan | Một ô học kỳ thay cho hai ô "Năm học" và "Học kỳ" (không còn lọc "cả năm học") |
| Bảng điểm | "Theo học kỳ đã học" (mặc định): đủ mọi lượt, kỳ hè nằm sau kỳ chính, "Sau hè: …", "lần học thứ N", năm đào tạo, nhãn cảnh báo, quyết định trong kỳ, học phần công nhận chưa gắn kỳ. "Theo chương trình đào tạo": như cũ, bỏ khối "Tổng kết học kỳ" |
| Vắng thi | "Vắng thi — Trường ghi không đạt" |
| Hồ sơ | Bỏ tab "Đăng ký học phần" (trùng bảng điểm) |

## Lỗi phát hiện khi kiểm, đã sửa

| Lỗi | Sau khi sửa |
|---|---|
| Kỳ chưa đánh giá vẫn có nút xuất Excel/PDF, tệp sẽ ghi 0 sinh viên cảnh báo | Ẩn nút xuất ở kỳ chưa đánh giá, như kỳ hè |
| Tổng kết kỳ thiếu GPA hoặc tín chỉ đạt (583 dòng kỳ chính, 5 dòng kỳ hè thiếu GPA) hiện dấu "—" | Chỉ hiện số Trường có ghi |

## Đối chiếu trên bản sao

**Số liệu trước và sau.** 27 lượt gọi (Tổng quan, Tiến độ, Cảnh báo, Tốt nghiệp) cho cùng số trước và sau. Chỉ chữ số thập phân cuối của đường xu hướng GPA dao động (trùng đến 9 chữ số): máy chủ cộng các dòng theo thứ tự không cố định, đã có từ trước.

**Khớp ở cùng kỳ.** Tổng quan so với ba trang, 9 kỳ chính, không lệch mục nào.

| Kỳ | Tiến độ: tổng / đúng tiến độ / chậm / chưa rõ | Cảnh báo | Tốt nghiệp: tổng / đủ điều kiện / chờ điểm |
|---|---|---|---|
| HK01 2022–2023 | 104 / 89 / 14 / 1 | 27 | Chưa có đợt |
| HK02 2022–2023 | 104 / 79 / 24 / 1 | 41 | Chưa có đợt |
| HK01 2023–2024 | 275 / 202 / 70 / 3 | 108 | Chưa có đợt |
| HK02 2023–2024 | 274 / 175 / 96 / 3 | 135 | Chưa có đợt |
| HK01 2024–2025 | 384 / 213 / 170 / 1 | 192 | Chưa có đợt |
| HK02 2024–2025 | 384 / 199 / 184 / 1 | 212 | Chưa có đợt |
| HK01 2025–2026 | 624 / 338 / 285 / 1 | 289 | Chưa có đợt |
| HK02 2025–2026 | 623 / 294 / 328 / 1 | 324 | Chưa có đợt |
| HK01 2026–2027 | 623 / 300 / 322 / 1 | Chưa đánh giá | 104 / 0 / 76 |

**Bảng điểm kỳ hè.** Cả 138 sinh viên có học hè: lượt học trong bảng điểm mới bằng danh sách điểm và bằng truy vấn đếm độc lập, không lệch ai. Tổng 6.804 lượt, trong đó 347 lượt kỳ hè và 557 lượt học lại; 181 khối kỳ hè (179 có số nợ còn lại, 180 có tín chỉ tích lũy). Lượt gọi chậm nhất 100 ms.

**Quyền.** Cố vấn xem bảng điểm sinh viên lớp mình: 200; sinh viên ngoài lớp: 404; chưa đăng nhập: 401.

**Giao diện** (quản trị và cố vấn, 1440 và 375 px): giữ kỳ khi đổi trang và tải lại; kỳ hè, kỳ chưa đánh giá, địa chỉ sai hoặc kỳ tương lai; hai cách xem bảng điểm. Không lỗi console, không tràn ngang. Khi danh sách học kỳ tải lỗi, cả bốn trang báo lỗi kèm "Thử lại", không hiện số nào.

## Kiểm tự động

Backend 609 đạt, 0 trượt, 1 bỏ qua; frontend 170/170; typecheck đạt; lint 0 lỗi (2 cảnh báo backend, 14 frontend, như trước đợt C); build đạt cả hai.

## Chưa kiểm, còn lại

- Chưa mở tệp Excel/PDF xuất ra; chỉ kiểm nút xuất hiện đúng chỗ.
- Mới kiểm hai vai quản trị và cố vấn học tập.
- Gọi thẳng đường xuất tệp của máy chủ cho kỳ chưa đánh giá vẫn ra tệp ghi 0; trên màn hình không còn đường tới đó.
- Tiêu đề trang Cảnh báo vẫn ghi tên kỳ đang chọn dù kỳ đó chưa đánh giá (dòng ngay dưới nói rõ).
- Khối kỳ hè chỉ có quyết định vẫn hiện hai câu "chưa có tổng kết", "không có lượt học".
- Ở 375 px, bảng điểm phải cuộn ngang mới thấy cột "Kết quả".
- Khi danh sách học kỳ tải lỗi, ô chọn hiện "Mới nhất" dù địa chỉ đang ghi một kỳ.
- Khi tổng kết kỳ hè không ghi tín chỉ tích lũy, năm đào tạo tính theo kỳ chính.
- Đợt D, E của kế hoạch: chưa làm, cần kế hoạch chi tiết trước.

Kiểm trên bản sao CSDL. Bản sao và máy chủ kiểm thử đã dọn sau khi kiểm.
