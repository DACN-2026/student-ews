# Kết quả đợt G: Lịch sử hỗ trợ

Ngày kiểm: 28/11/2026. Kế hoạch: `docs/superpowers/plans/2026-11-28-dot-g-lich-su-ho-tro.md`.
Kiểm trên bản sao cơ sở dữ liệu, nguồn dữ liệu bị tắt. Dữ liệu là bộ giả lập. Bản gốc chỉ được đọc. Mã đã commit (e27c035), gộp vào `fix/kiem-thu-he-thong` và đang chạy từ 28/11/2026, chưa push; trên bản đang chạy chỉ kiểm khi chưa đăng nhập.

## 1. Đã đổi

| Chỗ | Trước | Sau |
|---|---|---|
| Tính lại cảnh báo cùng học kỳ, cùng mức | Mỗi lần thêm một dòng "Phát hiện cảnh báo mới" cho mỗi hồ sơ | Không thêm dòng; hồ sơ vẫn nhận kết quả mới nhất |
| Lịch sử cập nhật chi tiết | Hiện mọi dòng đã lưu | Dòng hệ thống cùng đợt, cùng học kỳ, cùng nội dung hiện một dòng, kèm "Ghi N lần, lần đầu …" |
| Nhật ký hỗ trợ của sinh viên nhiều đợt | Trộn các đợt | Chia theo đợt; đợt đang xem mở sẵn; đợt chưa có hoạt động ghi rõ |
| "Hoạt động gần nhất" | Lấy của bất kỳ đợt nào | Chỉ của đợt đang xem |

Dòng đã lưu không bị xoá hay sửa. Không đổi cấu trúc cơ sở dữ liệu, quyền, cách tính cảnh báo.

## 2. Số liệu

Tính lại hai lần bằng cách lưu cấu hình theo dõi sớm (chỉ đổi tên chính sách nên không ai đổi mức), học kỳ HK02 2025–2026, mỗi lần 409 hồ sơ nhận lượt tính mới:

| Bản | Dòng phát hiện thêm lần 1 | Lần 2 |
|---|---:|---:|
| Trước đợt G (34f9418) | 324 | 324 |
| Đợt G | 0 | 0 |

Cả 648 dòng bản cũ thêm đều lặp lại đúng học kỳ và mức đã ghi. Bản cũ được chạy sau bản mới trên cùng bản sao.

Hiển thị, đo bằng API thật của 411 sinh viên rồi gộp bằng đúng hàm của giao diện (khớp truy vấn đo trên bản sao):

| Số | Đã lưu | Hiện sau gộp |
|---|---:|---:|
| Dòng "Phát hiện cảnh báo mới" | 11.630 | 1.362 |
| Dòng "Thay đổi mức nguy cơ" | 3.744 | 1.849 |
| Nhiều nhất trong một hồ sơ (hai loại) | 87 | 23 |
| Trung vị mỗi hồ sơ (hai loại) | 41 | 7 |

Cộng lại số lần của các dòng gộp bằng đúng 15.834 dòng đã lưu của 414 hồ sơ.

## 3. Bằng chứng

- Test: backend 687 (686 đạt, 1 bỏ qua), giao diện 230 đạt.
- `typecheck` và `build` đạt ở cả hai phần. `lint` không có lỗi; còn 2 cảnh báo ở backend và 14 ở giao diện, không do đợt này thêm.
- Một lượt rà độc lập toàn bộ thay đổi: không có lỗi nghiêm trọng hay quan trọng. Một câu trong hướng dẫn sử dụng viết rộng hơn thực tế đã được sửa; ba điểm nhỏ để lại: số ở đầu mục nhật ký đếm mọi đợt dù đợt đang xem chưa có hoạt động, báo cáo đặt "411 sinh viên" cạnh "414 hồ sơ" (3 sinh viên có hai đợt), và chưa có test dựng giao diện cho phần nhiều đợt.
- Giao diện ở 1440 và 375 px, không tràn ngang, không có lỗi tải, chữ trong lịch sử không nhỏ hơn 12 px:
  - Sinh viên hai đợt, đợt mới: hai tiêu đề đợt; đợt mới ghi "Chưa có hoạt động hỗ trợ trong đợt này."; "Hoạt động gần nhất" ghi "Chưa ghi nhận trong đợt này"; đợt cũ thu gọn.
  - Mở đợt đã hoàn tất từ trang Cảnh báo: đợt cũ mở sẵn và "Hoạt động gần nhất" lấy của đợt đó.
  - Sinh viên một đợt: không có tiêu đề đợt; lịch sử chi tiết 21 dòng, 13 dòng có "Ghi N lần".
  - Ghi một hoạt động trên bản sao (chỉ ở 1440 px): nằm ở đợt mới, đợt chuyển "Đang xử lý", đợt cũ giữ nguyên, tải lại trang vẫn đúng.

## 4. Chưa kiểm hoặc cần biết

- Trong ba sinh viên hai đợt chỉ xem giao diện của một người.
- Chỉ kiểm bằng vai Quản trị; đợt này không đổi quyền hay phạm vi dữ liệu.
- Tính lại cùng học kỳ, cùng mức không ghi dòng nên số liệu thay đổi trong cùng mức không còn để lại dấu trong lịch sử; số liệu hiện hành vẫn xem ở phần đánh giá của hồ sơ.
- Dòng gộp hiện số liệu của lần được ghi mới nhất, không phải của lần tính mới nhất.
- 29 dòng phát hiện không còn lượt tính để biết học kỳ nên không được gộp.
- Mục "Nhật ký hỗ trợ" của tệp PDF hồ sơ sinh viên vẫn in mã và ghi chú hệ thống bằng tiếng Anh; ngoài phạm vi đợt này, đề nghị đưa vào đợt J.
