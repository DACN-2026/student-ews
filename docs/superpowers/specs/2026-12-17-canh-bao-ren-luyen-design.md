# Thiết kế: Cảnh báo rèn luyện

Ngày 17/12/2026. Thay cho bản nháp ngày 16/12/2026. Chưa viết mã.

## 1. Mục đích

Hệ thống lấy điểm rèn luyện đã nhập từ hệ thống khác, xếp mỗi sinh viên vào một mức, để cố vấn học tập hoặc người phụ trách lọc ra, theo dõi và ghi chú việc nhắc nhở. Người dùng thao tác giống trang **Cảnh báo học tập**.

**Mục tiêu**
- Xếp 5 mức theo học kỳ, theo quy định áp dụng cho kỳ đó.
- Lọc, xem căn cứ, đánh dấu trạng thái theo dõi và ghi chú.

**Không làm**
- Không sửa, xóa hay quản lý điểm rèn luyện. Điểm sai thì sửa ở hệ thống nguồn, nhập lại rồi chạy lại đánh giá.
- Không tính lại điểm thành phần, điểm cộng hay việc nâng bậc xếp loại.
- Không tự áp dụng tạm ngừng học hay buộc thôi học.
- Đợt này chưa đưa lên trang tổng quan, báo cáo thống kê và xuất file.
- Không xét mức độ tham gia hoạt động, và không ghép với cảnh báo học tập.

**Coi là thất bại nếu**: số liệu hoặc danh sách của Cảnh báo học tập bị thay đổi, hoặc người dùng phải học một cách thao tác khác.

## 2. Căn cứ

| Bộ tiêu chí | Văn bản | Học kỳ áp dụng |
|---|---|---|
| `QD-99-2016` | Quyết định 99/QĐ-ĐHĐL ngày 24/02/2016 | Đến hết năm học 2025–2026 |
| `TT-40-2026` | Thông tư 40/2026/TT-BGDĐT, hiệu lực 30/06/2026 | Từ HK1 2026–2027 |

Với `TT-40-2026` đây là sàng lọc để hỗ trợ sinh viên: Thông tư không quy định cảnh báo rèn luyện.

## 3. Cách xếp mức

Điểm dùng để xét là `LastScore` của trường, coi là điểm cuối.

| Mức | Tên | `QD-99-2016` | `TT-40-2026` |
|---|---|---|---|
| 0 | An toàn | từ 65 | từ 70 |
| 1 | Theo dõi | 60 đến dưới 65 | 60 đến dưới 70 |
| 2 | Chú ý | 55 đến dưới 60 | 55 đến dưới 60 |
| 3 | Nguy cơ | 50 đến dưới 55 | 50 đến dưới 55 |
| 4 | Loại yếu (bộ cũ: yếu hoặc kém) | dưới 50 | dưới 50 |

Tham số: `{"min": 50, "level_margins": [15, 10, 5]}` cho bộ cũ, `[20, 10, 5]` cho bộ mới.

| Tiêu chí | `QD-99-2016` | `TT-40-2026` |
|---|---|---|
| Điểm học kỳ | `LastScore` của kỳ | như vậy |
| Điểm năm học | Trung bình các kỳ, làm tròn hàng đơn vị | Trung bình các kỳ, giữ thập phân |
| Điểm toàn khóa | Trung bình tất cả các kỳ, làm tròn | Trung bình các điểm năm học, giữ thập phân |
| Yếu hoặc kém liên tiếp | Từ 2 kỳ: mức 4 "Diện tạm ngừng học"; 1 kỳ: không xếp mức | không có |

- Mức của sinh viên là mức cao nhất trong các tiêu chí đang bật.
- Điểm năm và toàn khóa tính đến học kỳ đang xét, giải thích ghi "tính trên n kỳ".
- Toàn khóa có kỳ thuộc cả hai giai đoạn: dùng cách tính của bộ đang chạy.
- **Người viết quyết**: học kỳ hè (HK03) không vào bất kỳ phép tính nào (Quyết định 99, Điều 11.1).
- **Người viết quyết**: chuỗi "liên tiếp" tính trên các kỳ chính. Kỳ sinh viên nghỉ học tạm thời được bỏ qua. Kỳ đang học mà thiếu điểm thì chuỗi dừng và giải thích ghi rõ.
- **Người dùng quyết** (18/12/2026): tiêu chí liên tiếp chỉ có mức 4. Một kỳ yếu, kém đã được tiêu chí điểm học kỳ báo "Loại yếu", không báo thêm lần nữa.
- Chuỗi liên tiếp từng đạt 2 kỳ trước đó: giải thích ghi thêm, vì lần thứ hai thì buộc thôi học (Điều 13.5).

### Ai được xét

| Tình huống | Kết quả |
|---|---|
| Kỳ chưa có điểm rèn luyện nào | Không chạy được, báo "Kỳ chưa có điểm rèn luyện" |
| Có điểm kỳ | Xếp mức, trừ người thuộc dòng cuối |
| Đang học, chưa có điểm kỳ, lớp đã có người có điểm | "Chưa đủ dữ liệu" |
| Đang học, lớp chưa có ai có điểm kỳ | Không vào danh sách (lớp chưa nhập điểm) |
| Nghỉ học tạm thời, thôi học, bị buộc thôi học | "Không xét": không vào danh sách, chỉ đếm ở phần xem trước |

Trạng thái học tập xác định theo quyết định của trường, cùng quy tắc với Cảnh báo học tập (nghỉ học, trở lại, buộc thôi học, thôi học). Dữ liệu ngày 17/12/2026 không có quyết định đình chỉ nào; khi có thì người bị đình chỉ cũng "Không xét".

## 4. Giao diện

### Trang "Cảnh báo rèn luyện" (mục menu mới, `/canh-bao-ren-luyen`)

```
[Chạy đánh giá]  Bộ tiêu chí   Lần chạy gần nhất…
Tìm MSSV/họ tên | Năm học | Học kỳ | Tiêu chí | Xem xét | Lớp
Tất cả · Loại yếu · Nguy cơ · Chú ý · Theo dõi · An toàn · Chưa đủ dữ liệu
MSSV | Họ tên | Lớp | Mức | Chỉ số | Tiêu chí theo mức | Xem xét
```

- Mở trang ở học kỳ hiện tại, như Cảnh báo học tập. Kỳ hiện tại (HK1 2026–2027) chưa có điểm rèn luyện nên trang đang trống; dữ liệu mới nhất là HK2 2025–2026.
- **Chạy đánh giá**: chọn năm học, học kỳ, bộ tiêu chí, khóa hoặc lớp. Xem trước số sinh viên sẽ được đánh giá và số đã có điểm rèn luyện.
- Bộ chọn sẵn: kỳ đến hết 2025–2026 là `QD-99-2016`, từ 2026–2027 là bộ mặc định của tab Rèn luyện (ban đầu `TT-40-2026`). Chọn lệch giai đoạn thì hiện lời nhắc, vẫn cho chạy.
- **Xem xét**: bấm một dòng để xem căn cứ; chọn Chờ xem xét, Xác nhận hoặc Bỏ qua, kèm ghi chú. Như trang học tập, yêu cầu xem xét từ mức 2 và với "Chưa đủ dữ liệu". Mỗi sinh viên mỗi kỳ một ghi chú.
- Chạy lại: mức tính lại, trạng thái và ghi chú giữ nguyên.
- So với trang học tập: không có "Chép tiêu chí từ kỳ đã chốt" và cột "QĐ cảnh báo".

### Trang "Bộ tiêu chí cảnh báo" (dùng chung, hai tab)

- Tab **Học tập** và **Rèn luyện**. Mỗi tab có danh sách và bộ mặc định riêng.
- Thêm, sửa, xóa, đặt mặc định như hiện có. Không xóa bộ mặc định hoặc bộ đã dùng để đánh giá.
- Mở từ trang cảnh báo nào thì vào đúng tab; "Về danh sách cảnh báo" quay lại đúng trang.
- Bộ rèn luyện tạo mới để tiêu chí liên tiếp **tắt**, vì Thông tư 40 không có quy định này.

### Hồ sơ sinh viên

Tab cảnh báo hiện có chia hai phần **Học tập** và **Rèn luyện**. Phần rèn luyện cùng bố cục với phần học tập: ô tóm tắt, biểu đồ chỉ số, biểu đồ theo tiêu chí, điểm so với ngưỡng và bảng từng kỳ. Không có "QĐ cảnh báo của Trường" và thẻ "Nhận xét" (các quy tắc nhận xét hiện viết riêng cho học tập).

### Quyền

Dùng lại quyền chạy đánh giá, xem xét và sửa bộ tiêu chí hiện có. Phạm vi sinh viên được xem giống Cảnh báo học tập.

## 5. Cách xây dựng

| Cách | Được | Mất |
|---|---|---|
| **A. Bảng riêng cho rèn luyện (chọn)** | Không đụng dữ liệu và truy vấn học tập | Lặp lại một số truy vấn |
| B. Thêm cột phân loại vào bảng cảnh báo hiện có | Ít bảng và truy vấn hơn | Phải sửa và lọc lại cả trang tổng quan, báo cáo đang đọc các bảng này; sót một chỗ là số liệu học tập sai |

Chọn A vì tổng quan và báo cáo thống kê đang đọc thẳng bảng kết quả học tập. Bản nháp trước ghi cách B.

- Bảng mới cho bộ tiêu chí, tiêu chí, đợt chạy và kết quả rèn luyện, cùng cấu trúc với bảng học tập. Kết quả duy nhất theo sinh viên và học kỳ. Đợt chạy lưu lại cấu hình bộ tiêu chí.
- Tạo sẵn hai bộ `QD-99-2016` và `TT-40-2026`.
- Phần giao diện dùng lại thành phần của trang học tập (nhãn mức, trạng thái, hộp xem xét, bộ lọc). Giữ nguyên cỡ chữ, nút và màu.
- Điểm lấy từ `student_conduct_scores`; bảng này không thay đổi.

**Người làm mã tự quyết**: tên bảng, đường dẫn API, cách chia gói mã, công thức "Chỉ số" trên thang 100 (cùng ý nghĩa 0–1 như trang học tập).

## 6. Kiểm thử cần có

- Đúng mức tại các mốc 50, 55, 60, 65, 70 ở cả hai bộ.
- Làm tròn (49,5 thành 50 ở bộ cũ) và hai cách tính toàn khóa.
- Chuỗi liên tiếp: học kỳ hè, kỳ nghỉ học, kỳ thiếu điểm.
- "Chưa đủ dữ liệu", "Không xét", kỳ chưa có điểm.
- Chạy lại giữ trạng thái và ghi chú.
- Kiểm thử của Cảnh báo học tập vẫn qua.

## 7. Câu hỏi còn mở với nhà trường

Không chặn việc làm; thiết kế đang dùng giả định ghi kèm.

| Câu hỏi | Giả định hiện tại |
|---|---|
| Sau 30/06/2026, khi chưa có quy định mới, trường còn áp dụng tạm ngừng học theo Điều 13.4 không? | Không, bộ mới không có tiêu chí liên tiếp |
| HK2 2025–2026 theo văn bản nào? | Quyết định 99 |
| Trường đã có quy định chi tiết theo Thông tư 40 chưa? | Chưa, dùng mốc của Thông tư |
| `LastScore` đã là kết quả cuối (gồm điểm cộng, nâng bậc) chưa? | Là kết quả cuối. Trong dữ liệu, `StatusID` 1 đi với dòng có điểm, 0 với dòng chưa có điểm |
| Điểm 0 (hiện có 1 sinh viên, HK1 2025–2026) là điểm thật hay chưa chấm? | Điểm thật, xếp "Loại yếu" |
| Mốc 55 và 60 có phù hợp với khoa không? | Có, chỉnh được trong bộ tiêu chí |
