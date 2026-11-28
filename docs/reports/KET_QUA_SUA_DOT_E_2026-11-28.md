# Kết quả đợt E: xét làm đồ án và hạng tốt nghiệp dự kiến (28/11/2026)

Theo [kế hoạch đợt E](../superpowers/plans/2026-11-28-dot-e-do-an-va-hang-tot-nghiep.md), dùng ba đề xuất đã duyệt (thẻ riêng gộp các khóa; hạng chỉ cho sinh viên năm thứ 4 có GPA tích lũy từ 2,00; tín chỉ học lại đếm một lần mỗi học phần). Chưa commit, chưa gộp, chưa chạy bản mới. Không đổi cấu trúc CSDL, không thêm quyền, không đổi kết luận của đợt xét đã lưu, không ghi vào `cntt-portal`.

## Đã làm

| Phần | Sau khi sửa |
|---|---|
| Thẻ "Làm đồ án" (trang Dự kiến tốt nghiệp) | Sinh viên năm thứ 4 của các đợt xét trong kỳ: tín chỉ và GPA tích lũy, tình trạng đồ án, đủ hay chưa đủ điều kiện. Lọc theo điều kiện, lớp, mã hoặc tên; xuất Excel, PDF |
| Điều kiện làm đồ án (Điều 12.3a) | Năm thứ 4 (tín chỉ tích lũy từ 105, tính cả kỳ hè sau kỳ chính) và GPA tích lũy từ 2,00. Cảnh báo riêng số người đủ điều kiện nhưng chưa đăng ký |
| Hạng dự kiến (Điều 15.6) | Cột trong bảng đợt xét, ô trong chi tiết sinh viên, cột trong tệp xuất. Chỉ hiện khi đợt có sinh viên năm thứ 4 |
| Hạ hạng (Điều 17.3a) | Xuất sắc, Giỏi hạ một bậc khi học lại quá 5% tín chỉ chương trình, kèm ghi chú lý do |
| Quyền | Xem cần `graduation.read`, xuất cần `graduation.export`; cố vấn chỉ thấy lớp mình |

Ngưỡng 2,00 dùng cho chương trình kỹ sư (K44 ghi "Kỹ sư", 150 tín chỉ). Nếu chương trình đang xét cấp bằng cử nhân thì ngưỡng là 2,50, cần báo lại.

## Đối chiếu trên bản sao

**Số liệu trước và sau.** 43 lượt gọi (Tổng quan, Tiến độ, Cảnh báo, Tốt nghiệp, can thiệp) cho kết quả giống hệt.

**Danh sách đồ án, HK01 2026–2027.** So từng sinh viên với truy vấn SQL độc lập: không lệch người nào, không lệch tín chỉ, GPA, điều kiện hay đăng ký.

| Nhóm | Số sinh viên |
|---|---|
| Sinh viên năm thứ 4 | 100 |
| Đủ điều kiện / chưa đủ (GPA dưới 2,00) | 96 / 4 |
| Đã đăng ký đồ án | 89, đều đủ điều kiện |
| Đủ điều kiện, chưa đăng ký | 7 |

**Hạng dự kiến.** 96 người: Xuất sắc 2, Giỏi 11, Khá 42, Trung bình 41; khớp SQL. Không ai bị hạ hạng.

**Ca hạ hạng.** Vì dữ liệu hiện không có trường hợp, trên bản sao đã sửa thử bảng điểm của một sinh viên Giỏi thành có 8 tín chỉ học lại: bảng, chi tiết và Excel hiện "Khá" kèm lý do. Sau đó đã trả lại như cũ.

**Quyền và tệp xuất.**

| Tình huống | Kết quả |
|---|---|
| Quản trị viên, Ban chủ nhiệm Khoa | 100 sinh viên, 3 lớp; Excel 100 dòng; lọc "chưa đăng ký": 7 dòng; PDF tải được |
| Cố vấn | 55 sinh viên của lớp mình; lọc lớp khác: rỗng, cả trong tệp xuất |
| Bỏ quyền xuất của cố vấn | Không còn nút xuất; gọi thẳng: 403 |
| Chuyên viên công tác sinh viên | 403 |
| Chưa đăng nhập / bộ lọc, học kỳ, định dạng sai | 401 / 400 |
| Học kỳ chưa có đợt xét | Danh sách báo chưa có đợt; xuất tệp: 404 |

**Giao diện** (quản trị viên, cố vấn, Ban chủ nhiệm Khoa; 1440 và 375 px): hai thẻ, bộ lọc, phân trang, cột hạng, chi tiết, kỳ hè, kỳ chưa có đợt xét. Không tràn ngang cả trang. Khi tải lỗi có thông báo và "Thử lại", không còn số cũ; đổi bộ lọc hoặc đổi kỳ lúc lượt trước chưa xong thì chỉ hiện lượt mới. Thẻ đồ án không gọi API của đợt xét. Một lỗi 404 tải `favicon.ico` trên console (hệ thống không có tệp này).

Khi kiểm ở màn 375 px đã sửa thêm: bảng đồ án bị bóp thành mỗi từ một dòng, và dòng có ghi chú hạ hạng cao bất thường.

**Thời gian.** Danh sách đồ án khoảng 0,1 giây; danh sách một đợt xét kèm hạng khoảng 30 ms.

## Kiểm tự động

Backend 660 đạt, 0 trượt, 1 bỏ qua; frontend 189/189; typecheck đạt; lint 0 lỗi (2 cảnh báo backend, 14 frontend, như trước đợt E); build đạt cả hai.

Rà soát cuối do chính người viết mã thực hiện (chưa có người rà độc lập): không thấy lỗi nghiêm trọng.

## Không làm vì thiếu dữ liệu

- Trường hợp đặc biệt xin làm đồ án, hạ hạng do kỷ luật, thời gian học tối đa, chuyên đề thay thế đồ án.
- Điều kiện học trước của đồ án không dùng để loại.
- Học phần thay thế, Giáo dục thể chất, Giáo dục quốc phòng, học phần được công nhận và học cải thiện không tính là học lại.

## Chưa kiểm, còn lại

- Chưa chạy trên bản đang dùng. Tài khoản cố vấn và Ban chủ nhiệm Khoa là tài khoản thử trên bản sao.
- Học lại được nhận theo mã học phần: không đạt rồi đăng ký lại cùng mã ở kỳ sau.
- API trả "tín chỉ học lại = 0" cho hạng Khá, Trung bình vì không đọc bảng điểm của họ (màn hình và tệp xuất không hiện số này).
- Chuyển qua thẻ "Làm đồ án" rồi quay lại thì đợt xét và bộ lọc đang chọn trở về mặc định.
- Màn 375 px: cột "Trạng thái" của bảng đợt xét vẫn xuống dòng từng từ (đã có từ trước).
- Cố vấn chỉ có một lớp thì thẻ đồ án không ghi riêng tên lớp (tên lớp vẫn ở cột "Lớp").

Kiểm trên bản sao CSDL; bản sao, ảnh chụp của đợt này và các máy chủ thử đã xóa hoặc dừng.
