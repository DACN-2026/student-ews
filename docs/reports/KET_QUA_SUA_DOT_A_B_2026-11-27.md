# Kết quả sửa đợt A và B (27/11/2026)

Theo [kế hoạch sửa phần còn lại](../superpowers/plans/2026-11-27-sua-phan-con-lai.md). Quy tắc áp dụng: dữ liệu không có trong APIdog thì không hiện. Chưa commit, chưa gộp, chưa đưa lên bản đang chạy.

## Đợt A: số liệu và mục trống

| Mã | Trước | Sau | Đã kiểm |
|---|---|---|---|
| E08 | Không lọc kỳ và chọn đúng kỳ đó ra hai bộ số | Không lọc tức là chọn kỳ đánh giá mới nhất; thẻ tốt nghiệp ghi "Chưa có đợt" và có đường dẫn sang đợt gần nhất | Trên bản sao hai cách gọi cho kết quả trùng nhau (chỉ khác giờ tạo) |
| E09 | Kỳ cũ tính cả người chưa nhập học | Chỉ tính khóa đã nhập học | HK01: 2022–2023 104, 2023–2024 275, 2024–2025 384, 2025–2026 624 sinh viên |
| — | Năm học có cột "Thời gian" luôn trống | Bỏ cột | Xem trên bản sao |
| — | Quyết định: cột "Học kỳ áp dụng" trống | Hiện đúng học kỳ; "Người ký" chỉ hiện khi nguồn có, không còn tự điền "Ban Giám hiệu" | Hồ sơ thử: 2/2 dòng có học kỳ |
| — | Danh sách sinh viên: cột "Ngày sinh" luôn "—" dù cả 625 người đều có ngày sinh (phát hiện khi kiểm lại) | Đọc đúng trường máy chủ gửi | 20/20 dòng đầu có ngày sinh |

## Đợt B: lỗi còn lại

| Mã | Sau khi sửa | Đã kiểm |
|---|---|---|
| S5 | Mở trang Cảnh báo chỉ đọc. Chốt điểm chỉ làm tay ở Đào tạo → Học kỳ | Mở mọi trang chính trên bản sao: không gửi lệnh ghi nào |
| S6, E23 | Tỷ lệ chưa trọn ghi ">99%" hoặc "<1%"; mỗi tổng số sinh viên ghi rõ tính những ai; breadcrumb đã khớp | Test và ảnh |
| S10 | Mỗi điều kiện tín chỉ nêu tên riêng, không lặp phần tự chọn | Test. Đợt đã lưu giữ câu cũ đến lần đánh giá sau |
| E16 | Tệp xuất của đợt cảnh báo đã lưu ghi bằng chữ, không ghi mã | Test |
| E17 | Các câu từ chối và lỗi cập nhật dữ liệu của máy chủ đã sang tiếng Việt; lỗi trạng thái kế hoạch trả đúng 404/422 thay vì nhận dạng theo câu chữ | Test quét mã; gọi thử trên bản sao |
| E18 | Ô lọc có tên cho trình đọc màn hình; không còn chữ dưới 12 px (tương phản đã sửa ở đợt trước) | Đo 10 trang ở 1440 và 375 px |
| E24 | Hỏi "Đóng và bỏ các thay đổi này?" khi đóng biểu mẫu | Test |
| E25 | Trang bị chặn không ghi mã quyền | Test |
| E26 | Thẻ có vai trò `tab`; tiêu đề cột có `scope`; một `h1`; mỗi trang một tên thẻ trình duyệt; menu di động ẩn khỏi bàn phím và đóng bằng Escape | Đo trên bản sao |
| E27 | Nhãn lớp dài được rút gọn trong biểu đồ; ô chọn lớp không lấn khung | Không trang nào tràn ngang ở 375 px; tên lớp dài chỉ kiểm bằng test |
| E28 | Khoá tài khoản thì kết thúc mọi phiên; dùng lại refresh token đã đổi (quá 10 giây) thì kết thúc cả phiên; 11 API kiểm quyền trước khi đọc dữ liệu gửi lên | Trên bản sao: mở khoá xong phiên cũ vẫn 401; dùng lại sau 11 giây làm phiên mới 401; cố vấn và người chưa đăng nhập nhận 403, 401 |

Khoảng chờ 10 giây ở E28 để hai thẻ trình duyệt làm mới cùng lúc không làm đăng xuất.

## Kiểm tự động

Backend 596 đạt, 0 trượt, 1 bỏ qua; frontend 153/153; typecheck đạt; lint 0 lỗi (2 cảnh báo backend, 14 frontend, đều có từ trước); build đạt cả hai.

## Chưa kiểm, chưa làm

- Chưa xem lại trên màn hình: câu hỏi đóng biểu mẫu, trang bị chặn quyền, tệp xuất.
- Đổi mật khẩu cho tài khoản khác chưa kết thúc các phiên đang mở của tài khoản đó (ngoài phạm vi E28).
- Các hàm nhập dữ liệu không còn được gọi (sinh viên, quyết định, học phí) vẫn còn câu tiếng Anh.
- Lỗi nhỏ ghi từ trước: câu báo lỗi chung ở hồ sơ hỗ trợ và tiến độ; ô "Học kỳ lộ trình (1 - 8)" của kế hoạch vẫn nhận 9.
- Đợt C, D, E của kế hoạch: chưa làm, cần kế hoạch chi tiết trước.

Kiểm trên bản sao CSDL, không ghi vào `cntt-portal`. Bản sao đã xoá sau khi kiểm.
