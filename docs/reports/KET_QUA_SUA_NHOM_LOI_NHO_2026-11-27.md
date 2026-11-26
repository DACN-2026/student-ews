# Kết quả sửa nhóm lỗi nhỏ người dùng thấy ngay (27/11/2026)

Phạm vi: các mục còn lại sau [đợt sửa lỗi rõ](KET_QUA_SUA_LOI_RO_2026-11-27.md), lấy từ [báo cáo kiểm thử](KET_QUA_KIEM_THU_2026-11-26.md) (mã E) và phần thấy thêm khi kiểm.

Trạng thái: mã đã sửa trên nhánh `claude/system-testing-plan-2c403d`, **chưa đưa lên bản đang chạy**.

## Đã sửa

| Mã | Trước | Nay | Kiểm trên bản sao CSDL |
|---|---|---|---|
| E11 | Chuyển sang nhóm chưa có đợt vẫn thấy chi tiết đợt của nhóm khác | Nhóm trống chỉ hiện lời giải thích; chi tiết chỉ hiện khi đợt thuộc nhóm đang xem | Giả lập chỉ còn đợt K48: nhóm năm cuối không còn chi tiết, nhóm năm 2–4 có |
| E16 | Cột "Nguyên nhân" là mã nội bộ | Dùng câu tiếng Việt đã lưu cùng từng nguyên nhân | Tệp cảnh báo không còn mã |
| E16 | Tệp tốt nghiệp ghi `NOT_PASSED`…; một số lý do mở đầu bằng mã quy tắc | "Đã đạt", "Chưa đạt", "Chờ hoàn thành / xác nhận", "Chờ xác nhận", "Chưa thể đánh giá"; bỏ tiền tố mã (cả trên màn hình) | 7 tệp, 623 dòng: không còn mã |
| E21, E22 | Trợ lý CTSV thấy "Dashboard Quản trị Hệ thống"; thoáng nhãn "Quản trị viên" khi đang tải; vai lạ bị gọi là "Giáo vụ Khoa" | Mỗi vai một tiêu đề; chưa biết tài khoản thì để trống; vai lạ ghi "Người dùng" | Bốn vai đúng tên; trang máy chủ trả về không còn chữ "Quản trị viên" |
| E13 | Cố vấn chưa được phân lớp: tiêu đề cụt "• Lớp", không giải thích | Tiêu đề trọn câu, có thông báo trên mọi trang | Gỡ phân công của tài khoản thử: đủ 5 trang |
| E19 | Ngày sinh dạng `2003-01-01` | Cùng dạng với hồ sơ (ngày/tháng/năm) | 20 dòng đầu đúng dạng |
| — | Tên tệp xuất lùi một ngày từ 0 đến 7 giờ sáng | Lấy ngày theo giờ Việt Nam (cả tên do máy chủ đặt) | Đặt đồng hồ 01:30 ngày 28/11: tên tệp ngày 28 |
| E20 | Bộ lọc lớp ở Cảnh báo có thể trùng mục | Một lớp một mục, dù danh sách nào nêu tên | 10 mục, không trùng; lọc một lớp vẫn đúng |
| E24 (phần hồ sơ) | Lỗi nào cũng bảo "kiểm tra quyền truy cập" | Chỉ nêu lỗi máy chủ trả về, không lặp câu; nút thử lại giữ nguyên | Giả lập lỗi 500: đúng một câu |
| E25 | Trang Phân quyền không có quyền vẫn gọi dữ liệu, hiện "403 Forbidden" | Không gọi, bỏ dòng mã lỗi | Ba vai không có quyền: 0 yêu cầu |
| — | Nút "Thêm người dùng" hai dấu cộng | Một dấu | Đạt |

Sau lần kiểm trên bản sao, thanh trên cùng của cố vấn chưa có lớp đổi từ "Lớp phụ trách" sang "Chưa được phân lớp"; thay đổi này mới kiểm bằng test tự động.

## Kiểm tự động

Typecheck đạt; lint 0 lỗi; backend 568 đạt, 0 trượt, 1 bỏ qua; frontend 119/119; build đạt.

## Chưa sửa

- E24 phần còn lại: thẻ Rèn luyện khi tải lỗi và câu xác nhận đóng biểu mẫu chưa xem lại.
- Trang bị chặn quyền vẫn ghi mã quyền (ví dụ `user.manage`).
- Cố vấn chưa có lớp vẫn thấy câu "Chưa có đợt đánh giá…" ở trang Cảnh báo, nằm dưới thông báo mới.
- Tệp xuất của một đợt cảnh báo đã lưu (chỉ gọi được qua API, không có nút trên màn hình) vẫn ghi mã.
- Việc lớn hơn, ngoài nhóm này: báo lỗi tải ở Tổng quan, Tiến độ, bộ lọc lớp (E07); trợ năng (E18, E26); khoảng 200 câu tiếng Anh trong mã máy chủ (E17); đóng hàng loạt hồ sơ chờ đóng.
