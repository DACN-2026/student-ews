# Kế hoạch kiểm thử SEWS: xử lý, dữ liệu, giao diện và trải nghiệm

**Ngày lập:** 26/11/2026. **Trạng thái:** đã duyệt phương án B ngày 26/11/2026 (kiểm bản ở thư mục chính gồm thay đổi chưa commit; được sao `cntt-portal` sang CSDL kiểm thử trên máy). Đang thực hiện.

## 1. Câu hỏi cần trả lời

1. Hệ thống xử lý đúng chưa (cảnh báo, tiến độ, dự kiến tốt nghiệp, hỗ trợ, phân quyền, báo cáo)?
2. Dữ liệu lưu và hiển thị có khớp nhau từ nguồn → CSDL → API → màn hình → tệp xuất không?
3. Giao diện có lỗi hiển thị hoặc lỗi trải nghiệm nào không?

Đầu ra là danh sách lỗi có bằng chứng và mức độ, kèm kết luận từng nhóm. **Đợt này chỉ kiểm thử và báo cáo, không sửa mã.** Sửa lỗi là bước sau, bạn chọn lỗi nào làm trước.

## 2. Hiện trạng (đọc từ tài liệu và mã, chưa chạy lại)

| Đã có | Còn thiếu |
|---|---|
| Rà soát 17/10: 18 lỗi, báo cáo ghi đã sửa. | Đợt đó chưa kiểm trực quan trên trình duyệt. |
| Rà soát dữ liệu 18/10: 625 hồ sơ, 31.141 lượt học, không phát hiện thiếu bản ghi nguồn. | Cần đối chiếu lại sau các lần sửa mã tiếp theo. |
| Kế hoạch 41 ca (`docs/KE_HOACH_KIEM_THU_HE_THONG.md`) và báo cáo 02–03/11: 12 tình huống nghiệp vụ đạt kiểm tra API trên dữ liệu thử. | Cả 41 ca đang **BLOCKED** (0 PASS): chủ yếu thiếu kiểm UI, phê duyệt nghiệp vụ, xử lý khoá API công khai và ngưỡng hiệu năng. |
| Sau báo cáo 03/11 còn sửa tiếp: phiên đăng nhập/đăng xuất, trang làm mới phiên, phạm vi dashboard lịch sử. Có tệp bằng chứng. | Chưa thấy báo cáo tổng hợp cho đợt sửa này; lỗi màn làm mới phiên (`renew`) được ghi trước khi sửa, chưa thấy ghi nhận kiểm lại trên UI. |

Hai tài liệu của đợt 02–03/11, cùng 41 tệp đã sửa và nhiều tệp mới, **đang nằm chưa commit ở thư mục chính** `D:\Student Monitoring System`. Worktree hiện tại (commit `b62d37c`) không có chúng.

## 3. Phương án

| Phương án | Nội dung | Được | Mất |
|---|---|---|---|
| A. Chạy lại toàn bộ 41 ca | Lặp lại API và thêm UI | Đầy đủ nhất | Lâu; lặp phần API đã làm; vẫn vướng các chặn phê duyệt |
| **B. Lấp khoảng trống (đề xuất)** | Hồi quy tự động, đối chiếu dữ liệu thật, kiểm UI/UX toàn bộ màn hình, 41 ca dùng làm kịch bản UI | Trả lời đúng 3 câu hỏi, tận dụng việc đã làm | Không kiểm lại thủ công từng nhánh API đã đạt |
| C. Chỉ duyệt giao diện | Đi qua các màn hình | Nhanh | Không kết luận được dữ liệu và xử lý đúng hay sai |

## 4. Chuẩn bị và an toàn dữ liệu

- **Mã được kiểm:** bản ở thư mục chính, gồm cả thay đổi chưa commit. Ghi lại dấu vân tay các tệp trước khi chạy. Chạy trên một bản sao, không sửa thư mục chính.
- **CSDL:** không ghi vào `cntt-portal` (cổng 5432). Dùng hai bộ:
  - **Bộ thật (bản sao):** sao `cntt-portal` sang CSDL kiểm thử riêng trên máy này, dùng cho tầng 1 và 2.
  - **Bộ giả (`TEST-*`):** cụm thử đã dựng ngày 03/11 (cổng 54832), dùng cho thao tác ghi và UI. Kiểm tra còn dùng được trước khi chạy.
- **Riêng tư:** ảnh chụp và nội dung màn hình mà tôi đọc sẽ đi vào cuộc hội thoại. Vì vậy UI chạy trên bộ giả; bộ thật chỉ truy vấn số tổng hợp và mã hồ sơ đã che.
- **Tài khoản:** quản trị, ban chủ nhiệm khoa, cố vấn lớp A, cố vấn lớp B, chỉ xem, bị khoá. Chỉ dùng tài khoản thử trên localhost.
- Không gọi API của Trường, không gửi thông báo, không commit/push/triển khai.

## 5. Các tầng kiểm thử

### Tầng 0 — Nền tự động

`typecheck`, `lint`, unit test hai ứng dụng, build production, smoke test (kể cả nhánh có đăng nhập và xuất tệp trên bộ giả). Lỗi ở đây được ghi trước khi đi tiếp.

### Tầng 1 — Tính toàn vẹn dữ liệu (bộ thật, chỉ đọc)

| Mã | Kiểm tra | Đạt khi |
|---|---|---|
| DL01 | Số hồ sơ, lớp, CTĐT, lượt học, bản ghi điểm, quyết định, miễn giảm, rèn luyện | Khớp mốc 18/10 hoặc giải thích được chênh lệch |
| DL02 | Bản ghi mồ côi, trùng định danh, trùng lượt học | Không có, hoặc có lý do nghiệp vụ |
| DL03 | Giá trị bất thường: điểm/GPA ngoài thang, tín chỉ âm, ngày sai, lỗi mã hoá tiếng Việt | Không có |
| DL04 | Ô trống, `VT`, chuyển/miễn | Không bị biến thành 0 hoặc F |
| DL05 | Tín chỉ tích luỹ | Học lại/cải thiện chỉ tính một lần |
| DL06 | Cấu hình CTĐT so với PDF trong `docs/` (K44: 150 = 104 + 46, đúng từng nhóm tự chọn; kế hoạch 2026–2027) | Khớp; chênh lệch được liệt kê |
| DL07 | Phạm vi theo dõi: nghỉ, thôi học, chuyển đi | Tổng ở các phân hệ giải thích được (ví dụ 625 / 623 / 622) |
| DL08 | Đợt đánh giá đã lưu | Đợt đang áp dụng đúng kỳ, phiên bản; đợt cũ không bị đổi |

### Tầng 2 — Xử lý nghiệp vụ

- Chọn **khoảng 20 hồ sơ** phủ các tình huống: bình thường, GPA thấp, nợ quanh 24 tín chỉ, học lại, học hè, `VT`, chuyển ngành, chuyển trường, bảo lưu, thôi học, gần tốt nghiệp, thiếu GDTC/GDQP.
- Với mỗi hồ sơ, **tính kết quả mong đợi độc lập** từ QĐ600, CTĐT và dữ liệu nguồn đã lưu, rồi mới so với hệ thống (cảnh báo, tiến độ, tốt nghiệp ở cùng mốc).
- Không áp ngưỡng QĐ600 cho K44. Nguy cơ do hệ thống tính không được hiển thị như quyết định chính thức.
- Chạy lại biên BI01–BI07 và 12 tình huống NV bằng runner có sẵn.

### Tầng 3 — Phiên đăng nhập, phân quyền, API

Đăng nhập đúng/sai, hết hạn, làm mới phiên, đăng xuất, khoá tài khoản giữa phiên. Mỗi vai trò thử đọc, ghi, xuất ngoài phạm vi bằng cả URL trên giao diện và gọi API trực tiếp. Đạt khi bị từ chối và không có dữ liệu thay đổi.

### Tầng 4 — Chức năng trên giao diện

| Mã | Màn hình | Luồng chính |
|---|---|---|
| UI01 | Đăng nhập, làm mới phiên | Sai mật khẩu, giới hạn thử, quay lại đúng trang sau đăng nhập |
| UI02 | Khung chung | Menu theo quyền, breadcrumb, thanh đầu trang, thông báo, đăng xuất |
| UI03 | Tổng quan | Bộ lọc, từng thẻ số liệu, liên kết đi tiếp |
| UI04 | Danh sách sinh viên | Tìm có dấu, lọc, phân trang, xuất. **Điều chỉnh 26/11:** hệ thống chỉ cập nhật theo dữ liệu Trường, không có chức năng thêm sinh viên; không kiểm luồng thêm/sửa/xoá/nhập, mà ghi nhận việc giao diện còn các nút này là lỗi |
| UI05 | Hồ sơ sinh viên (7 thẻ) | Tổng quan, rèn luyện, bảng điểm, quyết định, học phí, đăng ký, cảnh báo |
| UI06 | Đào tạo (7 thẻ) và chi tiết CTĐT | Tạo/sửa/xoá danh mục; kế hoạch khoá, nháp, lưu trữ |
| UI07 | Tiến độ đào tạo | Tra cứu, lọc, chi tiết, trạng thái chưa thể kết luận |
| UI08 | Cảnh báo học tập (3 thẻ) | Chạy đánh giá, giải thích tiêu chí, hỗ trợ/can thiệp, lịch sử |
| UI09 | Dự kiến tốt nghiệp | Chọn đợt, lọc trạng thái, chi tiết điều kiện, môn thay thế, xuất |
| UI10 | Phân quyền (3 thẻ) | Tài khoản, vai trò và quyền, phân công cố vấn |
| UI11 | Cấu hình cảnh báo | Sửa ngưỡng, kiểm tra nhập sai, rời trang khi chưa lưu |

Mỗi màn hình chạy theo vai trò có quyền và ít nhất một vai trò không có quyền. Theo dõi lỗi console và request thất bại.

### Tầng 5 — Trải nghiệm và khả năng truy cập

| Mã | Tiêu chí kiểm trên mọi màn hình |
|---|---|
| UX01 | Đủ trạng thái đang tải, rỗng, lỗi, không có quyền; lỗi không bị hiện thành "chưa có dữ liệu"; có cách thử lại |
| UX02 | Phản hồi sau thao tác; chặn bấm hai lần; xác nhận trước khi xoá; không mất dữ liệu đang nhập |
| UX03 | Tải lại, nút quay lại, mở liên kết trực tiếp; giữ bộ lọc, trang và thẻ đang xem |
| UX04 | Màn hình 1440, 1280, 768, 375 px: không tràn, che, cắt chữ; bảng rộng cuộn được; menu di động dùng được |
| UX05 | Dùng được bằng bàn phím; thứ tự và vòng focus; Escape đóng hộp thoại; nhãn cho ô nhập; tương phản màu; trạng thái không chỉ phân biệt bằng màu |
| UX06 | Tiếng Việt nhất quán, không còn câu tiếng Anh hay thuật ngữ kỹ thuật; định dạng ngày, số, GPA, học kỳ thống nhất |
| UX07 | Người dùng hiểu vì sao có kết luận, số liệu ở kỳ/mốc nào, bước tiếp theo là gì |
| UX08 | Phản hồi cũ không ghi đè lựa chọn mới khi đổi bộ lọc nhanh; mạng chậm hoặc đứt |

**Điểm nghi vấn thấy khi đọc mã, cần xác nhận trên giao diện** (chưa kết luận là lỗi):

- API đăng nhập trả thông báo tiếng Anh `Invalid credentials or inactive account`; ảnh quan sát ngày 03/11 cũng ghi nhận chuỗi này.
- `Sidebar.tsx` hiện nhãn "Quản trị hệ thống" khi không xác định được vai trò.
- Giao diện khai báo 6 nhãn vai trò, trong khi dữ liệu khởi tạo tôi thấy 3 vai trò chính; cần xem vai trò khác hiển thị ra sao.

### Tầng 6 — Nhất quán chéo và tốc độ

- Cùng kỳ, bộ lọc, tài khoản: Tổng quan = danh sách = chi tiết = Excel = PDF. Chỉ số khác định nghĩa phải có nhãn giải thích.
- Mở tệp xuất, kiểm tiếng Việt, số dòng, ngắt trang.
- Đo thời gian hiển thị các trang chính. Chỉ báo số đo, chưa kết luận đạt vì chưa có ngưỡng.

## 6. Cách ghi nhận lỗi

| Mức | Ý nghĩa |
|---|---|
| P0 | Lộ hoặc ghi dữ liệu ngoài quyền, mất dữ liệu |
| P1 | Kết luận học vụ hoặc số liệu sai; chức năng chính không dùng được |
| P2 | Dùng được nhưng gây hiểu nhầm, phải đi đường vòng; lỗi bố cục đáng kể |
| P3 | Thẩm mỹ, câu chữ nhỏ |

Mỗi lỗi gồm: mã ca, vai trò, bước tái hiện, mong đợi, thực tế, bằng chứng (ảnh, request, truy vấn đã che dữ liệu), mức độ, hướng sửa đề xuất. Trạng thái ca: PASS / FAIL / BLOCKED / Chưa chạy / Không áp dụng.

Tách rõ **PASS kỹ thuật** (đúng theo căn cứ đã đọc) với **nghiệm thu học vụ** (cần người phụ trách xác nhận), để việc chờ phê duyệt không làm mọi ca thành BLOCKED như đợt trước.

## 7. Thứ tự thực hiện

| Đợt | Việc | Đầu ra |
|---|---|---|
| 1 | Chuẩn bị môi trường, tầng 0 | Nền chạy được, lỗi tự động |
| 2 | Tầng 1 và 2 | Kết luận về dữ liệu và xử lý |
| 3 | Tầng 3 và 4 | Lỗi chức năng và phân quyền |
| 4 | Tầng 5 và 6 | Lỗi UI/UX, bảng đối chiếu, báo cáo tổng |

Gửi kết quả sau mỗi đợt. Gặp lỗi P0 thì báo ngay. Báo cáo cuối: `docs/reports/KET_QUA_KIEM_THU_<ngày>.md`.

## 8. Ngoài phạm vi và chặn đã biết

- Không kiểm tải đồng thời, kiểm thử xâm nhập, triển khai thật, hay mã trong `legacy/vite`.
- Không tự xử lý khoá API công khai (ca AT01 đang mở): chủ dịch vụ cần xác nhận và thu hồi/đổi khoá.
- Hai dòng môn tương đương cùng mã cũ `CT3114D` cần giáo vụ xác nhận.
- K50 và quy trình ngoại ngữ ngoài hệ thống: giữ theo xác nhận nghiệp vụ ngày 06/10.

## 9. Cần bạn quyết định

1. Chọn phương án (đề xuất: **B**).
2. Đồng ý kiểm bản ở thư mục chính (gồm thay đổi chưa commit)?
3. Đồng ý sao `cntt-portal` sang CSDL kiểm thử trên máy này?
