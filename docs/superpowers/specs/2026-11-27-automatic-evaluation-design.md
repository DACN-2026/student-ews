# Đánh giá tự động, bỏ tab "Đánh giá"

Ngày: 2026-11-27. Trạng thái: đã duyệt và đã làm. Thay cho [thiết kế tab "Đánh giá"](2026-11-27-evaluation-tab-design.md).

## Mục đích

Người dùng không phải bấm nút tính riêng cho cảnh báo và tốt nghiệp. Cập nhật dữ liệu thì dự kiến tốt nghiệp được tính lại; lưu ngưỡng thì cảnh báo được tính lại. Còn thay đổi chưa lưu thì chỉ làm được hai việc: lưu hoặc hủy.

## Các cách đã xét

| Cách | Nội dung | Đánh đổi |
|---|---|---|
| **Đã chọn** | Tính tự động, bỏ tab "Đánh giá" | Không còn tính tốt nghiệp cho kỳ cũ, không còn chốt điểm sớm bằng tay |
| Giữ tab "Đánh giá" làm đường dự phòng | Như thiết kế trước, thêm phần tự tính | Vẫn thừa hai nút người dùng không muốn thấy |

## Thiết kế

### Cập nhật dữ liệu

- Lượt cập nhật thật luôn tính lại dự kiến tốt nghiệp ở kỳ hiện tại, kể cả khi nguồn không đổi gì. Mỗi lượt như vậy lưu thêm một đợt cho mỗi nhóm đủ dữ liệu.
- Khi không có thay đổi, chỉ bước tốt nghiệp chạy: cảnh báo, tiến độ và rời lớp không thể cho kết quả khác.
- "Kiểm tra thay đổi" không tính gì.

### Lưu cấu hình

- Sau khi tạo phiên bản chính sách mới, hệ thống tính lại cảnh báo của **học kỳ chính đã chốt điểm gần nhất, trước kỳ hiện tại**. Các kỳ cũ hơn giữ kết quả đã lưu.
- Việc tính chạy ngay trong yêu cầu lưu (khoảng 16 giây cho 7 nhóm trên bản sao dữ liệu).
- Tính lỗi thì ngưỡng vẫn được lưu; thông báo nêu lỗi và có nút "Thử lại" (cần quyền `academic_warning.calculate`).
- Phản hồi lưu có thêm `recalculation`: `termId`, `termLabel`, `scopeCount`, `completed`, `skipped`, `failed`, `error`; bằng `null` khi chưa có học kỳ nào để tính.
- Thông báo kết quả nằm ngay trên thanh lưu, thấy được dù đang cuộn ở đâu.

### Khi còn thay đổi chưa lưu

- Chỉ vùng nhập ngưỡng (kể cả hai nút "Hủy thay đổi", "Lưu cấu hình"), hộp báo lỗi và lời nhắc là bấm được. Liên kết rời trang bị khóa kể cả khi nằm trong vùng đó.
- Phần còn lại mờ đi; bấm vào thì hiện lời nhắc.
- Đóng tab hoặc tải lại trang: trình duyệt hỏi trước.
- **Giới hạn:** nút Quay lại của trình duyệt vẫn rời trang được và không hỏi.

### Phần đã bỏ

- Tab "Đánh giá" cùng hai hộp thoại chạy đánh giá. Cấu hình chỉ còn "Dữ liệu từ nguồn" (`data.sync`) và "Cấu hình cảnh báo" (`academic_warning.policy.manage`); Ban chủ nhiệm Khoa không còn mục "Cấu hình".
- Các API chạy đánh giá vẫn giữ nguyên.

## Hệ quả đã chấp nhận

- Không tính được dự kiến tốt nghiệp cho học kỳ đã qua từ giao diện; đợt đã lưu vẫn xem được.
- Không còn chốt điểm sớm cho kỳ hiện tại: cảnh báo kỳ đó được tính khi Trường chuyển sang kỳ sau và người có quyền mở trang Cảnh báo học tập.
