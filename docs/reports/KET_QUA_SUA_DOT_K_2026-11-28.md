# Kết quả đợt K: Xét tốt nghiệp khóa cuối

Ngày kiểm: 28/11/2026. Kế hoạch: `docs/superpowers/plans/2026-11-28-dot-k-xet-tot-nghiep.md`.
Thiết kế: `docs/superpowers/specs/2026-11-28-xet-tot-nghiep-khoa-cuoi-design.md`.
Kiểm trên bản sao cơ sở dữ liệu, nguồn dữ liệu bị tắt. Dữ liệu là bộ giả lập. Bản gốc không bị ghi. Mã đã commit (34f9418), gộp vào `fix/kiem-thu-he-thong` và đang chạy từ 28/11/2026, chưa push; trên bản đang chạy chỉ kiểm khi chưa đăng nhập.

## 1. Đã đổi

| Chỗ | Trước | Sau |
|---|---|---|
| Tên trang | "Dự kiến tốt nghiệp" | "Xét tốt nghiệp" (đường dẫn giữ nguyên) |
| Phạm vi | Mọi khóa, kể cả khóa chưa tới năm cuối (519 sinh viên K47–K49, 518 ghi "Còn thiếu") | Chỉ khóa năm cuối ở kỳ đang xem; kỳ không có thì ghi "Chưa có khóa năm cuối ở kỳ này" |
| Mục của trang | Danh sách, Làm đồ án | Danh sách · **Môn còn vướng** · Làm đồ án |
| Cột trong danh sách | "HP đang học" | "Còn vướng gì" |
| Chi tiết sinh viên | Lặp lại cả danh sách học phần đã đạt | Kết luận, điều kiện chưa đạt và đang chờ, tín chỉ tự chọn thiếu, môn bắt buộc chưa hoàn thành theo học kỳ, liên kết "Xem tiến độ"; bảng điểm giữ nguyên |
| Thẻ Tổng quan | "73,1%" · "0 đủ yêu cầu · 76 đang hoàn thiện / 104 SV" | "0 đủ yêu cầu" · "76 chỉ chờ điểm · 28 còn thiếu" |
| Máy chủ | — | Thêm API tổng hợp môn còn vướng và xuất Excel, dùng quyền và phạm vi lớp hiện có. Cách tính kết quả tốt nghiệp không đổi |

Sửa thêm khi kiểm trên bản sao, mỗi mục có test:

- Dòng nhóm tự chọn hiện mã nội bộ ("Nhóm tự chọn B2:25"); nay ghi tên khối ("Tự chọn: Kiến thức chuyên ngành").
- Ở 375 px, tab "Môn còn vướng" đẩy hai cột số ra ngoài màn hình; nay bảng tự xuống dòng.
- Nút "Xem xét tốt nghiệp" ở trang cảnh báo dễ đọc nhầm; nay là "Xem kết quả xét tốt nghiệp".

## 2. Rà độc lập và phần sửa sau rà

Một lượt rà độc lập toàn bộ thay đổi: không có lỗi nghiêm trọng, một lỗi quan trọng và bảy lỗi nhỏ. Một lỗi nhỏ (cột danh sách) được nâng thành quan trọng sau khi đo trên bản sao. Đã sửa, mỗi mục có test trượt trước:

| Chỗ | Trước | Sau |
|---|---|---|
| Chi tiết: tín chỉ tự chọn | Sinh viên chỉ chờ điểm vẫn bị ghi “Còn thiếu N tín chỉ tự chọn” | Tách “còn thiếu” và “đang chờ kết quả”, theo cả từng nhóm |
| Chi tiết: câu kết luận | “Chỉ chờ điểm · còn thiếu N tín chỉ” | “Chỉ chờ điểm · còn N tín chỉ chờ kết quả” |
| Chi tiết: tiêu đề bảng môn | “Học phần bắt buộc còn thiếu” (gồm cả môn đang học) | “Học phần bắt buộc chưa hoàn thành” |
| Cột “Còn vướng gì” | “thiếu N tín chỉ tự chọn” gồm cả phần đang chờ | Còn học phần chưa có kết quả thì ghi “chưa tích lũy N tín chỉ tự chọn”; không còn thì giữ “thiếu N” |

Cột danh sách chỉ có số đã lưu, không tách được phần đang chờ, nên không ghi được số thiếu chính xác nếu không đổi cách tính.

## 3. Số liệu (kỳ xét HK01 2026–2027)

So 45 lượt gọi giữa bản trước đợt K và bản mới trên cùng bản sao: chỉ số của thẻ tốt nghiệp đổi (thêm các số theo trạng thái, bỏ nhãn "Khóa tốt nghiệp"). Số đợt xét, trạng thái từng đợt, cảnh báo, can thiệp và tín hiệu sớm giữ nguyên; GPA xu hướng chỉ lệch dưới 0,000000001 do thứ tự cộng.

| Số | Giá trị |
|---|---|
| K46 | 104 = 0 đủ yêu cầu + 76 chỉ chờ điểm + 28 còn thiếu |
| CQ22CT-PM | 84 = 59 chỉ chờ điểm + 25 còn thiếu |
| CQ22CT-MMT | 20 = 17 chỉ chờ điểm + 3 còn thiếu |
| Môn còn vướng | 22 học phần bắt buộc và 6 nhóm tự chọn; hai số của cả 22 học phần khớp truy vấn đo trước đợt |

Ba học phần nhiều người chưa đạt nhất (chưa đăng ký lại / đang học hoặc chờ điểm):

| Học phần | Chưa đăng ký lại | Đang học hoặc chờ điểm |
|---|---:|---:|
| Đồ án tốt nghiệp | 15 | 89 |
| Phát triển ứng dụng mã nguồn mở | 9 | 0 |
| Thực tập nghề nghiệp | 6 | 98 |

- Tệp Excel mở được, 328 dòng sinh viên, bằng tổng sinh viên của các yêu cầu.
- Cả 104 sinh viên K46 có số tín chỉ tích lũy ở chi tiết, không ai hiện "Chưa xác định".
- Mỗi sinh viên chỉ tính một lần trong một yêu cầu; không sinh viên "còn thiếu" nào vắng khỏi bảng môn còn vướng.
- Sau khi sửa: cả 76 sinh viên chỉ chờ điểm không còn chỗ nào ghi "thiếu" ở câu kết luận và mục tự chọn; 4 người trong số này trước đó bị ghi thiếu tín chỉ tự chọn.
- 18 sinh viên còn thiếu có mục tự chọn ở cột danh sách: ở 5 người, số đã lưu lớn hơn số thật sự thiếu (gồm cả phần đang chờ); cả 5 người đều còn học phần chưa có kết quả.

## 4. Bằng chứng

- Test: backend 678 (677 đạt, 1 bỏ qua), giao diện 230 đạt.
- `typecheck` và `build` đạt ở cả hai phần. `lint` không có lỗi; còn 2 cảnh báo ở backend và 14 ở giao diện, không do đợt này thêm.
- Xem giao diện ở 1440 và 375 px: Tổng quan, ba mục của trang, chi tiết một sinh viên còn thiếu và một chỉ chờ điểm, bảng điểm, "Xem tiến độ" (mở đúng người, đóng rồi trang dùng tiếp được); ở 375 px không trang nào tràn ngang.
- Chọn lớp ở "Môn còn vướng" rồi về "Danh sách": lớp được giữ.
- Vai Khoa: thấy đủ 104 sinh viên, hai lớp. Vai Cố vấn lớp năm cuối: chỉ thấy lớp mình (57 sinh viên). Vai CTSV: API trả 403.
- Cố vấn gửi mã lớp ngoài phạm vi: không thấy ai, danh sách lớp không lộ lớp khác; tệp xuất rỗng.
- Cố vấn mở tiến độ của sinh viên ngoài lớp: chỉ thấy "Không tìm thấy sinh viên trong phạm vi phụ trách của bạn." Địa chỉ có mã sai dạng thì bị bỏ qua.
- Cố vấn lớp chưa tới năm cuối (đổi phân công trên bản sao rồi trả lại): "Danh sách", "Môn còn vướng" và thẻ Tổng quan ghi "Chưa có khóa năm cuối ở kỳ này".
- Kỳ chưa có đợt xét: cả ba mục ghi "Chưa có đợt xét tốt nghiệp ở HK01 2022-2023."
- Cửa sổ xét tốt nghiệp ở tab cảnh báo của hồ sơ sinh viên vẫn mở được.
- Sau khi sửa theo lượt rà, xem lại trên trình duyệt ở 1440 và 375 px chi tiết của một sinh viên chỉ chờ điểm và một sinh viên vừa thiếu vừa chờ: đúng nhãn mới, không tràn ngang, không có lỗi tải.
- Đã xoá bản sao cơ sở dữ liệu, tắt máy chủ kiểm và cụm cơ sở dữ liệu kiểm. Ứng dụng đang chạy và cơ sở dữ liệu gốc không bị đụng.

## 5. Chưa kiểm hoặc cần biết

- Nhãn "chưa tích lũy N tín chỉ tự chọn" ở cột danh sách được kiểm bằng test và phép đo trên bản sao, chưa chụp riêng trên màn hình.
- Bản sao không có kỳ nào vừa có đợt xét vừa không có khóa năm cuối với vai Quản trị; trường hợp này kiểm bằng vai Cố vấn và bằng test.
- Không có sinh viên nào "đủ yêu cầu" trong dữ liệu hiện tại, nên chi tiết của trạng thái này chỉ kiểm bằng test.
- Nội dung tệp Excel được kiểm bằng số dòng và tên trang tính, chưa mở bằng Microsoft Excel.
- Mục "Làm đồ án" giữ như đợt E: cố vấn của lớp chưa tới năm thứ 4 vẫn thấy bảng rỗng với các số 0.
- Lỗi nhỏ từ lượt rà, chưa sửa: API tổng hợp đọc mã kỳ từ nhãn hiển thị; API xuất Excel trả 404 "Chưa có khóa năm cuối" cho kỳ chưa có đợt xét; thẻ Tổng quan ghi "ở kỳ này" khi chưa chọn kỳ; chi tiết ẩn số tín chỉ tự chọn không xác định được; hai nhóm của cùng một khối sẽ hiện trùng tên; thẻ Tổng quan bỏ qua đợt xét thuộc kỳ không có trong danh sách học kỳ.
- Có từ trước đợt này, chưa sửa: cửa sổ xét tốt nghiệp ở trang cảnh báo vẫn ghi tín chỉ tự chọn đang chờ là "Thiếu".
