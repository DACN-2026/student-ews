# Kết quả sửa thông báo khi tải dữ liệu thất bại (27/11/2026)

Phạm vi: mục E07 còn lại và phần thẻ Rèn luyện của E24 trong [báo cáo kiểm thử](KET_QUA_KIEM_THU_2026-11-26.md), cùng các chỗ tương tự thấy khi rà.

Trạng thái: đã đưa lên bản đang chạy ngày 27/11 (`5884000`). Sau khi đưa lên mới kiểm không đăng nhập (máy chủ phản hồi, chặn truy cập chưa đăng nhập, mã giao diện mới được phục vụ).

Nguyên tắc: tải lỗi thì nói là chưa tải được và cho thử lại; không hiện thành số 0, "không có" hay "đang tải".

## Đã sửa và đã kiểm trên bản sao CSDL

Cách kiểm: dùng trình duyệt, chặn từng yêu cầu cho trả lỗi 500, xem màn hình, bỏ chặn rồi bấm thử lại.

| Trang | Trước (theo báo cáo cũ hoặc đọc mã) | Nay | Kiểm trên bản sao |
|---|---|---|---|
| Tổng quan | 0 sinh viên, 0 cảnh báo dưới thông báo lỗi | Chỉ còn bộ lọc, thông báo lỗi và "Thử lại"; tiêu đề ghi "Chưa tải được dữ liệu" | Đạt cả khi mở trang và khi đổi bộ lọc bị lỗi; thử lại hiện đủ thẻ |
| Tổng quan | Đổi bộ lọc bị lỗi vẫn giữ số của bộ lọc trước | Bỏ số cũ | Đạt |
| Tiến độ | 0 và "không có sinh viên", kẹt "Đang tải thống kê", không có nút thử lại | Ba thẻ hiện "—", danh sách ghi chưa tải được, có "Thử lại" | Đạt; lỗi khi sang trang 2 thì thử lại đúng trang 2 |
| Tiến độ, Sinh viên | Tải danh sách lớp lỗi thì bộ lọc khoá thành "Lớp phụ trách" | Bộ lọc vẫn là danh sách chọn; có thông báo nêu danh sách nào thiếu và nút "Tải lại danh sách" | Đạt; tải lại đủ 10 lớp |
| Tổng quan | Cùng lỗi khoá bộ lọc lớp | Chỉ khoá với cố vấn hoặc khi phạm vi có đúng một lớp | Quản trị thấy "Tất cả lớp học"; cố vấn vẫn thấy tên lớp mình ở cả ba trang |
| Dự kiến tốt nghiệp | Tải danh sách lỗi: thẻ "…", ghi "Đang tải thống kê", "không có sinh viên phù hợp" | Thẻ và tổng số hiện "—", bảng ghi chưa tải được | Đạt; thử lại hiện đủ số |
| Hồ sơ sinh viên | Rèn luyện lỗi vẫn ghi "chưa có dữ liệu"; quyết định hiện "0 quyết định"; tiến độ ghi "Chưa có kỳ đánh giá" | Các chỗ đó ghi "Chưa tải được" | Đạt; "Thử tải lại dữ liệu" hiện lại bình thường |

Không có lỗi JavaScript trong lần chạy đầy đủ.

## Kiểm tự động

Frontend 127/127 (thêm 8 test); typecheck đạt; lint 0 lỗi; build đạt. Mã máy chủ không đổi nên không chạy lại test backend.

## Chưa sửa hoặc chưa kiểm

- Trang Đào tạo, Cảnh báo học tập và Cấu hình không nằm trong đợt sửa này; đã [kiểm và sửa sau đó](KET_QUA_KIEM_LOI_TAI_BA_TRANG_2026-11-27.md). Phân quyền đã sửa ở đợt trước.
- Thông báo lỗi ở Tiến độ vẫn là câu chung, không nêu lý do máy chủ trả về.
- E24: câu xác nhận đóng biểu mẫu chưa xem lại.
- Ba mục đã ghi ở [đợt trước](KET_QUA_SUA_NHOM_LOI_NHO_2026-11-27.md) vẫn còn: trang bị chặn quyền ghi mã quyền; cố vấn chưa có lớp vẫn thấy câu "Chưa có đợt đánh giá…"; tệp xuất của đợt cảnh báo đã lưu (chỉ qua API) vẫn ghi mã.
- Việc lớn hơn: trợ năng (E18, E26); khoảng 200 câu tiếng Anh trong mã máy chủ (E17); đóng hàng loạt hồ sơ chờ đóng.
