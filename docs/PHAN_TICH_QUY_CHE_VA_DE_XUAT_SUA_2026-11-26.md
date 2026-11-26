# Đối chiếu quy chế và đề xuất sửa SEWS — 26/11/2026

**Trạng thái:** đề xuất, chờ duyệt. Chưa sửa mã. Bổ sung cho [báo cáo kiểm thử](reports/KET_QUA_KIEM_THU_2026-11-26.md) (mã lỗi E01–E28).

**Căn cứ đã đọc:** Quy chế 600/QĐ-ĐHĐL (Điều 3–22), Thông báo 1270 (xử lý học vụ HK2 2024–2025), đề cương đồ án, mục tiêu và phương pháp trong thuyết minh NCKH, một phần bản tổng hợp 5 bài báo, đặc tả cảnh báo và các phần chính của đặc tả tiến độ, tốt nghiệp, kỳ hè. Quy định rèn luyện, kế hoạch giảng dạy và CTĐT K44 không đọc lại trong đợt này.

Số liệu lấy từ bản sao `cntt-portal` (**dữ liệu giả lập**).

## 1. Mục tiêu hệ thống

- Cảnh báo **sớm** sinh viên có nguy cơ bị cảnh báo học tập.
- Dữ liệu học vụ chỉ đến từ Trường. Hệ thống **không thêm, sửa, xoá** dữ liệu đó.
- Một nút **Cập nhật dữ liệu**.
- Xem lại được các học kỳ của những năm trước.

## 2. Đánh giá ba chức năng

| Chức năng | Đang làm đúng | Chưa đạt |
|---|---|---|
| Cảnh báo học tập | Tiêu chí Điều 18 khoản 1 (GPA kỳ, GPA tích lũy, tỷ lệ không đạt, phân loại) khớp khi tính lại 623 kết quả. Nợ trên 24 TC mới kiểm tính nhất quán. | Chỉ nhìn lại kỳ đã kết thúc; không thấy nguy cơ buộc thôi học, không đăng ký ở kỳ hiện tại, đăng ký thiếu; hồ sơ hỗ trợ bị ẩn (E05). |
| Tiến độ đào tạo | Số đáp ứng/chậm ổn định, phép chênh lệch đúng, có xử lý khóa học thực tế. | Không chọn được kỳ cũ; khác số với Tổng quan (E10); không hiện trình độ năm theo tín chỉ; hai thẻ "đăng ký" và "hoàn thành" có trong mã nhưng không màn hình nào dùng. |
| Dự kiến tốt nghiệp | Tín chỉ, GPA, GDTC, GDQP nhất quán trên dữ liệu đã lưu (chưa tính lại từng môn). | Không chạy được đợt mới từ giao diện (E01); Tổng quan lấy nhầm số (E02); chỉ có đợt của kỳ hiện tại; chưa xét một số quy định ở mục 3. |

## 3. Đối chiếu quy định

### 3.1. Cảnh báo sớm

| Quy định | Hệ thống hiện nay | Số liệu |
|---|---|---|
| QĐ600 Đ18.2: cảnh báo quá 2 lần liên tiếp thì buộc thôi học. TB1270 (đợt HK2 2024–2025): 2 kỳ liên tiếp. | Chuỗi chỉ tính các kỳ liên tiếp **kết thúc ở kỳ đang xét** có quyết định. Kỳ vừa kết thúc chưa có quyết định nên chuỗi hiện 0 (mục 3.1a, lỗi E29). | **30** sinh viên đang theo dõi đã có quyết định cảnh báo ở cả HK2 2024–2025 và HK1 2025–2026; **18** người trong đó lại chạm ngưỡng ở HK2 2025–2026. Hệ thống hiện chuỗi **0** cho cả 30. |
| TB1270: không đăng ký học phần không lý do thì bị cảnh báo; 2 kỳ liên tiếp thì thuộc diện buộc thôi học. | Kỳ hiện tại chưa được đánh giá; không có danh sách người chưa đăng ký. | HK1 2026–2027: **78** sinh viên đang theo dõi không có đăng ký (1 đang nghỉ), trong đó **31** cũng không đăng ký HK2 trước. Cần xác nhận dữ liệu đăng ký kỳ này đã đủ. |
| QĐ600 Đ8.1e: học kỳ chính 15–25 TC (trừ kỳ cuối khóa); kỳ hè tối đa 12 TC, 16 nếu chỉ học lại/cải thiện. | Không thấy kiểm tra. | HK1 2026–2027: 18 sinh viên K47–K49 dưới 15 TC; 7 sinh viên trên 25 TC. |
| QĐ600 Đ5.2d và Đ18.2b: thời gian học tối đa gấp 2 lần chuẩn. Đ19.2: nghỉ vì lý do a–c không tính, lý do cá nhân có tính. | Không thấy tự tính; chỉ có nhập hạn học khi xác minh quyết định bằng tay. | K46–K49 chưa ai đến hạn; cần cho các khóa cũ về sau. |
| QĐ600 Đ19.5c: hết hạn nghỉ mà không trở lại thì xem xét buộc thôi học. | Loại khỏi theo dõi khi đang nghỉ; không thấy nhắc quá hạn. | 1 quyết định nghỉ chưa có trở lại. |

Hiện "cảnh báo sớm" thực chất là **đánh giá sau khi kỳ kết thúc**: mặc định đang xét HK2 2025–2026 trong khi đã vào HK1 2026–2027.

### 3.1a. Quyết định cảnh báo trong dữ liệu (đính chính)

Bản đầu của tài liệu này ghi dữ liệu không có quyết định cảnh báo. **Điều đó sai.** API `LayDanhSachQuyetDinh` có **171** dòng "Cảnh báo học vụ(...)" của **110** sinh viên (gồm cả dòng cứu xét), loại "Quyết định khác", nội dung nằm ở trường `FullText`. Rà soát [ngày 12/10](reports/two-official-warnings-continued-study-2026-10-12.md) đã đọc các quyết định này.

| Lỗi E29 (P1) | Chi tiết |
|---|---|
| Cờ cảnh báo khi nạp dữ liệu luôn sai | `import-apidog-data.cjs` chỉ tìm chữ "cảnh báo" trong `DecisionName` và `Reason`, bỏ qua `FullText`. Cả 912 quyết định có `is_academic_warning = false`. |
| Hệ quả (theo mã) | Chỗ đọc quyết định theo cờ này luôn rỗng (`academic-warnings.ts:554`, `student-dashboard.ts:247`, cột cảnh báo ở thẻ Quyết định). |
| Chuỗi cảnh báo | Bộ đánh giá tình trạng học đọc `FullText` nên đếm được **số lần** cảnh báo, nhưng **chuỗi liên tiếp** dừng ở kỳ chưa có quyết định. |

So kết quả hệ thống tính (chạm ngưỡng Điều 18) với quyết định đã ban hành, theo kỳ:

| Kỳ | Có quyết định | Hệ thống tính chạm ngưỡng | Trùng nhau |
|---|---:|---:|---:|
| HK2 2023–2024 | 23 | 23 | 22 |
| HK1 2024–2025 | 10 | 13 | 9 |
| HK2 2024–2025 | 56 | 56 | 55 |
| HK1 2025–2026 | 64 | 74 | 49 |
| HK2 2025–2026 | chưa có | 120 | — |

Hai bên gần nhau nhưng không trùng, nhất là HK1 2025–2026 (chưa tìm nguyên nhân). Vì vậy kỳ chưa có quyết định chỉ được ghi là **dự kiến**.

### 3.2. Học kỳ hè (HK3)

Quy định: là học kỳ phụ (Đ6.2); GPA học kỳ xét học bổng, rèn luyện không tính hè (Đ15.5); kết quả hè **gộp vào học kỳ chính liền trước để xếp trình độ năm học** (Đ15.8); cảnh báo xét cuối kỳ chính (Đ18.1).

| Vấn đề thấy được | Chi tiết |
|---|---|
| Chọn kỳ hè ở Tổng quan thì **báo lỗi** | Hiện "Summer terms are outside the Early Academic Warning workflow", các thẻ vẫn là số HK2. [Ảnh](reports/evidence-qa-20261126/r-dash-summer.jpg) |
| Bảng điểm không có học kỳ hè | Bảng điểm xếp theo **học kỳ của chương trình** (HK1–HK9), không theo học kỳ đã học. Tổng kết chỉ lấy kỳ chính. |
| Mất dấu lượt rớt trong hè | Thử một hồ sơ: hè 2025–2026 rớt 3 môn và vắng thi 1 môn; bảng điểm chỉ ghi "—" ở cột kỳ, không biết rớt lúc nào, học mấy lần. GPA hè 0,25 không có trong bảng điểm. |
| Tổng quan hồ sơ lẫn lộn | GPA hè được gọi là "Kỳ gần nhất có GPA". |
| Cảnh báo không cho biết đã cải thiện sau hè | 29 sinh viên nguy cơ cao ở HK2 có học hè, 15 người tăng GPA tích lũy; màn hình cảnh báo không nói. |
| Đặc tả kỳ hè dẫn sai điều khoản | `SUMMER_TERM_DESIGN.md` dẫn Đ6.1b, Đ10.3c, Đ14.3 theo một văn bản khác; thiếu giới hạn 12/16 TC. |

Bảng điểm theo đúng từng học kỳ (có hè, mọi lần học) **đã được viết** (`StudentTranscript.tsx`) nhưng chỉ có trong bài kiểm thử, không màn hình nào dùng.

### 3.3. Trường hợp đặc biệt

| Trường hợp | Quy định | Hiện nay | Đề xuất |
|---|---|---|---|
| Vắng thi | Đ13.4e: vắng không lý do nhận điểm 0. Đ13.5c, Đ14.8: được hoãn ghi I và thi đợt khác. | Dữ liệu chỉ có `VT`, đều không đạt (481 lượt ở HK2 2025–2026). Giao diện ghi "Chưa đạt (Rớt)". | Ghi "Vắng thi (Trường ghi không đạt)", kèm học kỳ; tách I, X khi Trường gửi. Không tự đổi điểm. |
| Học lại, cải thiện | Đ13.6: tính một lần, lấy cao nhất. Đ8.3a: không đạt phải học lại. | Tính đúng một lần; giao diện chỉ còn kết quả cuối. | Hiện đủ lịch sử lần học. |
| Chuyển ngành | Đ20: không phải năm nhất/năm cuối; thời gian tối đa theo ngành chuyển đi. Đ16: công nhận tín chỉ có phê duyệt. | Dùng CTĐT hiện tại và phần Trường công nhận. Quyết định có ghi chuyển ngành (1 trường hợp, `HNK46 -> CTK46B`); lượt học đã lưu chỉ mang một mã CTĐT mỗi sinh viên. | Đưa quyết định chuyển ngành lên dòng thời gian; giữ lịch sử CTĐT khi cập nhật. |
| Chuyển lớp, xuống khóa | Đ10.1c: quá thời gian chuẩn hoặc nghỉ rồi trở lại được xếp lớp phù hợp, giữ mã số. | Hồ sơ lưu lớp hiện tại; quyết định có lịch sử "Chuyển Lớp" (100 dòng HK1 2022–2023, `CTK46 -> CTK46A/B`) và "Tiếp nhận học lại". Bộ lọc lớp bị trùng (E20). | Dựng lịch sử lớp từ quyết định. |
| Chuyển trường đến | Đ10.1đ, Đ16: xếp theo tín chỉ được bảo lưu. | Không tính kỳ trước khi tiếp nhận. | Giữ; ghi rõ mốc tiếp nhận trên dòng thời gian. |
| Nghỉ tạm thời, thôi học | Đ19. | Loại khỏi theo dõi theo hiệu lực. API ghi thời gian nghỉ trong `FullText`; trường `Reason` trống ở cả 912 quyết định nên chưa phân được lý do a–d. | Thêm hạn trở lại và nhắc quá hạn; phân loại lý do khi Trường gửi. |

### 3.4. Tốt nghiệp (Đ12, Đ17)

| Quy định | Hiện nay |
|---|---|
| Đủ học phần, tín chỉ; GPA từ trung bình; GDTC; chứng chỉ GDQP. | Có. |
| Chuẩn ngoại ngữ, tin học; kỷ luật, hình sự. | Chưa đánh giá. Ngoại ngữ đã thống nhất xử lý ngoài hệ thống (06/10); cần ghi rõ trên kết quả. |
| Đ12.3a: làm đồ án khi đạt trình độ năm cuối và GPA từ trung bình (hệ kỹ sư). | Chưa có. K46: **6** sinh viên GPA dưới 2,0; **5** sinh viên chưa đủ 105 TC. |
| Đ17.3: hạng giỏi, xuất sắc giảm một mức nếu học lại quá 5% tín chỉ hoặc bị kỷ luật từ cảnh cáo. | Chưa thấy tính hạng. |
| Đ17.4: hết thời gian tối đa còn 3 năm hoàn thiện điều kiện còn thiếu. | Chưa có. |

## 4. Phương án sửa

| Phương án | Nội dung | Được | Mất |
|---|---|---|---|
| A. Vá từng lỗi | Sửa E01–E28 và thêm từng quy tắc vào màn hình đang có | Nhanh thấy kết quả | Ba chức năng vẫn tự chọn kỳ và tự diễn giải, mâu thuẫn dễ tái diễn |
| **B. Một dòng thời gian học vụ dùng chung (đề xuất)** | Mỗi sinh viên một chuỗi học kỳ (đăng ký, lần học, GPA của Trường, trình độ năm, tình trạng, quyết định, kết quả cảnh báo); ba chức năng và màn lịch sử cùng đọc từ đó | Một cách hiểu về kỳ và kỳ hè; thêm quy tắc và xem lịch sử dễ | Tốn công hơn ở bước đầu; phải kiểm đối chiếu với kết quả hiện tại |
| C. Viết lại kèm mô hình dự báo | Làm lại và đưa học máy theo thuyết minh NCKH | Đúng hướng nghiên cứu | Lớn; cần thời gian dựng đặc trưng theo kỳ trước khi huấn luyện (quyết định cảnh báo trong dữ liệu có thể làm nhãn) |

Đề xuất **B**: các mâu thuẫn đã thấy (E02, E08, E10, kỳ hè) cùng gốc là mỗi màn hình tự quyết định "kỳ nào, tính gì". B chỉ gom phần đọc theo kỳ; giữ nguyên bộ tính đã kiểm đúng. Mô hình dự báo để giai đoạn NCKH, dùng chính dòng thời gian này làm đặc trưng.

## 5. Lộ trình

### Đợt 0 — Sửa lỗi rõ, không đổi thiết kế
E01, E02, E03, E06, E29; chọn kỳ hè không còn báo lỗi.

### Đợt 1 — Chỉ đọc và nút Cập nhật dữ liệu

**Bỏ** thêm/sửa/xoá/nhập dữ liệu học vụ ở giao diện và API (E04). **Giữ** phần của hệ thống: tài khoản, phân quyền, phân công cố vấn, ngưỡng cảnh báo, nhật ký hỗ trợ, đợt đánh giá.

**Cảnh báo an toàn:** không được gắn nút vào lệnh nạp hiện có. `import-apidog-data.cjs --apply` **xoá trắng mọi bảng** trừ tài khoản, phân quyền, quy tắc tốt nghiệp và chính sách cảnh báo; hồ sơ can thiệp, đợt đánh giá đã lưu, phân công cố vấn và kế hoạch sẽ bị xoá. Chế độ `--supplement` không cập nhật điểm. Danh sách 10 lớp đang viết cứng nên khóa mới sẽ không được lấy.

Luồng đề xuất:

```text
Bấm Cập nhật → lấy đủ 6 nguồn → kiểm tra (đủ lớp, số dòng không giảm bất thường)
 → so với dữ liệu đang lưu → thêm / cập nhật / đánh dấu không còn ở nguồn (không xoá cứng)
 → tính lại tiến độ, tốt nghiệp, cảnh báo thành đợt mới (giữ đợt cũ)
 → ghi lịch sử cập nhật: ai, lúc nào, thêm/đổi bao nhiêu, lỗi gì
```

Quy tắc: lỗi giữa chừng thì không đổi gì; mỗi lúc một lượt; chỉ quản trị; mọi trang hiện "Dữ liệu cập nhật lúc …".

### Đợt 2 — Dòng thời gian, lịch sử học kỳ, kỳ hè
- Một bộ chọn **Năm học – Học kỳ** dùng chung cho Tổng quan, Tiến độ, Cảnh báo, Tốt nghiệp; kỳ chưa có kết quả ghi "Chưa đánh giá", không hiện số 0.
- Hồ sơ sinh viên có hai cách xem bảng điểm: **Theo học kỳ đã học** (mặc định) và **Theo chương trình đào tạo**.
- Kỳ hè đứng ngay sau kỳ chính liền trước, nhãn "Kỳ hè", đủ lượt đạt, rớt, vắng thi, GPA riêng; kèm "Sau hè: tín chỉ, GPA tích lũy, nợ còn lại".

```text
2025–2026
  HK1  GPA kỳ · TC đăng ký/đạt · trình độ năm · cảnh báo
  HK2  GPA kỳ · TC đăng ký/đạt · trình độ năm · cảnh báo ◄ kỳ xét
   └ Kỳ hè  GPA hè · học lại/vượt · sau hè: nợ, GPA tích lũy
```

### Đợt 3 — Cảnh báo sớm đúng nghĩa
Ba nhóm tách riêng, luôn ghi căn cứ:

| Nhóm | Tín hiệu |
|---|---|
| Kết quả kỳ đã kết thúc | Như hiện nay, thêm **chuỗi cảnh báo**: số kỳ có quyết định, cộng 1 kỳ **dự kiến** nếu kỳ vừa kết thúc chạm ngưỡng mà chưa có quyết định; đánh dấu "nguy cơ buộc thôi học" |
| Đang diễn ra trong kỳ này | Chưa đăng ký, đăng ký dưới/vượt mức, đăng ký lại môn nợ hay chưa |
| Dự báo theo ngưỡng | "Nếu không đạt thêm X TC thì vượt 50% hoặc 24 TC nợ" |

Kèm: hồ sơ hỗ trợ về mức bình thường được hiện ở nhóm "Chờ đóng" (E05); nhắc hết hạn nghỉ.

### Đợt 4 — Tốt nghiệp và hoàn thiện
Điều kiện làm đồ án, hạng tốt nghiệp dự kiến, thời gian tối đa; các lỗi E07–E28 còn lại.

## 6. Cần xác nhận

1. ~~Cách đếm chuỗi cảnh báo.~~ **Đã duyệt 26/11:** kỳ đã có quyết định thì theo quyết định; kỳ vừa kết thúc chưa có quyết định thì cộng thêm theo kết quả hệ thống tính, ghi "dự kiến". Chi tiết do người thiết kế đề xuất, sửa nếu sai:
   - Chỉ tính kỳ chính; kỳ hè không tạo thêm lần cảnh báo.
   - Quyết định cứu xét không tính thêm một lần; quyết định đã bị xoá/thu hồi không tính. Mã hiện tại đang đếm dòng "Cảnh báo học vụ(Cứu xét …)" như một lần cảnh báo.
   - Một kỳ được coi là đã ban hành khi có quyết định cảnh báo (không phải cứu xét) cho kỳ đó. Khi đã ban hành, sinh viên không có tên thì không tính, dù hệ thống thấy chạm ngưỡng.
   - Kỳ "dự kiến" chỉ áp dụng cho kỳ chính đã chốt điểm gần nhất, chỉ dùng tiêu chí Điều 18, không dùng ngưỡng theo dõi nội bộ.
   - Thiếu căn cứ để tính thì ghi "chưa đủ căn cứ", không tính là 0.
   - Hiển thị tách số, ví dụ "2 lần theo quyết định + 1 dự kiến".
2. Tiêu chí "không đăng ký" của TB1270: áp dụng như tín hiệu hỗ trợ cho mọi kỳ (đề xuất), còn kết luận chính thức chỉ theo đúng đợt thông báo?
3. Trang Đào tạo (năm học, học kỳ, lớp, học phần, CTĐT): chuyển hẳn sang chỉ đọc? Kế hoạch giảng dạy lập từ PDF thì ai cập nhật?
4. Hồ sơ hỗ trợ khi sinh viên về mức bình thường: nhóm "Chờ đóng" (đề xuất) hay tự đóng?
5. ~~API có gửi quyết định cảnh báo, lý do nghỉ, lịch sử chuyển lớp/ngành không?~~ **Đã trả lời 26/11: có.** Dữ liệu hiện tại có quyết định cảnh báo, cứu xét, thời gian nghỉ, chuyển lớp, chuyển ngành, chuyển trường; riêng trường lý do (`Reason`) đang trống.

## 7. Giới hạn của đợt rà soát

Chưa tính lại độc lập nợ tích lũy, tiến độ và tốt nghiệp từng môn; chưa đối chiếu giới hạn công nhận tín chỉ (Đ16) vì đang tin kết quả Trường; chưa xác minh việc gộp tín chỉ hè khi xếp trình độ năm; không đọc nguyên văn các bài báo. Con số ở mục 3.1 là kết quả tính theo dữ liệu giả lập, không phải danh sách xử lý học vụ.
