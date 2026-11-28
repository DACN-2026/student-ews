# Đánh giá theo vai người dùng — 28/11/2026

## 1. Cách làm

- Đi qua các trang bằng bốn vai: Quản trị, Ban chủ nhiệm Khoa, Cố vấn học tập (cả màn hình 375 px), Công tác sinh viên.
- Chạy trên bản sao CSDL (dữ liệu cập nhật 26/11) với mã trong nhánh làm việc, gồm cả đợt E chưa gộp.
- Chỉ đánh giá, không sửa mã. Không thử lại các thao tác lưu.
- Cột "Xác nhận": **Mã** = thấy nguyên nhân trong mã; **Dữ liệu** = đối chiếu CSDL bản sao; **Màn hình** = mới chỉ nhìn thấy trên giao diện.

## 2. Kết luận ngắn

Các trang chính dùng được, nhưng còn ba nhóm vấn đề:

1. Một số chỗ **nói sai hoặc tự mâu thuẫn** (mục 3). Đây là phần nên sửa trước.
2. Người dùng **xem được việc nhưng chưa làm trọn được việc**: Khoa không phân công được cố vấn, Cố vấn không có danh sách việc cần làm (mục 4).
3. Còn **thông tin thừa và chữ kỹ thuật** trên hồ sơ, đào tạo, phân quyền (mục 5).

## 3. Bất hợp lý

| # | Vấn đề | Ai gặp | Xác nhận |
|---|--------|--------|----------|
| 1 | Chi tiết tốt nghiệp ghi "**Đạt yêu cầu chương trình**" cho sinh viên năm cuối còn thiếu tín chỉ (thấy 132/150, còn 2 học phần đang học). Cùng màn hình, bảng ghi "Đang hoàn thiện" và khuyến nghị ghi còn 2 học phần bắt buộc. Nguyên nhân: câu này chỉ đếm mục "cần xử lý", không tính học phần đang chờ điểm và số tín chỉ (`ForecastDetail.tsx:686-694`) | Khoa, Quản trị | Mã, Màn hình |
| 2 | Cấu hình ngưỡng ghi **chưa xác định được điểm rèn luyện đã công nhận** nên tắt hai tiêu chí rèn luyện. Trong khi đó Tổng quan, hồ sơ, tệp xuất và tín hiệu "Rèn luyện yếu, kém" đều đang coi trạng thái `1` là đã công nhận. Cấu hình cảnh báo dùng một danh sách riêng đang để trống | Quản trị | Mã |
| 3 | Thẻ **chuỗi cảnh báo học vụ** hiện câu hướng dẫn của trường hợp không đăng ký học phần ("chưa xác nhận lý do sinh viên không đăng ký"), vì mọi quy tắc bắt đầu bằng `ACADEMIC_` đều rơi vào câu này (`WarningVerification.tsx:191-197`) | Cố vấn, Khoa | Mã, Màn hình |
| 4 | Lịch sử hồ sơ đầy dòng "**Phát hiện cảnh báo mới · Hệ thống**": mỗi lượt tính lại thêm một dòng. Có hồ sơ tới 67 dòng; cùng một học kỳ lặp tới 31 lần. Phần lớn sinh ra lúc phát triển, nhưng cơ chế vẫn còn (mỗi lần cập nhật dữ liệu hay lưu ngưỡng) | Cố vấn, Quản trị | Mã, Dữ liệu |
| 5 | Tab Lịch sử can thiệp có **một dòng không tên, không lớp** (hoàn tất 30/09). Hồ sơ trỏ tới kết quả cảnh báo không còn trong CSDL, mà màn hình lấy tên từ kết quả đó thay vì từ sinh viên | Quản trị | Mã, Dữ liệu |
| 6 | Tổng quan của Cố vấn (một lớp) ghi "Tỷ lệ xếp loại học lực **toàn khoa**". Tổng quan Quản trị ghi "**toàn trường**" trong khi dữ liệu chỉ có một khoa | Cố vấn, Quản trị | Mã |
| 7 | Trang Sinh viên hứa "**cập nhật thông tin nhân thân**" nhưng hệ thống chỉ đọc (`students/page.tsx:60`) | Mọi vai | Mã |
| 8 | Khối tín hiệu trên hồ sơ **nói một ý hai lần**: "không đạt thêm N tín chỉ thì nợ trên 24" nằm cả ở tín hiệu "Nợ nhiều tín chỉ" lẫn dòng dự báo | Cố vấn, Khoa | Mã, Màn hình |
| 9 | "**Mới nhất**" chỉ các mốc khác nhau: Tổng quan, Cảnh báo là HK02 2025-2026 (294 đúng hạn); Tiến độ là trước HK01 2026-2027 (300 đáp ứng, 322 chậm). Thẻ tốt nghiệp trên Tổng quan ghi "Chưa có đợt" (kèm nút mở kỳ khác) trong khi trang Tốt nghiệp mở thẳng đợt HK01 2026-2027 | Khoa, Quản trị | Màn hình |
| 10 | **Hai cách tính "năm thứ mấy"** không được giải thích: bảng xét gọi K46 là "Năm 5" (theo niên khóa), tab Làm đồ án lọc "năm thứ 4" theo tín chỉ tích lũy | Khoa | Mã |
| 11 | Thẻ "Dự kiến tốt nghiệp" cho con số lớn 73,1% trong khi số **đủ yêu cầu là 0**; tỷ lệ này gồm cả "đang hoàn thiện". Chú thích nhỏ có tách, nhưng số lớn dễ bị hiểu là tỷ lệ tốt nghiệp | Khoa, CTSV | Mã, Màn hình |
| 12 | Danh sách cảnh báo: bộ lọc mức có hai lựa chọn gần trùng ("Nguy cơ cao và cần xác minh", "Cần xác minh (Nguy cơ cao)") | Cố vấn, Khoa | Mã |
| 13 | Vẫn danh sách đó: lọc kỳ có kỳ chưa đánh giá được (HK02 2026-2027); cột "Cập nhật" giống nhau ở mọi dòng, "Theo dõi tiếp" toàn "—"; trong cùng mức xếp theo lớp, không theo độ nặng | Cố vấn, Khoa | Màn hình |

## 4. Thiếu

### Cố vấn học tập
- Tổng quan toàn biểu đồ, **không có danh sách việc**: hôm nay cần liên hệ ai, hồ sơ nào quá hạn. (Màn hình)
- **Hai hàng đợi song song** (Cảnh báo học tập và Tín hiệu sớm) dùng hai thang mức khác nhau; không có một chỗ cho biết sinh viên nào ưu tiên trước. (Màn hình)
- Trên điện thoại, bảng tín hiệu rộng 581 px trong khung 319 px: cột Tín hiệu và Số điện thoại nằm ngoài màn hình, cột Lớp thừa, mỗi dòng cao khoảng 233 px. (Màn hình)
- Hình thức hỗ trợ chỉ có nhắc nhở, tư vấn, liên hệ sinh viên, hướng dẫn kế hoạch, khác. **Không có liên hệ phụ huynh, họp lớp, nhận đơn** như Thông báo 1270 yêu cầu; không có ô kết quả riêng. (Mã)
- Nhật ký hỗ trợ **không ngăn cách các đợt**: sinh viên có hồ sơ mới "Chưa xử lý" nhưng nhật ký vẫn hiện "Đang xử lý → Hoàn tất" của đợt trước. (Dữ liệu, Màn hình)

### Ban chủ nhiệm Khoa
- Thấy "9 lớp chưa có cố vấn (566 sinh viên)" nhưng **không phân công được**, cũng không ghi được can thiệp. Với 9/10 lớp, chỉ Quản trị xử lý được. (Màn hình)
- Nút "**Xử lý**" hiện cho cả vai không được xử lý (nhãn chỉ phụ thuộc trạng thái); mở ra không có thao tác và không giải thích vì sao. (Mã, Màn hình)
- Tab Tín hiệu sớm **không xuất được Excel/PDF** và không có cột cố vấn để giao việc. (Mã)

### Chung
- Tiến độ đào tạo: bảng **không có cột trạng thái** (đủ hay chậm) cho từng dòng; trang này phải bấm "Tìm kiếm", khác các trang khác. (Mã)
- Danh sách sinh viên thiếu GPA, tín chỉ nợ, cố vấn; mức cảnh báo không ghi học kỳ; lọc trạng thái thiếu "nghỉ học"; tên mức khác Tổng quan (Đỏ/Vàng). (Màn hình)
- Tab "Chuẩn đầu ra" chỉ xét GPA, GDTC, GDQP và **không nói các điều kiện còn lại chưa được xét** (ngoại ngữ, tin học, kỷ luật). (Màn hình)
- Học phần bắt buộc còn thiếu **không xếp theo học kỳ** (thấy thứ tự 1, 1, 6, 1, 1, 5). (Mã, Màn hình)
- Không có vai **sinh viên**: sinh viên không tự xem được cảnh báo của mình. Nếu đề tài không đặt mục tiêu này thì bỏ qua. (Dữ liệu)

## 5. Thừa hoặc gây nhiễu

- **Hồ sơ sinh viên:** "Số lượt học phần đã tải: Chưa tải"; tab Chính sách học phí trống với hầu hết sinh viên (cả CSDL chỉ 12 sinh viên có dữ liệu) nên chỉ nên hiện khi có; điểm rèn luyện hiện cả kỳ chưa có điểm; quyết định tên "Quyết định khác"; giờ 07:00 không có ý nghĩa; hai kiểu viết học kỳ ("2026–2027 · HK1", "HK01 2026-2027"). (Mã, Dữ liệu, Màn hình)
- **Chữ kỹ thuật:** "Khớp dữ liệu kỳ xét" trên mọi thẻ, "Đã đánh giá các tiêu chí trong kết quả lưu", "Phạm vi: Đánh giá một phần", "Đợt tiến độ chuẩn". (Màn hình)
- **Đào tạo:** trạng thái tiếng Anh `open`, `draft`; mã lớp trùng tên lớp, không có sĩ số và cố vấn; "Thời gian tạo" của khóa là ngày nạp dữ liệu; bộ lọc ghi "mã - mã" vì tên chương trình trùng mã; 45 kế hoạch lưu trữ liệt kê chung; tiêu đề "Quản trị" trên trang chỉ xem. (Màn hình)
- **Phân quyền:** mọi tài khoản "Chưa có email"; còn tài khoản demo; mô tả vai CTSV ghi "Quản lý hồ sơ, quyết định, chế độ chính sách" trong khi chỉ xem. (Mã, Màn hình)
- **Công tác sinh viên** thấy thẻ tốt nghiệp trên Tổng quan nhưng không có trang để mở. (Màn hình)
- **Xét tốt nghiệp chạy cả cho khóa năm đầu:** 546/623 sinh viên "Không đủ", phần lớn hiển nhiên vì chưa học tới. (Dữ liệu)
- **Dữ liệu thử còn lại:** nhật ký có ghi chú gõ thử, và 3 hoạt động có thời gian thực hiện sau lúc ghi. Mã hiện đã chặn thời gian tương lai; chỉ cần dọn dữ liệu cũ. (Dữ liệu)

## 6. Đã kiểm, không phải lỗi mã

- Dòng "Đang chờ điểm 18 tín chỉ" lặp hai lần: đợt xét được lưu trước khi câu chữ có thêm loại tín chỉ. Hết sau lần tính lại kế tiếp.
- Một sinh viên đăng ký 44 tín chỉ ở HK02 2025-2026: dữ liệu nguồn ghi vậy. Kỳ đang học đã có tín hiệu "Đăng ký trên mức tối đa".

## 7. Thứ tự đề xuất

| Bước | Việc | Cần quyết định trước |
|------|------|----------------------|
| 1 | Sửa chữ và logic sai: mục 1, 2, 3, 5, 6, 7, 8, 12 | Không (mục 2: xác nhận trạng thái `1` là đã công nhận) |
| 2 | Gọn lịch sử cảnh báo và tách đợt hỗ trợ (mục 4) | Không |
| 3 | Thống nhất mốc "Mới nhất", cách gọi năm học, thẻ tốt nghiệp (mục 9–11) | Không |
| 4 | Việc theo vai: danh sách việc cho Cố vấn, bảng tín hiệu trên điện thoại, xuất tệp, nút "Xử lý" | Khoa có được phân công cố vấn không; có thêm hình thức hỗ trợ không |
| 5 | Dọn thông tin thừa (mục 5) | Có xét tốt nghiệp cho khóa năm đầu không |

Đính chính (28/11): ngưỡng buộc thôi học đã được chốt trong kế hoạch 27/11 (3 lần, riêng đợt Thông báo 1270 là 2). Liên hệ phụ huynh, đơn cam kết, đơn cứu xét và ghi điều kiện tốt nghiệp chưa xét cũng đã bị loại hôm đó vì nguồn không có dữ liệu, nên hai ý tương ứng ở mục 4 không đưa vào kế hoạch sửa.

Cập nhật (28/11, sau đó): bạn chốt mốc buộc thôi học theo Thông báo 1270 (từ 2 học kỳ liên tiếp), thay quyết định 3 lần nêu trên; trang tốt nghiệp sẽ làm lại cho khóa cuối. Xem [kế hoạch sửa](../superpowers/plans/2026-11-28-sua-theo-danh-gia-vai.md).

## 8. Giới hạn

- Dữ liệu là bộ giả lập, trên bản sao; ứng dụng đang chạy có thể khác ở các con số.
- Tài khoản thử được tạo trên bản sao; lớp của Cố vấn thử được gán lại trên bản sao.
- Các mục chỉ ghi "Màn hình" chưa được truy nguyên nhân trong mã.
- Không đo hiệu năng, không kiểm trình đọc màn hình.
