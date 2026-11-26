# Kế hoạch kiểm thử chức năng hệ thống SEWS

**Ngày lập:** 02/11/2026. **Trạng thái:** Kế hoạch, chưa chạy kiểm thử và chưa kết luận chức năng đạt.

Phạm vi: hồ sơ sinh viên, dữ liệu API nguồn, chương trình đào tạo (CTĐT), tiến độ, cảnh báo, dự kiến tốt nghiệp, quyết định học vụ, hỗ trợ sinh viên, phân quyền và báo cáo. Kế hoạch giữ 9 nhóm ưu tiên và 12 tình huống nghiệp vụ được yêu cầu, bổ sung kiểm tra biên và luồng chức năng.

## 1. Mục tiêu nghiệm thu

| Chức năng | Câu hỏi phải trả lời được bằng bằng chứng |
|---|---|
| Cảnh báo học tập | Vì sao sinh viên có nguy cơ? Giá trị nào vượt ngưỡng, xét ở kỳ nào, căn cứ chính sách và phiên bản nào? Đó là nguy cơ nội bộ hay quyết định cảnh báo chính thức? |
| Tiến độ đào tạo | Sinh viên còn yêu cầu học phần nào tại mốc xét? Học lại, cải thiện, chuyển ngành và công nhận tín chỉ đã được xử lý đúng, không cộng trùng chưa? |
| Dự kiến tốt nghiệp | Điều kiện nào đạt, chưa đạt, đang chờ kết quả hoặc chưa có căn cứ xác minh? Có tránh kết luận đủ điều kiện chỉ vì đủ tổng tín chỉ không? |

**Nguyên tắc đánh giá:** Không mặc định dữ liệu API bị thiếu. Điểm trống, `VT`, chuyển/miễn, kỳ trước tiếp nhận và kỳ nghỉ được duyệt là các tình huống cần đọc theo nghiệp vụ. Chỉ ghi nhận lỗi đồng bộ khi có đối chiếu bản ghi nguồn–bản ghi lưu chứng minh sai lệch. Lỗi kết nối, cấu trúc phản hồi không hợp lệ và tình huống nghiệp vụ phải được phân biệt.

## 2. Thứ tự ưu tiên

| Ưu tiên | Công việc | Kết quả cần đạt | Nhóm ca |
|---|---|---|---|
| P0 | Kiểm tra khóa API công khai | Không còn thông tin xác thực còn hiệu lực bị công khai ngoài phạm vi được phép; khóa nguồn không xuất hiện trong dữ liệu giao diện/log/báo cáo. | AT01 |
| P0 | Xác minh quy định cảnh báo theo kỳ | Có bộ quy tắc được xác nhận, phiên bản, phạm vi và mốc hiệu lực; kết quả truy về đúng bộ quy tắc. | QT01, BI01–BI05, NV07–NV08 |
| P1 | Kiểm tra đầy đủ đăng ký, tín chỉ nợ và học lại | Không bỏ/ghi đè lượt học hợp lệ, không cộng trùng, không còn nợ sau khi nghĩa vụ đã được giải quyết đúng mốc. | NV02, NV06, NV11, CN04–CN05 |
| P1 | Xác nhận cấu hình CTĐT | Đúng tín chỉ, nhóm tự chọn, môn tương đương và chương trình áp dụng. | NV03, CN06–CN07, BI06 |
| P1 | Kiểm tra ngưỡng GPA theo trình độ năm học | Không nhầm năm học đào tạo với khóa tuyển sinh; kiểm tra đúng các mốc chuyển trình độ. | NV01, NV07, BI01–BI03 |
| P1 | Kiểm tra điều kiện tốt nghiệp | Phân biệt đạt, chưa đạt, chờ kết quả và chưa xác minh; từng kết luận có căn cứ. | NV09, CN08–CN09, BI06 |
| P1 | Kiểm thử quyết định học vụ | Xử lý đúng trước/tại/sau mốc hiệu lực và quyết định thu hồi. | NV04–NV05, NV10, CN10–CN11, BI07 |
| P2 | Kiểm thử quy trình hỗ trợ và phân quyền | Đúng người phụ trách, chuyển trạng thái hợp lệ, đúng quyền và phạm vi dữ liệu. | NV12, CN01–CN02, CN12–CN14 |
| P2 | Kiểm tra báo cáo và lịch sử đánh giá | Số liệu đối chiếu được; lưu đúng kỳ, cấu hình, nguồn và phiên bản để truy vết. | CN15–CN20 |

P0 phải được giải quyết trước khi dùng kết quả để nghiệm thu. Thứ tự P2 của nhóm phân quyền là lịch thực hiện; nếu phát hiện đọc/ghi dữ liệu ngoài quyền thì lỗi đó phải nâng mức chặn phát hành, không chờ xử lý sau.

## 3. Chuẩn bị trước khi chạy

### 3.1. Môi trường và tài khoản

- Dùng môi trường kiểm thử và CSDL riêng; ghi phiên bản mã nguồn, phiên bản schema, địa chỉ frontend/backend và múi giờ `Asia/Bangkok`.
- Chuẩn bị tài khoản: quản trị; cán bộ khoa; cố vấn chỉ phụ trách lớp A; cố vấn chỉ phụ trách lớp B; tài khoản chỉ xem; tài khoản không được phân công; tài khoản ngừng hoạt động.
- Chuẩn bị ít nhất hai lớp, hai khóa, hai CTĐT, các kỳ chính liên tiếp và một kỳ hè có quan hệ với kỳ chính được xác nhận.
- Ghi rõ tài khoản có nhiều vai trò: quyền hợp lệ là tổng quyền/phạm vi thực tế. Ca “ngoài phạm vi” phải dùng tài khoản không có vai trò khác vô tình mở rộng phạm vi.
- Dùng mã giả `TEST-*`; nếu đối chiếu hồ sơ thực thì hạn chế quyền và ẩn thông tin cá nhân trong bằng chứng chia sẻ.
- Các thao tác tạo đợt đánh giá, phân công, sửa cấu hình, nhập dữ liệu và hỗ trợ chỉ thực hiện trên dữ liệu kiểm thử. Giữ bản gốc để khôi phục sau mỗi nhóm ca.

### 3.2. Căn cứ xác định kết quả đúng

1. Lập bảng quy tắc do người phụ trách học vụ xác nhận: nguồn văn bản, điều khoản, khóa/chương trình áp dụng, kỳ bắt đầu hiệu lực, ngưỡng, toán tử so sánh, cách xét kỳ hè, cứu xét và điều kiện tốt nghiệp.
2. Chụp cấu hình đang áp dụng: `policyId`, phiên bản chính sách, phiên bản bộ tính, CTĐT/kế hoạch, nhóm tự chọn và ánh xạ môn đã được duyệt. So sánh với bảng quy tắc ở bước 1.
3. Với mỗi hồ sơ, chuẩn bị kết quả mong đợi độc lập trước khi chạy: danh sách môn đạt/chưa hoàn thành, tín chỉ được công nhận, nợ tại mốc, trình độ năm học, tiêu chí cảnh báo và từng điều kiện tốt nghiệp.
4. Đối chiếu ba lớp bằng chứng: phản hồi API nguồn → dữ liệu lưu/phản hồi API SEWS → màn hình/báo cáo. Không dùng chính kết quả hệ thống để tự xác nhận nó đúng.
5. Ghi riêng **mốc đánh giá**, **ngày ký**, **kỳ có hiệu lực**, **thời điểm chạy**. Kiểm tra theo từng mốc; không tự coi bốn mốc này là một.

Nếu quy tắc chưa được xác nhận, vẫn có thể chạy để ghi nhận hành vi nhưng chưa đánh dấu PASS nghiệp vụ cho ca phụ thuộc quy tắc đó.

### 3.3. Bộ dữ liệu tối thiểu cho 12 tình huống

| Mã dữ liệu | Thiết lập cần có |
|---|---|
| D01 | Sinh viên có đăng ký/kết quả nguồn nhưng GPA kỳ trống; có các tiêu chí khác đủ căn cứ để kiểm tra độc lập. |
| D02 | Môn A bắt buộc 3 TC: kỳ 1 không đạt, kỳ 2 học lại đạt; thêm biến thể đang chờ kết quả học lại. |
| D03 | Sinh viên chuyển từ CTĐT X sang Y; một môn được công nhận hợp lệ, một môn khác mã cùng tên chưa được công nhận. |
| D04 | Quyết định nghỉ hợp lệ từ kỳ T; không đăng ký ở T; có biến thể quyết định trở lại ở T+1 và chưa có quyết định trở lại. |
| D05 | Sinh viên được tiếp nhận chuyển trường tại kỳ T, thuộc khóa hành chính cũ; có kết quả chuyển/miễn và quyết định làm căn cứ. |
| D06 | Ba lượt `VT`: chưa có kết quả nguồn xác định; nguồn xác định đạt; nguồn xác định không đạt. Giữ nguyên payload từng lượt. |
| D07 | Sinh viên thuộc khóa cũ nhưng có 60 TC tích lũy tại kỳ xét; GPA nằm giữa ngưỡng trình độ năm 2 và năm 4 của bộ quy tắc được xác nhận. |
| D08 | Hai kỳ chính liên tiếp có quyết định cảnh báo; có biến thể có kỳ hè xen giữa, có cứu xét và quyết định ghi nhận muộn nhưng nêu kỳ áp dụng rõ. |
| D09 | Đủ tổng 150 TC theo bộ chuẩn áp dụng; các điều kiện khác đạt; ngoại ngữ chưa được xác minh. Thêm biến thể ngoại ngữ đạt và không đạt. |
| D10 | Quyết định thôi học đã áp dụng và sau đó bị thu hồi; có mốc trước/sau thu hồi và không có quyết định rời học khác còn hiệu lực. |
| D11 | Môn A không đạt ở kỳ chính, học lại đạt trong kỳ hè; kết quả nằm trước/sau các mốc đánh giá khác nhau. |
| D12 | Cố vấn A chỉ có phạm vi lớp A; sinh viên lớp B có hồ sơ, điểm, đợt đánh giá và hồ sơ hỗ trợ để thử truy cập trực tiếp. |

Các mã D01–D12 là bộ dữ liệu cần chuẩn bị, không phải các hồ sơ đã được tạo hoặc kiểm chứng trong CSDL hiện tại.

## 4. Kiểm tra P0 trước khi nghiệm thu

### AT01 — Thông tin xác thực API

**Thực hiện:** Kiểm kê vị trí dùng khóa: tài liệu APIdog công khai, tệp được Git theo dõi, ví dụ request, mã JavaScript gửi xuống trình duyệt, log và tệp xuất. Chỉ ghi vị trí/dấu vân tay che giá trị, không chép khóa thật vào biên bản. Xác nhận với đơn vị sở hữu khóa về quyền công khai và hiệu lực. Nếu đã thu hồi/đổi khóa, dùng một yêu cầu đọc được cho phép để xác nhận khóa cũ không còn truy cập và kết nối bằng khóa thay thế vẫn hoạt động từ máy chủ.

**Đạt khi:** Không còn khóa còn hiệu lực công khai ngoài phạm vi được phép; giá trị khóa không xuống giao diện/báo cáo; có bằng chứng trạng thái xử lý. Không đánh dấu đạt chỉ vì đã xóa chuỗi khỏi một tệp. Việc thu hồi/đổi khóa là công việc xử lý của đơn vị quản lý, không được coi là đã thực hiện bởi kế hoạch này.

### QT01 — Chính sách cảnh báo đúng kỳ

**Thực hiện:** Dùng hai kỳ ở hai phía mốc đổi chính sách, tạo đánh giá với hồ sơ kiểm thử giống nhau; kiểm tra nguồn quy định, phạm vi khóa/CTĐT, hiệu lực, phiên bản, ngưỡng và lý do. Đổi cấu hình cho kỳ sau rồi mở lại kết quả kỳ trước.

**Đạt khi:** Mỗi kết quả dùng đúng chính sách áp dụng cho kỳ; bản lịch sử giữ cấu hình và bằng chứng đã dùng. Chưa xác nhận phạm vi áp dụng thì hiển thị đúng trạng thái chưa áp dụng/chưa xác nhận, không lặng lẽ dùng quy tắc khác. Mức nguy cơ nội bộ không tự trở thành quyết định cảnh báo hay thôi học chính thức.

## 5. Mười hai ca kiểm thử nghiệp vụ bắt buộc

Mỗi ca chạy ở tầng tính toán/API và kiểm tra hiển thị trên giao diện; với ca ảnh hưởng nhiều chức năng phải đối chiếu tiến độ, cảnh báo và dự kiến tốt nghiệp tại **cùng mốc**.

| Ca / ưu tiên | Thao tác kiểm thử | Kết quả mong đợi |
|---|---|---|
| **NV01 — GPA học kỳ trống / P1** | Dùng D01; mở bảng điểm và chi tiết cảnh báo kỳ; chạy đánh giá; xuất chi tiết tiêu chí. | GPA giữ null/trạng thái chưa có giá trị; tiêu chí cần GPA chưa được đánh giá, không tự thay bằng 0. Tiêu chí khác vẫn đánh giá khi đủ căn cứ; không khẳng định toàn bộ hồ sơ bình thường chỉ vì không xét được GPA. |
| **NV02 — Trượt A rồi học lại đạt / P1** | Dùng D02; xét mốc trước và sau kỳ học lại đạt; kiểm tra lịch sử lượt học, tiến độ, nợ và tốt nghiệp; nhập lại cùng dữ liệu. | Trước khi đạt: nghĩa vụ A còn 3 TC. Sau khi đạt đúng mốc: A hoàn thành, phần nợ A được giải quyết; TC đạt của A chỉ cộng 3, không phải 6. Giữ hai lượt học và kết quả lịch sử trước đó. Khi học lại còn chờ, chưa xóa nợ cũ. |
| **NV03 — Chuyển ngành có công nhận / P1** | Dùng D03; đối chiếu CTĐT X/Y, văn bản và ánh xạ; xét trước/sau mốc công nhận; mở chi tiết môn còn phải hoàn thành. | Đánh giá theo CTĐT áp dụng tại mốc; công nhận đúng môn và TC đã được duyệt, một lần. Không tự công nhận môn chỉ cùng tên; kết quả công nhận về sau không làm thay đổi đánh giá trước mốc. |
| **NV04 — Bảo lưu hợp lệ / P1** | Dùng D04; xét trước/tại/trong kỳ nghỉ; thử kỳ sau khi chưa có quyết định trở lại; thêm quyết định trở lại và kiểm tra lại. | Trong thời gian nghỉ có hiệu lực, không gán bỏ đăng ký/chậm học như người đang học bình thường. Hồ sơ lịch sử vẫn xem được. Chỉ tiếp tục theo dõi khi căn cứ trở lại có hiệu lực; không tự trở lại do hết hạn dự kiến. |
| **NV05 — Tiếp nhận chuyển trường / P1** | Dùng D05; xét kỳ trước tiếp nhận, kỳ tiếp nhận và kỳ sau; kiểm tra công nhận và đăng ký. | Không tính các kỳ trước khi vào Trường thành chuỗi bỏ đăng ký. Không nhầm tiếp nhận chuyển trường với chuyển đi. Từ mốc tiếp nhận, tiếp tục đánh giá theo kết quả, nghĩa vụ và tình trạng thực tế. |
| **NV06 — VT chưa có kết quả cuối / P1** | Dùng D06; mở ba biến thể, chạy đánh giá và xem số liệu nợ/tỷ lệ không đạt, GPA, tín hiệu vắng thi. | Giữ ký hiệu VT. Biến thể chưa có kết quả nguồn xác định không bị tự gán F/0 hoặc tự suy hoãn thi; hai biến thể đã có kết quả dùng đúng `IsPass` nguồn. Không coi cờ false mặc định của DB là bằng chứng thay cho payload nguồn. GPA vẫn theo nguồn. |
| **NV07 — 60 TC thuộc khóa cũ / P1** | Dùng D07; xem trình độ năm học tại kỳ xét và ngưỡng GPA được chọn; đổi lớp/nhãn khóa hành chính trong bộ kiểm thử nhưng giữ TC và phạm vi chính sách hợp lệ. | Khi áp dụng phân loại hiện có và đã xác nhận, 60 TC thuộc trình độ năm 2, không mặc định năm 4 vì khóa cũ. Cảnh báo dùng ngưỡng năm 2; hồ sơ thể hiện được TC và căn cứ phân loại. |
| **NV08 — Hai kỳ liên tiếp bị cảnh báo / P1** | Dùng D08; xem lịch sử quyết định, đánh giá hai kỳ và biến thể có hè/cứu xét; đổi chính sách cho kỳ sau. | Đếm đúng kỳ chính và quyết định có hiệu lực, không đếm trùng bản ghi hoặc xem kỳ hè là kỳ chính thứ ba. Áp dụng đúng quy tắc chuỗi cảnh báo/cứu xét đã xác nhận; không tự tạo quyết định thôi học. |
| **NV09 — 150 TC nhưng chưa xác minh ngoại ngữ / P1** | Dùng D09; xem từng điều kiện; lần lượt cung cấp bằng chứng đạt, không đạt và chưa xác minh ngoại ngữ; chạy đợt mới. | Đủ TC không đồng nghĩa đủ mọi điều kiện. Ngoại ngữ chưa xác minh phải hiển thị đúng như vậy, không biến thành “đã đạt” hoặc “đã không đạt”. Khi có căn cứ mới, đợt mới phản ánh đúng; lịch sử đợt cũ giữ nguyên. |
| **NV10 — Thôi học đã bị thu hồi / P1** | Dùng D10; đồng bộ tình trạng theo quy trình kiểm thử; xem phạm vi theo dõi trước/sau thu hồi; mở lịch sử quyết định. | Quyết định thôi học bị thu hồi không còn được áp dụng cho trạng thái hiện tại. Trạng thái trước mốc và lịch sử vẫn truy vết được; không xóa điểm/quyết định, không tiếp tục loại sinh viên chỉ vì quyết định cũ. |
| **NV11 — Học lại đạt trong hè / P1** | Dùng D11; xem lịch sử riêng kỳ hè; đánh giá trước/sau kết quả hè; kiểm tra kỳ chính liên quan và chuỗi cảnh báo. | Giữ đúng kỳ học thực tế và chỉ giải quyết nợ từ mốc đủ căn cứ. Không cộng lặp TC, không dùng kết quả hè về sau để sửa kết luận trước đó. Chỉ ảnh hưởng kỳ chính theo cấu hình/quy tắc đã xác nhận; không tự gộp hoặc tự tính lại GPA nguồn. |
| **NV12 — Cố vấn xem ngoài phạm vi / P2** | Dùng D12; thử tìm kiếm, đổi ID trong URL và gọi trực tiếp API hồ sơ, điểm, tiến độ, cảnh báo, tốt nghiệp, hỗ trợ, báo cáo/xuất của lớp B; thử cả thao tác ghi. | Backend từ chối theo hợp đồng endpoint (`403` hoặc `404`), không trả dữ liệu cá nhân và không ghi thay đổi. Danh sách/tổng hợp không lộ bản ghi ngoài phạm vi. Truy cập lớp A vẫn đúng; ẩn nút giao diện không đủ để PASS. |

## 6. Các ca biên và kiểm tra bổ sung

### 6.1. Kiểm tra biên nghiệp vụ

Các giá trị dưới đây là điểm đối chiếu với **mã nguồn hiện hành**, cần đối chiếu bộ quy tắc được xác nhận trước khi dùng làm kết quả nghiệm thu chính thức.

| Ca | Dữ liệu kiểm tra | Điều cần xác nhận |
|---|---|---|
| BI01 | TC tích lũy: 34, 35, 36; 69, 70, 71; 104, 105, 106. | Các ranh giới phân loại hiện có là 35/70/105 TC; đúng trình độ năm và không phụ thuộc số năm từ tuyển sinh. Kiểm tra thêm ngay dưới/tại/trên mốc nếu nguồn cho TC lẻ. |
| BI02 | GPA = `t−0,01`, `t`, `t+0,01` với từng ngưỡng `t` của từng trình độ. | Đúng toán tử; nếu quy tắc là “dưới” thì tại ngưỡng không vi phạm. Không làm tròn trước khi so sánh sai quy định. |
| BI03 | GPA kỳ ở hai phía ngưỡng của kỳ chính đầu và kỳ chính tiếp theo; thêm hồ sơ chuyển trường. | Nhận diện đúng kỳ chính đầu của cá nhân, không chỉ suy theo khóa; dùng đúng ngưỡng. |
| BI04 | Nợ 23, 24, 25 TC nếu chính sách đã duyệt dùng điều kiện `>24`. | Chỉ 25 vi phạm điều kiện này; nợ giải thích được theo môn/nhóm, không cộng mọi lần trượt lịch sử. |
| BI05 | Không đạt 9/20, 10/20, 11/20 TC nếu quy tắc đã duyệt dùng `>50%`; thêm 0 TC đăng ký. | 50% không vi phạm điều kiện `>50%`; mẫu số 0 không gây chia lỗi/Infinity và không bị biến thành tỷ lệ 0% đã đánh giá. |
| BI06 | Tổng TC 149/150/151; đủ tổng nhưng còn môn bắt buộc; đủ tổng tự chọn nhưng một nhóm chưa đạt hạn mức. | Không đánh đồng tổng TC với hoàn thành chương trình; không bù tín chỉ giữa nhóm nếu quy tắc không cho phép. |
| BI07 | Trước/tại/sau mốc hiệu lực quyết định; đã ký nhưng kỳ áp dụng ở tương lai; nội dung nêu kỳ khác kỳ ghi nhận. | Áp dụng đúng mốc và thứ tự quyết định; quyết định chưa hiệu lực không đổi tình trạng hiện tại. |

### 6.2. Bao phủ các chức năng còn lại

| Ca | Ưu tiên | Thao tác và kết quả cần đạt |
|---|---|---|
| CN01 — Phiên đăng nhập | P2 | Đăng nhập đúng/sai; access token hết hạn; refresh; đăng xuất; khóa tài khoản. Yêu cầu không xác thực bị từ chối; thao tác sau thu hồi quyền/khóa bị kiểm tra lại trên máy chủ; không ghi token vào bằng chứng. |
| CN02 — Quyền và phân công | P2 | Tài khoản chỉ xem, chưa phân công, phân công bị thu hồi, phân công theo kỳ và nhiều vai trò. Có quyền chức năng vẫn phải đúng phạm vi; quyền xuất không mở rộng quyền xem. Kiểm tra cả người dùng lẫn người phụ trách hồ sơ hỗ trợ. |
| CN03 — Hồ sơ và danh sách | P1 | Tìm theo mã/tên có dấu, lọc lớp/khóa/CTĐT/tình trạng, phân trang trên ít nhất 125 bản ghi; mở người ở trang cuối. Đúng tổng số, không mất bộ lọc, không bỏ bản ghi; các thao tác thêm/sửa hợp lệ, trùng mã và quyền không đủ được kiểm tra trên dữ liệu thử. |
| CN04 — Tiếp nhận API | P1 | So sánh các bộ hồ sơ, điểm, đăng ký, rèn luyện, quyết định, miễn giảm và CTĐT từ API với SEWS theo đúng phạm vi. Chuỗi số/cờ/ngày được đọc đúng, GPA giữ giá trị nguồn; các trường chưa dùng riêng còn truy vết được từ payload. Lỗi timeout/HTTP không được đổi thành một lần đồng bộ thành công với danh sách rỗng. |
| CN05 — Định danh và nhập lặp | P1 | Nhập hai lần cùng bộ dữ liệu; giữ hai môn khác mã dù cùng trống định danh lớp học phần; giữ các lượt học khác nhau; bản trùng hoàn toàn không làm tăng TC. Xung đột cùng định danh phải có xử lý rõ và không âm thầm ghi đè môn khác. |
| CN06 — Chương trình và kế hoạch | P1 | Tạo/sửa/phiên bản hóa kế hoạch theo thao tác được hỗ trợ; dùng khóa A/B có kế hoạch khác nhau; khóa kế hoạch rồi thử sửa. Đợt đánh giá chọn đúng kế hoạch và không đổi ngầm kết quả đã lưu. |
| CN07 — Mã tương đương | P1 | Thử đúng mã, alias đã xác nhận, cùng tên khác mã và cùng tên khác TC. Chỉ công nhận theo bằng chứng/ánh xạ đúng CTĐT; không công nhận chéo chương trình do trùng tên. |
| CN08 — GDTC/GDQP/SHCD | P1 | Kiểm tra từng phần đạt/chờ/chưa hoàn thành, kể cả `M` được công nhận theo quy tắc. Đủ phần mới đạt điều kiện; GDTC/GDQP/SHCD không làm tăng TC học thuật của bộ chuẩn đang áp dụng. |
| CN09 — Phạm vi tốt nghiệp | P1 | Kiểm tra toàn bộ điều kiện đang bật và cách hiển thị dự kiến. Tiêu chí rèn luyện toàn khóa hiện bị loại khỏi chức năng này không được tự xuất hiện như điều kiện chặn; không biến dự kiến thành quyết định tốt nghiệp chính thức. |
| CN10 — Quyết định rời học | P1 | Thôi học, buộc thôi học, chuyển đi, tiếp nhận chuyển trường; số/ngày ký hợp lệ và biến thể chưa ký. Phân biệt vào/ra, chỉ áp dụng đúng căn cứ hiệu lực, giữ lịch sử. |
| CN11 — Rèn luyện và miễn giảm | P1 | Đối chiếu điểm tự đánh giá/cấp lớp/cấp khoa/điểm cuối; không dùng điểm tự chấm thay điểm cuối. Đối chiếu diện, kỳ, quyết định và phần trăm miễn giảm; không diễn giải miễn giảm là số tiền đã thanh toán. |
| CN12 — Vòng đời hỗ trợ | P2 | Tạo hồ sơ từ kết quả nguy cơ; phân công/chuyển người phụ trách; thêm hoạt động, bằng chứng, hẹn theo dõi; xử lý, giải quyết và mở lại theo các chuyển trạng thái được hỗ trợ. Ghi đúng người/thời điểm; chuyển không hợp lệ bị từ chối. |
| CN13 — Quá hạn và xử lý đồng thời | P2 | Hẹn trước/tại/sau giờ hiện tại; hồ sơ đã giải quyết; hai người cùng cập nhật. Đúng múi giờ và định nghĩa quá hạn; không mất lịch sử, không âm thầm ghi đè thay đổi khi có kiểm soát xung đột. |
| CN14 — Chạy lại và hồ sơ hỗ trợ | P2 | Chạy lại cùng phạm vi và xem lại đợt cũ khi đã có hồ sơ hỗ trợ đang xử lý/đã giải quyết. Không tạo trùng hồ sơ cho cùng sự kiện, không ghi đè hoạt động của cố vấn. |
| CN15 — Đối chiếu báo cáo | P2 | Chọn cùng kỳ, mốc, bộ lọc và tài khoản; so dashboard–danh sách–chi tiết–Excel–PDF. Tổng số và trạng thái khớp; chỉ số khác định nghĩa/phạm vi phải có nhãn giải thích, không ép mọi tổng phải bằng nhau. |
| CN16 — Lịch sử và phiên bản | P2 | Lưu đợt R1; đổi cấu hình/kết quả mới; chạy R2; mở/xuất R1. R1 giữ kỳ, phạm vi, cấu hình, nguồn và giải thích đã dùng; R2 có định danh riêng, không xóa R1. |
| CN17 — Tệp xuất | P2 | Xuất danh sách dài và tên tiếng Việt; thử tài khoản thiếu quyền và ngoài phạm vi. Đúng số dòng, dấu tiếng Việt, tiêu đề/kỳ/bộ lọc; PDF không cắt mất nội dung quan trọng; không xuất dữ liệu ngoài quyền. |
| CN18 — Bộ lọc và tải giao diện | P2 | Đổi sinh viên/kỳ/bộ lọc nhanh, sang trang rồi quay lại, làm mới trình duyệt. Không hiển thị lẫn phản hồi cũ cho lựa chọn mới; tải/lỗi/rỗng có thông báo đúng. |
| CN19 — Lỗi API kỹ thuật | P2 | Trên môi trường thử, tạo tình huống mạng ngắt/timeout, 401/403 và phản hồi lỗi. Thông báo đúng, không hiện lỗi như “không có sinh viên”, không tạo kết quả đánh giá thành công từ lần lấy dữ liệu thất bại. Đây là giả lập lỗi kỹ thuật, không phải kết luận nguồn thực thiếu dữ liệu. |
| CN20 — Thời gian phản hồi | P2 | Đo danh sách, chi tiết, chạy đánh giá và xuất báo cáo với bộ dữ liệu đại diện; lưu số lần đo, dung lượng dữ liệu, p50/p95. Thống nhất ngưỡng chấp nhận trước khi chạy; chưa có ngưỡng thì chỉ báo số đo, chưa kết luận PASS hiệu năng. |

## 7. Cách thực hiện và tận dụng kiểm thử hiện có

| Tầng kiểm thử | Cách dùng | Giới hạn bằng chứng |
|---|---|---|
| Test tự động nghiệp vụ | Tận dụng test trong `apps/backend/tests` và `apps/frontend/tests`; bổ sung tình huống còn thiếu theo kế hoạch. | Có file test không đồng nghĩa đã chạy đạt; test mock không chứng minh DB/API thật/giao diện đúng. |
| API tích hợp | Chạy trên backend kiểm thử có PostgreSQL và bộ dữ liệu xác định; kiểm tra status, payload, số liệu, phạm vi và thay đổi DB sau thao tác. | HTTP 200 chưa đủ kết luận đúng nghiệp vụ; thao tác bị từ chối phải kiểm tra cả việc không có ghi dữ liệu. |
| Giao diện đầu cuối | Đi từ đăng nhập, lọc, mở hồ sơ, chạy đánh giá, giải thích đến hỗ trợ/xuất file; quan sát request và dữ liệu nhận. | Không chỉ kiểm tra nút có hiện/ẩn; quyền phải thử bằng API trực tiếp. |
| Nghiệm thu học vụ | Người phụ trách đối chiếu các hồ sơ và quy tắc đã xác nhận với kết quả thực tế. | Không lấy hành vi hiện tại của mã nguồn thay cho xác nhận quy tắc. |

Các bộ test liên quan để lựa chọn khi triển khai:

| Phạm vi | Tệp test tiêu biểu |
|---|---|
| Điểm, học lại, chuyển ngành, tín chỉ nợ | `academic-course-rules.test.ts`, `academic-warning-special-cases.test.ts`, `academic-debt-blocks.test.ts`, `credit-milestone.test.ts`. |
| Chính sách, kỳ xét, trình độ năm học | `backend.test.ts`, `academic-warning-qd600-run-contract.test.ts`, `academic-warning-term-selection.test.ts`, `actual-study-semester.test.ts`, `student-progress-cohort.test.ts`. |
| Nghỉ/trở lại/rời học | `academic-standing.test.ts`, `student-study-suspension.test.ts`, `student-class-departure.test.ts`, `student-monitoring-scope.test.ts`. |
| Tốt nghiệp | `graduation-spec.test.ts`, `graduation-without-conduct.test.ts`. |
| Hỗ trợ, báo cáo, lịch sử | `intervention-api.test.ts`, `intervention-cases.test.ts`, `warning-report-coverage.test.ts`, `warning-result-chronology.test.ts`, `warning-history-display.test.ts`. |

Tên tệp trên thuộc `apps/backend/tests`; các test phía frontend nằm trong `apps/frontend/tests`.

Các lệnh hiện có tại thư mục gốc, dành cho giai đoạn thực hiện:

```powershell
# Kiểm thử tự động của các workspace
npm test

# Chạy riêng một nhóm nghiệp vụ backend
npm run test --workspace=@sms/backend -- tests/academic-warning-special-cases.test.ts tests/academic-standing.test.ts tests/graduation-spec.test.ts

# Kiểm tra kiểu và khả năng build khi có sửa mã
npm run typecheck
npm run build

# Kiểm tra HTTP cơ bản khi môi trường thử đã chạy
npm run test:smoke
```

Smoke test mặc định chưa bao phủ toàn bộ luồng đăng nhập/nghiệp vụ. Các nhánh cần xác thực dùng `SMOKE_ACCESS_TOKEN`; rèn luyện dùng thêm `SMOKE_STUDENT_ID`; xuất báo cáo bật bằng `SMOKE_EXPORTS=1` và tạo nhật ký xuất. Cấp biến qua môi trường bảo mật; không ghi giá trị token vào tài liệu. Ca bị skip phải ghi là chưa chạy.

Khi tạo bộ request Postman/Apidog để chạy lặp, lưu riêng môi trường thử và thông tin xác thực; assertion phải kiểm tra kết quả nghiệp vụ và quyền. Nếu chạy bằng API giả lập, chỉ kết luận phạm vi mô phỏng; không dùng kết quả đó thay kiểm chứng backend thật. Kế hoạch này chưa tạo collection hoặc thiết lập công cụ mới.

## 8. Lịch thực hiện đề xuất

Ước lượng cho một người kiểm thử phối hợp một người phát triển và đầu mối học vụ; điều chỉnh theo thời gian chuẩn bị dữ liệu và số lỗi phát hiện. Không phải lịch cam kết đã phân công.

| Đợt | Thời lượng dự kiến | Việc thực hiện | Đầu ra |
|---|---|---|---|
| 1 | 1 ngày | Chuẩn bị môi trường, tài khoản, quy tắc và dữ liệu D01–D12; kiểm tra AT01, QT01. | Bộ dữ liệu và bảng quy tắc có người xác nhận; kết quả P0. |
| 2 | 2 ngày | Chạy NV01–NV11, BI01–BI07, CN03–CN11. | Bằng chứng tiến độ/cảnh báo/tốt nghiệp, quyết định và danh sách lỗi nghiệp vụ. |
| 3 | 1–2 ngày | Chạy NV12, CN01–CN02, CN12–CN20 qua API và giao diện. | Ma trận quyền, vòng đời hỗ trợ, báo cáo/lịch sử và số đo phản hồi. |
| 4 | 1–2 ngày | Kiểm thử lại lỗi đã sửa, hồi quy các chức năng dùng chung, nghiệm thu 12 tình huống. | Báo cáo tổng kết, lỗi còn mở và quyết định nghiệm thu. |

Tổng dự kiến **5–7 ngày làm việc**, chưa tính thời gian chờ xác nhận quy tắc hoặc xử lý lỗi lớn. Mỗi lỗi sau sửa phải kiểm thử lại ca gốc và các chức năng cùng dùng kết quả đó.

## 9. Ghi nhận kết quả và điều kiện hoàn thành

Mỗi ca chỉ đánh dấu một trong: **Chưa chạy / PASS / FAIL / BLOCKED / Không áp dụng**. BLOCKED phải có lý do và người xử lý; Không áp dụng phải có căn cứ. Không tính hai trạng thái này là PASS.

Mẫu ghi nhận cho từng lần chạy:

| Ca | Phiên bản/môi trường | Hồ sơ, kỳ và mốc xét | Tài khoản/vai trò | Mong đợi | Thực tế | Trạng thái | Bằng chứng / mã lỗi | Người chạy / thời điểm |
|---|---|---|---|---|---|---|---|---|
| NVxx | … | … | … | … | … | Chưa chạy | Request/response đã ẩn bí mật, ảnh, kết quả tính độc lập, định danh đợt | … |

Khi báo lỗi, phân biệt: **sai xử lý nghiệp vụ**, **sai tiếp nhận/định danh bản ghi**, **sai cấu hình**, **sai quyền**, **sai hiển thị/báo cáo**, hoặc **lỗi kỹ thuật kết nối**. Không mặc định quy tất cả thành thiếu dữ liệu nguồn.

Điều kiện hoàn thành kiểm thử:

- P0 đã xử lý và có bằng chứng; không còn lỗi đọc/ghi ngoài quyền hoặc lỗi nghiêm trọng làm sai kết quả nghiệp vụ.
- Cả 12 tình huống bắt buộc PASS; các ca biên áp dụng PASS; ca bổ sung chưa hoàn tất được liệt kê và có đánh giá ảnh hưởng/người chịu trách nhiệm.
- Mỗi quy tắc cảnh báo, điều kiện tốt nghiệp và ánh xạ công nhận dùng để nghiệm thu đã có căn cứ xác nhận.
- Kết quả ở cùng phạm vi/kỳ/mốc đối chiếu được giữa nguồn, API, giao diện và báo cáo; lịch sử không bị thay bằng cấu hình mới.
- Test tự động, API tích hợp và kiểm tra giao diện có báo cáo riêng; tổng số chạy/đạt/lỗi/skip/block ghi đúng phạm vi. Chạy lại thành công không xóa bằng chứng lỗi ban đầu.

### Checklist nghiệm thu 12 tình huống

- [ ] NV01 — GPA kỳ trống: không tự gán 0 hoặc kết luận vi phạm tiêu chí GPA.
- [ ] NV02 — Trượt rồi học lại đạt: giải quyết đúng nghĩa vụ, không cộng trùng TC.
- [ ] NV03 — Chuyển ngành: đúng CTĐT và công nhận đã được duyệt.
- [ ] NV04 — Bảo lưu: không bị xem là bỏ đăng ký trong kỳ nghỉ hợp lệ.
- [ ] NV05 — Chuyển trường đến: không gán bỏ đăng ký cho kỳ trước tiếp nhận.
- [ ] NV06 — VT: giữ ký hiệu, đọc đúng kết quả nguồn, không tự gán F/0.
- [ ] NV07 — 60 TC thuộc khóa cũ: áp dụng đúng trình độ năm học và ngưỡng.
- [ ] NV08 — Hai kỳ cảnh báo: đúng chuỗi kỳ, phiên bản và hiệu lực chính sách.
- [ ] NV09 — 150 TC, ngoại ngữ chưa xác minh: chưa kết luận đủ mọi điều kiện.
- [ ] NV10 — Thu hồi thôi học: không tiếp tục áp dụng quyết định đã thu hồi.
- [ ] NV11 — Học lại trong hè: đúng mốc và quan hệ với kỳ chính.
- [ ] NV12 — Ngoài phạm vi cố vấn: backend từ chối và không lộ/ghi dữ liệu.

## 10. Tài liệu và mã nguồn đối chiếu

- [Tóm tắt chức năng và dữ liệu API](TOM_TAT_HE_THONG_VA_DU_LIEU_API.md).
- [Cấu trúc dữ liệu SEWS](../apps/backend/prisma/schema.prisma).
- [Phân loại trình độ năm và tính tín chỉ](../apps/backend/lib/services/academic-warning-capabilities.ts), [chính sách](../apps/backend/lib/services/academic-warning-policy.ts), [bộ tính cảnh báo](../apps/backend/lib/services/academic-warning-qd600-rules.ts).
- [Đọc kết quả môn học](../apps/backend/lib/academic-course-rules.ts), [công nhận chuyển/miễn](../apps/backend/lib/services/source-credit-recognition.ts), [hiệu lực quyết định](../apps/backend/lib/services/academic-standing-rules.ts).
- [Phạm vi dữ liệu](../apps/backend/lib/auth/data-scope.ts), [hỗ trợ sinh viên](../apps/backend/lib/services/intervention-cases.ts), [phạm vi tiêu chí tốt nghiệp](../apps/backend/lib/services/graduation-criteria.ts).
- [Lệnh dự án](../package.json), [trình chạy test backend](../apps/backend/scripts/run-tests.cjs), [smoke test](../scripts/smoke-test.cjs).
