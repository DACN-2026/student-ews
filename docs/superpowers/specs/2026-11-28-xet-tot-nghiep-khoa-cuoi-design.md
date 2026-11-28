# Xét tốt nghiệp khóa cuối — thiết kế (28/11/2026)

## Mục đích

Hệ thống chỉ dành cho Khoa Công nghệ thông tin, không dành cho sinh viên. Trang tốt nghiệp hiện trùng với Tiến độ đào tạo: nó đánh giá cả khóa chưa tới năm cuối (518/519 sinh viên K47–K49 "Còn thiếu" chỉ vì chưa học tới) và liệt kê lại môn còn thiếu.

Chia vai: **Tiến độ đào tạo** trả lời "ai đang chậm so với lộ trình". **Xét tốt nghiệp** trả lời "ai kịp đợt này, còn vướng gì, Khoa cần làm gì".

## Không làm

- Không đổi cách tính kết quả tốt nghiệp.
- Không thêm dữ liệu ngoài APIdog; không công nhận tốt nghiệp thay Trường.
- Không dự đoán lịch mở lớp. Trang chỉ cho biết bao nhiêu người còn vướng môn nào.

## Hướng đã cân nhắc

| Hướng | Được | Mất |
|---|---|---|
| **A. Làm lại trang cho khóa cuối (người dùng chọn)** | Hết trùng; có danh sách môn còn vướng | Sửa nhiều hơn, chủ yếu ở giao diện |
| B. Gộp vào Tiến độ | Bớt một mục menu | Bảng chật; Làm đồ án và xuất tệp phải chuyển chỗ |
| C. Chỉ ẩn khóa chưa tới năm cuối | Nhanh | Chi tiết vẫn trùng |

## Thiết kế

Mục 1, 2, 3, 4 và 5 theo phác thảo người dùng đã chọn. Các chi tiết ghi "(tôi quyết)" đổi được khi duyệt.

1. **Tên:** "Xét tốt nghiệp". Đường dẫn `/graduation-forecast` giữ nguyên.
2. **Phạm vi:** khóa cuối tại kỳ đang xem, theo quy tắc trang đang dùng (`studyTimeline`: từ học kỳ thứ 9; HK1 2026–2027 là K46). Khóa quá hạn còn trong danh sách cũng thuộc phạm vi. Bỏ nút "Sinh viên năm 2 – 4" và "Tất cả".
   - (tôi quyết) Kỳ không có khóa cuối, hoặc cố vấn của lớp chưa tới năm cuối: ghi "Chưa có khóa năm cuối ở kỳ này" kèm liên kết sang Tiến độ.
3. **Ba mục:** Danh sách · Môn còn vướng · Làm đồ án. Bộ lọc lớp áp cho hai mục đầu.
   - **Danh sách:** thẻ đếm Đủ yêu cầu, Chỉ chờ điểm, Còn thiếu. (tôi quyết) Hai trạng thái còn lại chỉ hiện khi khác 0. Cột "HP đang học" đổi thành "Còn vướng gì", ví dụ "Đồ án tốt nghiệp; thiếu 4 tín chỉ tự chọn" hoặc "Chờ điểm 2 học phần"; hiện tối đa hai mục rồi "và N mục khác". Cột hạng dự kiến giữ nguyên.
   - **Môn còn vướng:** mỗi dòng một học phần bắt buộc, gồm số người chưa đạt và chưa đăng ký lại, số người đang học lại hoặc chờ điểm; bấm vào xem danh sách; xuất Excel.
     - Tính từ kết quả đã lưu: lý do `MISSING_REQUIRED_COURSE`, và `FAILED_COURSE` có `isMandatory`. "Đang học lại" khi cùng sinh viên có `PENDING_REQUIRED_COURSE` cùng mã.
     - (tôi quyết) Học phần tự chọn không liệt kê theo môn vì có thể thay bằng môn khác; hiện một dòng cho mỗi nhóm còn thiếu tín chỉ.
   - **Làm đồ án:** giữ như đợt E.
4. **Chi tiết sinh viên:** câu kết luận (đợt F), điều kiện chưa đạt và đang chờ, tín chỉ tự chọn còn thiếu, hạng dự kiến; môn còn thiếu xếp theo học kỳ. Bỏ danh sách học phần đã đạt; thêm liên kết "Xem tiến độ" mở đúng sinh viên. Bảng điểm giữ nguyên.
5. **Tổng quan:** thẻ tốt nghiệp chỉ tính khóa cuối; số lớn là số đủ yêu cầu, chú thích "N chỉ chờ điểm · M còn thiếu".
6. **Máy chủ:** mỗi lần cập nhật vẫn đánh giá mọi nhóm (đã chốt 27/11); chỉ đổi phần hiển thị. Thêm một API tổng hợp môn còn vướng, dùng quyền `graduation.read` và phạm vi lớp như danh sách hiện có. Xuất tệp hiện có giữ nguyên.

## Nghiệm thu

Đo ngày 28/11/2026 bằng truy vấn chỉ đọc, kỳ xét HK1 2026–2027, để đối chiếu trên bản sao:

| Số | Giá trị |
|---|---|
| K46 | 104 = 0 đủ yêu cầu + 76 chỉ chờ điểm + 28 còn thiếu |
| Đồ án tốt nghiệp (chưa đạt, chưa đăng ký lại) | 15 |
| Phát triển ứng dụng mã nguồn mở | 9 |
| Thực tập nghề nghiệp | 6 |

Số đổi theo dữ liệu; khi kiểm phải truy vấn lại trên chính bản sao đó.

## Để người viết mã quyết

Cách chia thành phần giao diện. Kế hoạch chi tiết cần kiểm trước: trang Tiến độ có nhận mã sinh viên từ địa chỉ để mở đúng người hay chưa.
