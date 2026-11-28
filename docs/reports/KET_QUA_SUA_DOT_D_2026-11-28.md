# Kết quả đợt D: tín hiệu sớm và việc theo vai (28/11/2026)

Theo [kế hoạch đợt D](../superpowers/plans/2026-11-28-dot-d-tin-hieu-theo-vai.md), dùng ba đề xuất đã duyệt (số điện thoại, rèn luyện, nợ chưa đăng ký lại). Đã commit (`ae49e8c`), gộp vào nhánh gốc và chạy bản mới; trên bản đang chạy mới kiểm khi chưa đăng nhập. Không đổi cấu trúc CSDL, không thêm quyền, không ghi vào `cntt-portal`.

## Đã làm

| Phần | Sau khi sửa |
|---|---|
| Thẻ "Tín hiệu sớm" (trang Cảnh báo) | Sinh viên cần để ý trong kỳ đang học, xếp theo mức Khẩn, Cần chú ý, Lưu ý; lọc theo mức, loại, lớp, mã hoặc tên. Mặc định chỉ Khẩn và Cần chú ý |
| Loại tín hiệu | Chuỗi cảnh báo; chưa đăng ký một hoặc hai kỳ chính liền; hết hạn nghỉ hoặc nghỉ chưa rõ hạn; rèn luyện yếu, kém hai kỳ liền; đăng ký dưới 15 hoặc trên mức tối đa; chưa đăng ký lại học phần nợ; nợ nhiều tín chỉ |
| Hồ sơ sinh viên | Thẻ "Tín hiệu trong kỳ …" kèm hai mốc Điều 18 (số tín chỉ không đạt thêm thì quá 50% hoặc nợ trên 24). Ẩn với sinh viên đã rời lớp |
| Độ mới | Luôn ghi "Theo dữ liệu cập nhật lúc …". Tín hiệu không đổi mức cảnh báo, không mở hay đóng hồ sơ |
| Số điện thoại | Quản trị viên và cố vấn của đúng lớp. Không có trong tệp xuất |
| "Cần can thiệp" | Xếp mức nặng trước; thêm cột "Lý do" (kèm "Sau hè: GPA tích lũy …" khi tăng), cột "Cố vấn" thay "Phạm vi phụ trách" |
| "Chờ đóng" | Quản trị viên và cố vấn chọn nhiều hồ sơ, xác nhận rồi đóng một lần; hồ sơ không còn đủ điều kiện được giữ lại và ghi lý do |
| Lớp chưa có cố vấn | Dải nhắc cho quản trị viên và Ban chủ nhiệm Khoa; quản trị viên có liên kết "Phân công" mở đúng thẻ |

## Đối chiếu trên bản sao

**Số liệu trước và sau.** 32 lượt gọi (Tổng quan, Tiến độ, Cảnh báo, Tốt nghiệp, can thiệp) cho kết quả giống hệt.

**Tín hiệu, 623 sinh viên đang theo dõi, HK01 2026–2027.** 286 sinh viên có ít nhất một tín hiệu: 46 Khẩn, 52 Cần chú ý, 188 chỉ Lưu ý.

| Loại | Số sinh viên | Cách đối chiếu độc lập |
|---|---|---|
| Chuỗi cảnh báo: nguy cơ buộc thôi học / cần chú ý | 18 / 27 | Khớp số đo trước khi làm |
| Chưa đăng ký: một kỳ / hai kỳ liền | 46 / 31 | SQL: 77, trong đó 31 hai kỳ. Số đo trước là 30; chênh một người có kỳ trước chỉ gồm học phần 0 tín chỉ |
| Rèn luyện yếu, kém hai kỳ liền | 40 | SQL: 40 |
| Đăng ký dưới 15 / trên 25 tín chỉ | 18 / 3 | SQL: khớp khi trừ khóa cuối (K46) |
| Chưa đăng ký lại học phần nợ | 272 | Tính lại: 273, trừ một người đang nghỉ được duyệt |
| Nợ từ 13 tín chỉ | 144 | Khớp số đo trước; 5 hồ sơ có học hè khớp dòng nợ "Sau hè" ở bảng điểm |
| Hết hạn nghỉ / nghỉ chưa rõ hạn | 0 / 0 | Dữ liệu hiện không có trường hợp |

**Danh sách can thiệp.** 324 hồ sơ hiện hành đều có lý do; 39 hồ sơ có dòng "Sau hè" (SQL: 39, không lệch dòng nào). 9 lớp, 566 sinh viên chưa có cố vấn (SQL: khớp).

**Thời gian.** Danh sách tín hiệu: lần đầu 4,4 giây, các lần sau khoảng 20 ms. Thẻ trên hồ sơ dưới 100 ms.

**Quyền.**

| Tình huống | Kết quả |
|---|---|
| Quản trị viên | Thấy 286 sinh viên, có số điện thoại |
| Cố vấn | Chỉ lớp mình (18 sinh viên có tín hiệu), có số điện thoại; hồ sơ lớp khác: 404; lọc lớp khác: rỗng |
| Ban chủ nhiệm Khoa | Thấy 286 sinh viên, không có số điện thoại, không đóng được hồ sơ |
| Chưa đăng nhập / bộ lọc sai / yêu cầu đóng rỗng | 401 / 400 / 400 |
| Đóng hồ sơ lớp khác, hồ sơ còn cảnh báo, hồ sơ đã đóng | Bỏ qua, kèm lý do |

**Giao diện** (quản trị viên, cố vấn, Ban chủ nhiệm Khoa; 1440 và 375 px): thẻ tín hiệu, thẻ trên hồ sơ, danh sách can thiệp, "Chờ đóng", hộp xác nhận, dải nhắc. Không tràn ngang cả trang; bảng rộng cuộn trong khung. Một lỗi 404 tải `favicon.ico` trên console (hệ thống không có tệp này). Khi danh sách tín hiệu, thẻ hồ sơ, tổng hợp can thiệp hoặc lệnh đóng bị lỗi: có thông báo, không hiện số 0 hay "không có dữ liệu".

## Kiểm tự động

Backend 639 đạt, 0 trượt, 1 bỏ qua; frontend 178/178; typecheck đạt; lint 0 lỗi (2 cảnh báo backend, 14 frontend, như trước đợt D); build đạt cả hai.

Rà soát cuối do chính người viết mã thực hiện (chưa có người rà độc lập): không thấy lỗi nghiêm trọng. Bộ lọc lớp trên bản sao: cả 10 lớp đều ra kết quả, cộng lại đủ 286.

## Chưa kiểm, còn lại

- Trên bản đang chạy chưa kiểm khi đã đăng nhập.
- Danh sách tín hiệu được lưu tạm. Danh sách tự tính lại khi cập nhật dữ liệu, chạy cảnh báo chính thức, xác minh quyết định, đổi cấu hình theo dõi sớm hoặc sang ngày mới; sửa dữ liệu bằng đường khác (script, gọi API sửa chương trình đào tạo) thì tới lúc đó mới thấy.
- Kỳ đang học hiện là kỳ chính, nên quy tắc cho kỳ hè mới kiểm bằng test tự động; tín hiệu nghỉ cũng vậy.
- Tài khoản cố vấn và Ban chủ nhiệm Khoa là tài khoản thử trên bản sao.
- Màn 1440 px: bảng "Cần can thiệp" phải cuộn ngang mới thấy cột "Thao tác" (bấm vào dòng vẫn mở hồ sơ); dòng có nhiều lý do khá cao.
- Nếu mở trang Cảnh báo khi đang chọn một kỳ hè, dải nhắc lớp chưa có cố vấn và số "Chờ đóng" có thể không hiện.
- Đợt E của kế hoạch: chưa làm, cần kế hoạch chi tiết trước.

Kiểm trên bản sao CSDL; trên bản sao đã đóng thử 3 hồ sơ. Bản sao, ảnh chụp và các máy chủ thử đã xóa hoặc dừng.
