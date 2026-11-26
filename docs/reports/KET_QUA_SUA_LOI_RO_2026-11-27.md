# Kết quả sửa nhóm lỗi rõ (27/11/2026)

Phạm vi: các lỗi trong [báo cáo kiểm thử](KET_QUA_KIEM_THU_2026-11-26.md) (mã E) và [đánh giá giao diện theo vai](DANH_GIA_GIAO_DIEN_THEO_VAI_2026-11-26.md) (mã S) có thể sửa mà không cần Trường xác nhận quy tắc.

Trạng thái: các mục dưới đây đã đưa lên bản đang chạy ngày 27/11 (`03cd37a`).

Bổ sung sau đó: ba câu báo lỗi còn tiếng Anh ở `apps/backend/proxy.ts` (phiên không hợp lệ, địa chỉ gọi không được phép, mã định danh không hợp lệ) đã chuyển sang tiếng Việt. Phần này kiểm bằng test tự động (backend 565 đạt, 0 trượt, 1 bỏ qua) và đã đưa lên bản đang chạy (`8f596aa`).

## Đã sửa và đã kiểm trên bản sao CSDL

| Mã | Trước | Nay | Kiểm trên bản sao |
|---|---|---|---|
| E05 | Hồ sơ hỗ trợ còn mở của sinh viên không còn bị cảnh báo biến mất khỏi mọi danh sách | Thẻ "Cần can thiệp" có thêm nhóm **Chờ đóng (N)**; hồ sơ sinh viên vẫn thấy hồ sơ và đóng được ngay | Quản trị thấy 85, cố vấn thấy 19 trong lớp mình. Đóng một hồ sơ "Chưa xử lý" ở mỗi vai: còn 84 và 18; hồ sơ sinh viên ghi "Hoàn tất", có "Mở lại can thiệp" |
| S9 | Ghi được thời gian thực hiện ở tương lai | Ô nhập chặn, máy chủ từ chối (cho phép lệch đồng hồ 5 phút) | Biểu mẫu không gửi yêu cầu; gọi API trả 400 kèm câu tiếng Việt |
| E07 (chỉ Phân quyền) | Tải lỗi mà hiện 0 tài khoản, "Tất cả tài khoản sẵn sàng" | Nêu danh sách chưa tải được, hiện "—", có "Thử lại" | Chặn 2 yêu cầu: đúng thông báo; bấm "Thử lại" thì hết |
| E14 | Đường dẫn "Chương trình đào tạo" ra trang không tồn tại | Mở trang Đào tạo, đúng thẻ chương trình | Đạt |
| E10 | Ba tên cho cùng một chỉ số tiến độ | Một tên: "Đáp ứng yêu cầu đến mốc" | Đạt trên Tổng quan |
| S8 | Thẻ "Dự kiến tốt nghiệp đúng hạn" thực ra gồm cả số đang hoàn thiện | Thẻ "Dự kiến tốt nghiệp", ghi rõ "X đủ yêu cầu · Y đang hoàn thiện / N SV · Khóa tốt nghiệp" | 73,1% = 76/104 (0 đủ yêu cầu) |
| E15 | Vào hồ sơ rồi quay lại thì mất bộ lọc, trang | Giữ qua nút quay lại, đường dẫn trên cùng, nút Back của trình duyệt | Đạt cả ba |
| E23 | Chỉ xuất được JSON | Nút **Xuất Excel (theo bộ lọc)**; không có địa chỉ, nơi sinh; cột mức cảnh báo chỉ có khi tài khoản được xem cảnh báo | Lọc theo giới tính: tệp 539 dòng, đúng bằng tổng trên danh sách |
| E18 (phần tương phản) | Chữ xanh trên trắng, chữ trắng trên nút xanh khó đọc | Màu chính đổi sang xanh đậm hơn (`#4D7C0F`) | Đã xem ảnh; tỷ lệ tương phản có kiểm thử |
| E17 (phần đăng nhập, hỗ trợ, phân quyền) | Còn tiếng Anh, "lastScore", trang 404 mặc định | Tiếng Việt; lỗi máy chủ viết bằng tiếng Anh được thay bằng câu chung | Sai mật khẩu, mất kết nối, đường dẫn lạ: đều tiếng Việt |

Màn hình hẹp 390 px: Cảnh báo, Tổng quan, Sinh viên không tràn ngang. Không có lỗi JavaScript trong các luồng trên.

## Sửa thêm ngoài danh sách

- Hồ sơ đang ở trạng thái chuyển cấp: giao diện từng mời bấm "Đánh dấu hoàn tất" nhưng máy chủ từ chối. Nay chỉ mời khi máy chủ nhận (kể cả hồ sơ chờ đóng).
- Đường dẫn trên cùng đổi "Báo cáo" thành "Cảnh báo học tập" cho khớp menu (một phần của E23).
- Xuất JSON vẫn dùng được qua API; nút trên màn hình nay tải Excel.

## Kiểm tự động

Typecheck đạt; lint 0 lỗi; backend 564 đạt, 0 trượt, 1 bỏ qua; frontend 112/112; build đạt.

## Chưa sửa

- E07 ở các màn hình khác (Tiến độ, Tổng quan, bộ lọc lớp).
- E18: ô lọc chưa gắn nhãn, nhiều chữ dưới 12 px.
- E17: còn khoảng 206 câu tiếng Anh trong mã máy chủ, nhiều nhất ở tiến độ đào tạo, sinh viên, cảnh báo, chương trình đào tạo và điểm. Lỗi từ 500 trở lên đã được thay bằng câu tiếng Việt chung; lỗi 4xx vẫn hiện nguyên văn nếu người dùng gặp.
- E23: trường hợp một sinh viên hiện "0%" chưa xem lại.
- Các mục nhỏ khác của báo cáo cũ (ví dụ E16, E24, E25) chưa kiểm lại.
- Hồ sơ chờ đóng phải đóng từng cái, chưa có đóng hàng loạt.

## Thấy thêm khi kiểm, chưa sửa

- Tên tệp xuất danh sách sinh viên lấy ngày theo giờ quốc tế, nên từ 0 giờ đến 7 giờ sáng mang ngày hôm trước (cách đặt tên có từ trước).
- Nút "Thêm người dùng" ở trang Phân quyền hiện hai dấu cộng.
