# Kết quả sửa đợt F: các chỗ hiển thị sai và mốc buộc thôi học

Ngày kiểm: 28/11/2026. Kế hoạch: `docs/superpowers/plans/2026-11-28-dot-f-sua-cho-sai.md`.
Kiểm trên bản sao cơ sở dữ liệu, nguồn dữ liệu bị tắt. Dữ liệu là bộ giả lập. Bản gốc không bị ghi.

## 1. Đã sửa

| # | Chỗ sai | Sau khi sửa |
|---|---|---|
| 1 | Chi tiết tốt nghiệp ghi "Đạt yêu cầu chương trình" khi sinh viên còn thiếu tín chỉ | Chỉ ghi "Đạt" khi kết quả xét là đủ điều kiện; còn lại ghi trạng thái và số tín chỉ còn thiếu |
| 2 | Hai tiêu chí điểm rèn luyện đòi cấu hình mã trạng thái, không bật được | Dùng sẵn mã công nhận của Trường; tiêu chí bật được, mặc định vẫn tắt |
| 3 | Mọi quy tắc học vụ đều kèm lời nhắc về việc không đăng ký | Lời nhắc đó chỉ còn ở quy tắc không đăng ký và thiếu dữ liệu kỳ |
| 4 | Lịch sử can thiệp hiện "—" khi hồ sơ không còn kết quả cảnh báo đã lưu | Lấy tên, mã và lớp từ hồ sơ sinh viên; phạm vi xem không đổi |
| 5 | Câu chữ ghi "toàn khoa", "toàn trường", "quản trị", "cập nhật thông tin" | Ghi đúng phạm vi đang xem và việc chỉ tra cứu |
| 6 | Hồ sơ nói hai lần cùng một khoảng cách tới 24 tín chỉ nợ | Bỏ dòng dự báo khi đã có tín hiệu nợ |
| 7 | Nhãn bộ lọc mức cảnh báo dễ nhầm | "Nguy cơ cao (gồm cần xác minh)", "Nguy cơ cao đã xác định", "Chỉ cần xác minh" |
| 8 | Chuỗi cảnh báo còn dùng mốc 3 học kỳ | Từ HK2 2024–2025, hệ chính quy dùng mốc 2 học kỳ theo Thông báo 1270/TB-ĐHĐL |

Cách ghi ở mục 8:

- **Thuộc diện buộc thôi học, cần xét**: riêng các quyết định của Trường đã đạt mốc.
- **Dự kiến thuộc diện buộc thôi học**: phải tính cả kỳ hệ thống tính mà chưa có quyết định.
- Kỳ trước HK2 2024–2025 vẫn mốc 3 theo QĐ 600. Hệ khác chính quy vẫn mốc 3 ở phần đánh giá học vụ.
- Phần xét cứu xét của TB 1270 vẫn chỉ cho đợt HK2 2024–2025, K45–K48.
- Hệ thống không tự ra quyết định buộc thôi học.

## 2. Số liệu trước và sau

So 41 tệp số liệu (45 lượt gọi, đều thành công) giữa bản đang chạy và bản đã sửa, trên cùng bản sao.

| Chỉ số (tín hiệu sớm, kỳ đang học) | Trước | Sau |
|---|---:|---:|
| Chuỗi cảnh báo đã tới mốc thôi học | 18 | 45 |
| Chuỗi cảnh báo mức "cần chú ý" | 27 | 0 |
| Sinh viên mức Khẩn | 46 | 63 |
| Sinh viên mức Cần chú ý | 52 | 35 |
| Sinh viên mức Lưu ý | 188 | 188 |
| Tổng sinh viên có tín hiệu | 286 | 286 |

Trong 45 trường hợp tới mốc: **28 thuộc diện** theo quyết định, **17 dự kiến**.

Số cảnh báo đã lưu, trạng thái xét tốt nghiệp và số hồ sơ can thiệp không đổi. Biểu đồ xu hướng GPA ở Tổng quan chỉ lệch ở chữ số thập phân thứ 15 giữa hai lần chạy.

## 3. Bằng chứng

- Test: backend 668 (667 đạt, 1 bỏ qua), giao diện 200 đạt.
- `typecheck` và `build` đạt ở cả hai phần. `lint` không có lỗi; còn 2 cảnh báo ở backend và 14 ở giao diện, không do đợt này thêm.
- Xem giao diện ở 1440 và 375 px, không trang nào tràn ngang:
  - chi tiết tốt nghiệp của sinh viên năm cuối đang chờ điểm: "Đang hoàn thiện, chờ điểm · còn thiếu 18 tín chỉ";
  - Cấu hình: hai tiêu chí rèn luyện bật được; đã huỷ thay đổi, không lưu;
  - thẻ chuỗi cảnh báo của một trường hợp "thuộc diện" và một trường hợp "dự kiến";
  - Lịch sử can thiệp: 3 dòng đều có tên, trong đó bản sao có 1 hồ sơ không còn kết quả đã lưu;
  - hồ sơ có tín hiệu nợ: không còn dòng dự báo nợ lặp lại;
  - Tổng quan vai Cố vấn và vai Quản trị, tiêu đề trang Sinh viên;
  - danh sách mức của tab Cần can thiệp và tab Lịch sử can thiệp.

## 4. Chưa kiểm hoặc cần biết

- Kết quả cảnh báo **đã lưu** chỉ đổi chữ khi được tính lại (cập nhật dữ liệu hoặc lưu ngưỡng, do người dùng làm). Thẻ chuỗi cảnh báo và tín hiệu sớm đổi ngay vì được tính lúc xem.
- Câu mới của quy tắc chuỗi, không đăng ký hai kỳ, sau cứu xét và lời ghi chú căn cứ (mục 3) chỉ kiểm bằng test, chưa xem trên giao diện.
- Thẻ chuỗi cảnh báo và tín hiệu sớm không đọc hình thức đào tạo. Dữ liệu hiện chỉ có hệ chính quy.
- Câu sau cứu xét ghi "dự kiến tiếp tục thuộc diện" khi quyết định chưa đủ mốc, khác câu cố định trong kế hoạch.
- Đợt này không đổi cấu trúc cơ sở dữ liệu, quyền hay dữ liệu mẫu.
