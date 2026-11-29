# Kết quả đợt H: Mốc và tên

Ngày kiểm: 28/11/2026. Kế hoạch: `docs/superpowers/plans/2026-11-28-dot-h-moc-va-ten.md`.
Kiểm trên bản sao cơ sở dữ liệu, nguồn dữ liệu bị tắt. Dữ liệu là bộ giả lập. Bản gốc chỉ được đọc. Mã đã commit ngày 29/11/2026, chưa gộp, chưa chạy ở bản đang dùng.

## 1. Đã đổi

| Chỗ | Trước | Sau |
|---|---|---|
| Ô chọn kỳ ở Tổng quan, Cảnh báo, Xét tốt nghiệp | "Mới nhất" | "Mới nhất · Học kỳ 2 · 2025–2026" (kỳ của số đang hiện); chưa tải xong hoặc tải lỗi thì chỉ ghi "Mới nhất" |
| Ô chọn kỳ ở Tiến độ đào tạo | "Mới nhất" và một dòng chữ bên cạnh | "Mới nhất · trước Học kỳ 1 · 2026–2027"; dòng chữ chỉ còn khi chọn một kỳ |
| Thẻ Tiến độ trên Tổng quan | Mở trang Tiến độ ở "Mới nhất" | Mở đúng kỳ thẻ đang đếm |
| Thẻ Xét tốt nghiệp khi kỳ chưa có đợt xét | "Chưa có đợt" | "Chưa có đợt xét ở HK02 2025-2026" khi đang xem theo một học kỳ |
| Tab Làm đồ án và tệp Excel, PDF | "Sinh viên năm thứ 4" | "Sinh viên năm thứ 4 theo tín chỉ tích lũy (từ 105 tín chỉ)" |
| Mô tả trang Xét tốt nghiệp | Một câu chung | Theo tab; ghi khóa cuối tính "từ học kỳ thứ 9 theo năm nhập học" |
| Danh sách cần can thiệp: cột | Có "Theo dõi tiếp" và "Cập nhật" | Bỏ hai cột; hồ sơ có ngày theo dõi tiếp ghi dưới "Trạng thái xử lý", quá hạn in đỏ đậm |
| Danh sách cần can thiệp: thứ tự | Theo mức, rồi lớp, tên | Theo mức, rồi số lý do đang hiện (nhiều trước), rồi lớp, tên |
| Ô lọc kỳ của danh sách và lịch sử | Mọi kỳ chính | Chỉ kỳ đã có lượt đánh giá hoàn tất; ở Lịch sử tên ô là "Học kỳ đánh giá" |

Không đổi cấu trúc cơ sở dữ liệu, quyền, cách tính cảnh báo, tiến độ, xét tốt nghiệp, cách mở và đóng hồ sơ.

## 2. Số liệu (vai Quản trị trên bản sao)

| Số | Trước đợt H (e27c035) | Đợt H |
|---|---|---|
| Kỳ trong ô lọc cảnh báo | 10 | 8 (HK01 2022-2023 đến HK02 2025-2026) |
| Hồ sơ trong danh sách cần can thiệp | 324 | 324, đúng các hồ sơ cũ, không lặp; 20 hay 7 dòng mỗi trang cho cùng thứ tự |
| Sai thứ tự mức, số lý do, lớp | không đo | 0, 0, 0 |
| Thời gian trung bình một trang danh sách | khoảng 104 ms | khoảng 137 ms (xếp cần đọc lý do của cả danh sách) |

Số hồ sơ theo mức và số lý do sau đợt H:

| Mức | Số lý do: số hồ sơ |
|---|---|
| Nguy cơ cao | 9: 10; 8: 49; 7: 20; 6: 29; 5: 16; 4: 25; 3: 17; 2: 10; 1: 2 |
| Cần chú ý | 5: 1; 4: 4; 3: 18; 2: 42; 1: 81 |

## 3. Bằng chứng

- Test: backend 688 (687 đạt, 1 bỏ qua; trước đợt 686 đạt, 1 bỏ qua), giao diện 238 đạt (trước đợt 230).
- `typecheck` và `build` đạt ở cả hai phần. `lint` không có lỗi; còn 2 cảnh báo ở backend và 14 ở giao diện, bằng trước đợt.
- Tệp xuất danh sách đồ án: tiêu đề Excel và PDF ghi nhãn mới đủ chữ; nhãn dài nhất ở trang "Tổng hợp" của Excel cần 237 điểm ảnh trong cột rộng 271 (đo theo phông Calibri).
- Giao diện ở 1440 và 375 px, không tràn ngang, không có lỗi tải:
  - "Mới nhất": Tổng quan và Cảnh báo ghi HK2 2025–2026, khớp số liệu; Xét tốt nghiệp ghi HK1 2026–2027 ở cả ba tab, mở thẳng hay bấm chuyển tab.
  - Chọn HK2 2024–2025 rồi về "Mới nhất" trên Tổng quan và Cảnh báo: ô chọn và số liệu đổi theo.
  - Chặn hoặc làm lỗi yêu cầu dữ liệu khi về "Mới nhất" (Tổng quan, Cảnh báo, ba tab Xét tốt nghiệp, chỉ ở 1440 px): ô chọn không ghi kỳ vừa rời là mới nhất.
  - Thẻ Tiến độ và trang mở ra cùng số: 294/623 (mới nhất), 199/384 (HK02 2024-2025).
  - Nút "Xem HK01 2026-2027" trên thẻ Xét tốt nghiệp chuyển Tổng quan sang kỳ đó.
  - Tab Làm đồ án: 100 sinh viên (96 đủ, 4 chưa đủ). Tab Danh sách: 84 sinh viên của chương trình đang xem; tab Môn còn vướng: 104 sinh viên khóa cuối.
  - Danh sách cần can thiệp: 9 cột, một dòng "Theo dõi tiếp" quá hạn in đỏ đậm ở trang đầu; hai ô lọc kỳ có 8 kỳ.
- Một lượt rà độc lập toàn bộ thay đổi: không có lỗi nghiêm trọng hay quan trọng. Các điểm nhỏ để lại: test của ô lọc kỳ chưa kiểm điều kiện truy vấn; ô lọc kỳ không thu hẹp theo phạm vi người xem (cố vấn lớp mới có thể chọn một kỳ ra danh sách trống, và câu trong hướng dẫn dễ đọc là theo phạm vi); ngày theo dõi tiếp hỏng sẽ in "Invalid Date" và test của nó phụ thuộc múi giờ; phần lớn test giao diện mới chỉ đọc mã nguồn; vai không đọc được cảnh báo (hiện không tài khoản kiểm nào như vậy) sẽ thấy ô chọn Tổng quan ghi kỳ đang học, không có chữ "trước"; thiếu một dấu cách trong mã.
- Cố vấn học tập (1440 px) và Công tác sinh viên (375 px): ô chọn ghi đúng kỳ đang xem. Công tác sinh viên không có quyền vào Xét tốt nghiệp nên không kiểm trang đó.

## 4. Chưa kiểm hoặc cần biết

- Hai chữ "Mới nhất" về tiến độ vẫn ra hai số: thẻ Tổng quan 294/623 (tính đến hết HK02 2025-2026), trang Tiến độ mở từ thanh bên 300/623. Theo mã, trang Tiến độ ở "Mới nhất" đặt mốc yêu cầu trước kỳ đang học nhưng tính cả kết quả đã có đến hôm nay (gồm kỳ đang học và chứng chỉ không ghi kỳ); chưa đếm riêng từng sinh viên chênh lệch. Đợt này giữ cách tính và kỳ mặc định.
- Cả bốn tài khoản kiểm đều đọc được cảnh báo, nên trường hợp vai không có quyền này chỉ dựa vào test, chưa xem trên màn hình.
- Gọi thẳng API lọc chỉ theo năm học (giao diện không có lựa chọn này) thì thẻ tốt nghiệp vẫn ghi "Chưa có đợt", không nêu kỳ.
- Thứ tự mới đếm mọi lý do đang hiện ở cột "Lý do", gồm cả gần ngưỡng.
- Thấy thêm, có từ trước đợt này, chưa sửa:
  - Ở kỳ cũ, mục "Tình hình can thiệp" của trang Cảnh báo ghi "0 sinh viên có nguy cơ" vì chỉ đếm hồ sơ hiện hành của kỳ đó, trong khi thẻ Tổng quan cùng kỳ ghi 212.
  - Vai Công tác sinh viên vẫn thấy thẻ Xét tốt nghiệp trên Tổng quan; trang đó thì báo không có quyền.
