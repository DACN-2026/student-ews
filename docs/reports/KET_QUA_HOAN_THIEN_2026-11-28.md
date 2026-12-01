# Kết quả hoàn thiện hệ thống (đợt I, J, việc tồn đọng, kiểm toàn hệ thống)

Ngày làm: 28–29/11/2026. Kế hoạch: `docs/superpowers/plans/2026-11-28-hoan-thien-he-thong.md`.
Kiểm trên bản sao cơ sở dữ liệu, nguồn dữ liệu bị tắt. Dữ liệu là bộ giả lập. Bản gốc không bị ghi.
Mã đã commit (`ae028fe`), gộp vào `fix/kiem-thu-he-thong` và chạy ngày 29/11/2026, chưa push. Bản đang chạy mới được kiểm khi chưa đăng nhập. Đợt H nằm chung lần commit này, kết quả riêng ở `KET_QUA_SUA_DOT_H_2026-11-28.md`.

## 1. Đã đổi

| Chỗ | Nay |
|---|---|
| Tổng quan | Quản trị và cố vấn có khối **Cần liên hệ**: hồ sơ quá hạn theo dõi, tín hiệu khẩn, số điện thoại bấm gọi. Chưa xác định được kỳ đang học thì ghi đúng như vậy, không ghi "không có tín hiệu". Bỏ chữ "thời gian thực" vì số liệu theo lần cập nhật gần nhất |
| Danh sách sinh viên | Thêm GPA tích lũy, tín chỉ nợ, cố vấn; ghi tên kỳ đã đánh giá trên cả ba cột lấy từ kỳ đó (màn hình và Excel); lọc "Đang nghỉ tạm thời" |
| Tín hiệu sớm | Cột cố vấn; xuất Excel, PDF |
| Tiến độ đào tạo | Cột trạng thái; tìm kiếm lọc ngay khi gõ; ghi rõ cách tính ở "Mới nhất"; chi tiết trên điện thoại thành thẻ, mỗi học kỳ chỉ ghi trạng thái một lần |
| Cảnh báo học tập | Vai không ghi được hỗ trợ thấy nút "Xem" và câu chỉ ai ghi; kỳ cũ không còn ghi "0 sinh viên có nguy cơ"; kỳ chỉ có kết quả thiếu dữ liệu vẫn hiện và xuất được; câu giải thích đã lưu đọc bằng tiếng Việt, GPA dấu phẩy, tỷ lệ theo phần trăm |
| Hồ sơ sinh viên | Xuất Excel cho quyết định và miễn giảm học phí; bỏ thông tin thừa và chữ kỹ thuật; điện thoại thấy cả Điểm 4 của từng môn, tiêu đề học kỳ dài không còn rớt dưới mũi tên mở |
| Xét tốt nghiệp | Tệp xuất đổi theo màn hình: "Xét tốt nghiệp", "Đủ yêu cầu / Chỉ chờ điểm / Còn thiếu", tên tệp theo khóa và học kỳ; giữ bộ lọc khi đổi tab |
| Tệp tải về | Mọi nút tải báo lỗi ngay tại chỗ và tự gia hạn phiên; số trong PDF viết dấu phẩy như màn hình |
| Phân quyền, bảo mật | Không tự khóa hoặc tự gỡ quyền quản trị của mình; đổi mật khẩu thu hồi các phiên khác |
| Điện thoại (375 px) | Các bảng chính ở Đào tạo, Phân quyền, Cập nhật dữ liệu, Tốt nghiệp, Tiến độ, Báo cáo thành thẻ hoặc vừa màn hình |

## 2. Số liệu đã đối chiếu trên bản sao

Các số giữa trang, tệp xuất và cơ sở dữ liệu khớp nhau. Chỗ khác nhau là do khác phạm vi, đã ghi trên màn hình.

| Số | Giá trị | Phạm vi |
|---|---|---|
| Danh sách sinh viên | 625 | Mọi người, kể cả đã rời lớp |
| Tổng quan | 623 | Không tính người đã rời lớp, đang nghỉ |
| Báo cáo cảnh báo | 624 (đánh giá 622) | Không tính người đã rời lớp |
| Cần can thiệp | 324 = 178 nguy cơ cao + 146 cần chú ý | Trùng Tổng quan, hàng đợi, tóm tắt |
| Quá hạn theo dõi / Chờ đóng / Lịch sử | 23 / 79 / 9 | |
| Tín hiệu khẩn | 63 | Trùng Tổng quan và danh sách |
| Tiến độ đáp ứng | 294 (Tổng quan) và 300 (trang Tiến độ) | Hai mốc tính khác nhau, xem quyết định 1 |
| Xét tốt nghiệp đợt mới nhất | 84 = 0 đủ + 59 chờ điểm + 25 còn thiếu | Khóa năm cuối |
| Làm đồ án / Môn còn vướng | 100 sinh viên / 104 sinh viên, 28 môn | |

Cố vấn (một lớp): 57 sinh viên, 21 cảnh báo, 1 quá hạn, 14 chờ đóng.

## 3. Bằng chứng

- Test: frontend 298/298; backend 695 đạt, 0 lỗi, 1 bỏ qua (696).
- Kiểm kiểu 0 lỗi; lint tệp đã đổi 0 lỗi (còn cảnh báo có sẵn: 13 ở frontend, 2 ở backend); build cả hai ứng dụng đạt.
- Bốn vai (quản trị, cố vấn, khoa, công tác sinh viên) ở 1440 và 375 px, trên bản build cuối: cả 8 lượt không tràn ngang, không chữ dưới 12 px, không lỗi tải, không lỗi console. Ngoại lệ đúng thiết kế: công tác sinh viên gõ thẳng địa chỉ Xét tốt nghiệp thì bị từ chối (mã 403) và thấy "Không có quyền truy cập".
- Bấm thật mọi nút xuất bằng tài khoản quản trị: 13 lượt đều ra đúng tệp Excel hoặc PDF.
- Thao tác ghi (hoạt động hỗ trợ, đóng hồ sơ, tài khoản, ngưỡng cảnh báo, kế hoạch đào tạo) chạy đúng trên bản sao.
- Một lượt rà độc lập toàn bộ thay đổi: 0 lỗi nghiêm trọng, 2 lỗi quan trọng, 8 lỗi nhỏ. Đã sửa 2 lỗi quan trọng và 3 lỗi nhỏ người dùng nhìn thấy được, mỗi mục có test trượt trước.

## 4. Chỗ đã chọn thay bạn (đổi được)

1. Giữ hai cách tính tiến độ "mới nhất" (294 và 300); trang Tiến độ ghi rõ mốc.
2. GPA, tín chỉ nợ ở danh sách lấy từ kỳ cảnh báo đã đánh giá gần nhất.
3. Khối "Cần liên hệ" chỉ cho vai ghi được hỗ trợ.
4. Vai không ghi hỗ trợ thấy "Xem" kèm câu chỉ người xử lý.
5. Đổi mật khẩu kết thúc mọi phiên khác của tài khoản.
6. Bỏ cột năm, kỳ "trạng thái" ở Đào tạo vì nguồn không có trạng thái.
7. Ngày sinh nằm dưới tên, giới tính không hiện trên bảng (vẫn có trong Excel).

## 5. Chưa làm hoặc cần biết

- Trang chỉ xuất được báo cáo cảnh báo. Ba loại xuất tiến độ, rèn luyện, nhật ký chỉ gọi được qua API và còn chữ tiếng Anh; tệp tiến độ lấy theo đợt tính đã lưu nên số dòng khác trang Tiến độ.
- Máy chủ vẫn nhận ngày theo dõi trong quá khứ nếu gọi API trực tiếp; giao diện đã chặn.
- Lỗi nhỏ để lại từ lượt rà:
  - Kỳ đánh giá gần nhất ở danh sách sinh viên tính riêng với trang Cảnh báo; hai nơi chỉ lệch nếu kỳ mới nhất chỉ có kết quả của người đang nghỉ.
  - Bảng dạng thẻ chưa tối ưu cho trình đọc màn hình.
  - Câu lý do tốt nghiệp chỉ đổi dấu phẩy với mẫu câu hiện có.
  - Tệp tín hiệu cắt ở 10.000 dòng.
  - Hai thao tác quản trị cùng lúc hiếm gặp: phiên gia hạn đúng lúc đổi mật khẩu có thể còn sống; một quản trị khóa hết quản trị khác rồi mất quyền; tên đăng nhập phân biệt hoa thường.
- Đối chiếu với kế hoạch giảng dạy 2026–2027 (bản PDF ký 04/05/2026, chỉ đọc bản gốc ngày 02/12/2026):
  - Môn của mọi bảng từ K50 đến K46 đều có trong danh mục môn; các kế hoạch trong hệ thống của K49 đến K46 không thiếu, không thừa môn.
  - Học kỳ 3 của K49: hệ thống ghi tối thiểu 6 tín chỉ tự chọn và xét riêng 1 tín chỉ GDTC 3, tổng 7 như tài liệu.
  - Chương trình nguồn đủ môn cho `CQ25CT`, `CQ24CT`, `CQ23CT-MMT`, `CQ23CT-PM`, `CQ22CT-MMT`, `CQ22CT-PM`. Ba chuyên ngành K48 (`CQ24CT-MMT`, `CQ24CT-PM`, `CQ24CT-KHDL`) nguồn không có dòng nào cho học kỳ 6; hệ thống bổ sung đủ theo kế hoạch của trường. K48 đang học học kỳ 5 nên chưa sinh viên nào thuộc ba mã này.
  - K50 chưa có chương trình và sinh viên trong dữ liệu.
- Kế hoạch học kỳ 6 của `CQ24CT-MMT`, `CQ24CT-PM` đang khoá trong hệ thống, của `CQ24CT-KHDL` đang là bản nháp. Chữ "dự thảo" ở bản tóm tắt `docs/ke-hoach-dao-tao-2026-2027.md` không có trong bản PDF đã ký.
- Sửa thêm ngày 02/12/2026 (chưa gộp, chưa chạy bản thật): bảng điểm theo chương trình đào tạo và chi tiết tiến độ chỉ hiện đến học kỳ sinh viên đang học theo lộ trình của chính họ; học kỳ sau chỉ hiện khi đã học trước, và chỉ các môn đó. Kiểm trên bản sao: frontend 303/303, kiểm kiểu và build đạt, xem trên màn hình 1440 và 375 px.
- Đã bỏ theo ý bạn ngày 02/12/2026: thời gian học tối đa. Học phần tương đương không phải việc chờ: nguồn không có danh mục, hệ thống không ghép môn chỉ vì trùng tên.
- Việc bạn tự làm trên dữ liệu thật: xóa ghi chú thử, khóa tài khoản demo.

## 6. Việc bạn test

**Quản trị**
1. Tổng quan: khối "Cần liên hệ", bấm tên, bấm "Xem tất cả".
2. Sinh viên: lọc, đọc GPA và tín chỉ nợ, xuất Excel; mở một hồ sơ, xem các tab, xuất PDF và Excel.
3. Cảnh báo: ghi một hoạt động hỗ trợ, đặt ngày theo dõi, đóng một hồ sơ chờ đóng; xem Tín hiệu sớm và xuất.
4. Xét tốt nghiệp: ba tab, đổi lớp, xuất tệp.
5. Phân quyền: tạo tài khoản thử, phân công cố vấn, khóa lại.
6. Cấu hình: "Kiểm tra thay đổi" (không ghi dữ liệu).

**Cố vấn**: chỉ thấy lớp mình; làm lại bước 1–3.
**Khoa, Công tác sinh viên**: xem được, không có nút ghi; Công tác sinh viên không có mục Xét tốt nghiệp.
**Điện thoại**: mở Tổng quan, hàng đợi, ngăn kéo hồ sơ, tiến độ chi tiết.

Ghi lại trang, vai và việc đang làm khi thấy sai; gửi một lần.
