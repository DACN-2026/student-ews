# Kế hoạch sửa phần còn lại (từ 27/11/2026)

**Yêu cầu của người dùng (27/11):** sửa hết theo kế hoạch. Dữ liệu nào không có trong APIdog thì **không hiện** mục đó (ví dụ thời gian học tối đa).

Căn cứ: [thiết kế đã duyệt](../specs/2026-11-26-dong-thoi-gian-hoc-vu-design.md), [báo cáo kiểm thử](../../reports/KET_QUA_KIEM_THU_2026-11-26.md) (mã E), [đánh giá theo vai](../../reports/DANH_GIA_GIAO_DIEN_THEO_VAI_2026-11-26.md) (mã S, R). Quy tắc mới thay các chỗ trong thiết kế ghi "xét ngoài hệ thống" hoặc "chưa có căn cứ": những mục đó bỏ hẳn.

## 1. Dữ liệu nguồn quyết định phạm vi

Đã đối chiếu tài liệu API và CSDL (chỉ đọc).

| Có trong nguồn, được làm | Không có, không hiện |
|---|---|
| Lượt đăng ký, điểm, ký hiệu theo kỳ | Thời gian học tối đa và 3 năm bổ sung (Đ5.2d, Đ17.4) |
| GPA, tín chỉ đạt và tích lũy, xếp loại | Chuẩn ngoại ngữ, tin học, hình sự (R7, Đ17.1) |
| Quyết định kèm nội dung: cảnh báo, nghỉ có thời hạn, học lại, chuyển lớp, ngành, trường, thôi học | Bảng học phần tương đương |
| Điểm rèn luyện và trạng thái công nhận | Phụ huynh, đơn cam kết, đơn cứu xét (phần liên hệ phụ huynh của R5) |
| Số điện thoại sinh viên (trong bản ghi điểm) | Ngày bắt đầu, kết thúc năm học và học kỳ |
| Chương trình đào tạo, học kỳ lộ trình | Số bằng, quyết định tốt nghiệp (chỉ có chỗ trống) |

Quyết định kỷ luật duy nhất trong dữ liệu là dòng xoá quyết định, nên không có căn cứ giảm hạng vì kỷ luật.

Giữ nguyên: dữ liệu do hệ thống tạo (tài khoản, phân công, hồ sơ hỗ trợ, kế hoạch) và quy tắc đọc theo tài liệu Trường đã duyệt trước đó (khối tốt nghiệp, học phần K48).

## 2. Các đợt

| Đợt | Việc | Xong khi |
|---|---|---|
| A. Số liệu và ẩn mục trống | E08, E09; ẩn cột "Thời gian" của năm học; cột "Học kỳ áp dụng" của quyết định hiện đúng dữ liệu | Không lọc kỳ và chọn đúng kỳ đó cho cùng số; kỳ cũ không tính người chưa nhập học |
| B. Lỗi nhỏ còn lại | S5, S6, S10; E16–E18, E23–E28 | Mỗi lỗi có test hoặc bước kiểm lại trên bản sao |
| C. Đợt 2 | Bộ chọn năm học – học kỳ dùng chung (trên địa chỉ trang); bảng điểm "Theo học kỳ đã học" và "Theo chương trình đào tạo"; kỳ hè sau kỳ chính, "Sau hè: …"; "Vắng thi — Trường ghi không đạt" | Ba chức năng khớp ở cùng kỳ; hồ sơ thử hè hiện đủ lượt kèm kỳ |
| D. Đợt 3 và tín hiệu theo vai | Chưa đăng ký; dưới 15 hoặc trên 25 TC (hè 12/16); nợ chưa đăng ký lại; "không đạt thêm X TC"; hết hạn nghỉ; rèn luyện yếu, kém hai kỳ liền (R1); danh sách nguy cơ theo chuỗi; cột lý do, xếp theo mức, số điện thoại cho cố vấn; nhắc lớp chưa có cố vấn; đóng hàng loạt hồ sơ chờ đóng | Mỗi quy tắc có ca biên; danh sách đối chiếu được với truy vấn độc lập |
| E. Đợt 4 | Danh sách đủ điều kiện làm đồ án (Đ12.3a, R8); hạng tốt nghiệp dự kiến, giảm hạng khi học lại quá 5% tín chỉ | Ca biên đạt; kiểm lại giao diện |

Trước đợt C: chụp kết quả cảnh báo, tiến độ, tốt nghiệp trên bản sao; sau mỗi đợt so lại.

**Tiến độ (27/11):** đợt A và B đã sửa, commit, gộp và chạy (`f0d1da8`; [kết quả](../../reports/KET_QUA_SUA_DOT_A_B_2026-11-27.md)). Đợt C đã sửa và kiểm trên bản sao theo [kế hoạch chi tiết](2026-11-27-dot-c-ky-va-bang-diem.md), đã commit, gộp và chạy (`b900976`; [kết quả](../../reports/KET_QUA_SUA_DOT_C_2026-11-27.md)). Đợt D đã sửa và kiểm trên bản sao theo [kế hoạch chi tiết](2026-11-28-dot-d-tin-hieu-theo-vai.md), đã commit, gộp và chạy (`ae49e8c`; [kết quả](../../reports/KET_QUA_SUA_DOT_D_2026-11-28.md)). Đợt E đã sửa và kiểm trên bản sao theo [kế hoạch chi tiết](2026-11-28-dot-e-do-an-va-hang-tot-nghiep.md), chưa commit, gộp và chạy ([kết quả](../../reports/KET_QUA_SUA_DOT_E_2026-11-28.md)).

## 3. Cách làm

Mỗi đợt: viết test thấy trượt rồi sửa; chạy toàn bộ test, kiểm kiểu, lint, build; kiểm trên bản sao CSDL; không ghi vào `cntt-portal`. Commit, gộp và chạy khi người dùng yêu cầu. Đợt C, D, E có thêm kế hoạch chi tiết riêng trước khi viết mã.

## 4. Tạm giữ theo hiện trạng

| Việc | Hiện giữ |
|---|---|
| Ngưỡng buộc thôi học 2 hay 3 lần (R2) | 3, riêng đợt TB1270 là 2 |
| Rèn luyện yếu, kém hai kỳ (R1) | Hiện như tín hiệu cần xem xét theo Quy định 99, không phải quyết định |
