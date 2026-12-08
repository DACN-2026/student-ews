# Tự dò lớp, bỏ mục "Lớp lấy từ nguồn"

Ngày: 2026-11-27. Trạng thái: đã duyệt và đã làm.

## Mục đích

Lớp là dữ liệu của Trường, người dùng không phải tự chọn hay nhập mã lớp. Mỗi lần cập nhật, hệ thống đọc các lớp đã biết và tự tìm lớp mới.

## Ràng buộc từ nguồn

Nguồn không có API trả danh sách lớp. Nó chỉ trả sinh viên của một mã lớp được hỏi: lớp có thật trả danh sách, mã không tồn tại trả HTTP 404 (kiểm ngày 2026-11-27 trên nguồn giả lập).

## Các cách đã xét

| Cách | Nội dung | Đánh đổi |
|---|---|---|
| **Đã chọn** | Tự hỏi thử các mã theo quy tắc đặt tên | Lớp đặt tên khác quy tắc thì không thấy |
| Giữ mục chọn lớp | Người dùng tự thêm mã lớp | Người dùng phải biết và nhập thứ vốn thuộc dữ liệu của Trường |
| Trường cung cấp API danh sách lớp | Đúng nhất về lâu dài | Nguồn hiện chưa có |

## Thiết kế

- Bảng `sync_classes` vẫn là danh sách lớp đã biết; chỉ hệ thống ghi vào.
- Mã dò: dạng `<chữ>K<2 số khóa><1 chữ>` (ví dụ `ITK50A`). Với mỗi khóa đã biết và khóa liền sau khóa mới nhất, hỏi các chữ A–F chưa biết. Tìm được lớp mới thì dò tiếp theo cùng quy tắc, đến khi không còn lớp mới.
- Lớp mới được đọc cùng lượt (sinh viên, điểm rèn luyện, hồ sơ từng sinh viên). Chỉ được ghi vào danh sách sau khi dữ liệu đã lưu; "Kiểm tra thay đổi" và lượt chờ xác nhận chỉ báo tên lớp.
- Lớp đã biết mà nguồn trả 404 được coi là không còn sinh viên: hệ thống hỏi xác nhận trước khi gỡ.
- Lỗi khác 404 trong lúc dò làm hỏng cả lượt, không ghi gì.
- Giao diện: bỏ mục "Lớp lấy từ nguồn"; lượt có lớp mới hiện dòng "Lớp mới: …".
- Bỏ API `GET/PUT /api/v1/sync/classes`.

## Hệ quả đã chấp nhận

- Không thấy được: lớp đặt tên khác quy tắc, lớp từ chữ G trở đi, khóa cách khóa mới nhất từ hai bậc khi khóa ở giữa không có lớp, khóa cũ hơn mọi khóa đã biết.
- Mỗi lượt thêm khoảng 20 yêu cầu nhỏ tới nguồn.
- Không còn cách bỏ một lớp ra khỏi cập nhật từ giao diện. Cột `is_active = false` vẫn được tôn trọng nhưng chỉ sửa được trong cơ sở dữ liệu.
