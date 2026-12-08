# Dùng thử giao diện theo từng vai và đối chiếu quy định (26/11/2026)

Phiên bản `a0be24a`. Chỉ đánh giá, **không sửa mã**.

## 1. Kết luận

- **Phần lõi dùng được:** ngưỡng cảnh báo đúng Điều 18 khoản 1, xếp loại rèn luyện đúng Quy định 99, màn hình chi tiết giải thích rõ vì sao một sinh viên bị đánh dấu và tách mức của hệ thống khỏi quy chế.
- **Có chỗ hiển thị sai** làm người dùng kết luận sai (mục 3).
- **Có quy định của Trường chưa được thể hiện** (mục 4), đáng chú ý nhất là rèn luyện yếu, kém hai học kỳ liên tiếp.
- **Giảng viên chủ nhiệm thiếu công cụ để làm việc:** không có cách liên hệ sinh viên, danh sách không cho thấy lý do và không xếp theo mức nguy cơ.

## 2. Cách làm và giới hạn

| Việc | Cách làm |
|---|---|
| Môi trường | Bản build đang chạy, trỏ vào **bản sao** CSDL; tài khoản thử cho từng vai. CSDL gốc không bị ghi. Bản sao đã xóa sau khi kiểm |
| Vai | Ban chủ nhiệm Khoa, GVCN/CVHT (một lớp K46), Trợ lý CTSV, Quản trị |
| Quy định | Quy chế 600, Quy định rèn luyện 99/QĐ-ĐHĐL, Thông báo 1270/TB-ĐHĐL |
| Mức tin cậy | **[Xác nhận]** đã đối chiếu mã hoặc số liệu; **[Màn hình]** mới quan sát trên giao diện |

- Dữ liệu là dữ liệu giả lập, nên số đếm chỉ minh họa quy mô.
- Chưa đối chiếu Quyết định công nhận tốt nghiệp 06/2025. Chưa bấm chạy đợt đánh giá, chưa lưu cấu hình, chưa thử Firefox, Safari.
- Điện thoại chỉ xem trang Cảnh báo.

## 3. Hiển thị sai hoặc bất hợp lý

| Mã | Vấn đề | Vai bị ảnh hưởng | Mức tin cậy |
|---|---|---|---|
| S1 | Tổng quan, "Phân bố cảnh báo theo lớp" chỉ vẽ 7/10 lớp. **Mất cả ba lớp K49**, là các lớp đông sinh viên cần theo dõi nhất (40, 42, 51). Nguyên nhân: `dashboard/page.tsx:214` cắt `slice(0, 7)` | Khoa, CTSV, Quản trị | Xác nhận |
| S2 | Dự kiến tốt nghiệp ghi **"cần trả nợ" cho môn tự chọn đã trượt dù nhóm đã đủ tín chỉ**. `CQ22CT-PM`: 42/88 dòng, 32/84 sinh viên. `CQ22CT-MMT`: 13/14 dòng, 8/20 sinh viên. Ở một sinh viên, trang này ghi 10 môn (30 tín chỉ) cần trả nợ, trang Cảnh báo ghi nợ 23 tín chỉ | Khoa, GVCN | Xác nhận |
| S3 | Danh mục học phần: **cột số tín chỉ trống** (chỉ còn chữ "TC"), và mọi học phần ghi "45 LT / 0 TH" do giao diện tự điền (`academics/page.tsx:619,622`) | Mọi vai | Xác nhận |
| S4 | "Phân bố Học lực" **không có loại Kém** (dưới 1,00), gộp vào Yếu; trái Điều 15.6 (`dashboard.ts:646`). 16 sinh viên dưới 1,00 theo GPA tích lũy mới nhất. Màu khó hiểu (Yếu xanh dương, Trung bình xanh lá), không ghi số | Khoa, GVCN | Xác nhận |
| S5 | Chỉ **mở trang Cảnh báo học tập** đã gửi lệnh ghi: tự chốt điểm các kỳ đã qua chưa chốt rồi chạy đánh giá, không hỏi. Trên bản sao không đổi gì vì các kỳ đã chốt | Tài khoản có quyền tính cảnh báo | Xác nhận |
| S6 | Tổng số sinh viên là **625 / 624 / 623** ở ba trang (một đã rời lớp, một đang nghỉ) mà không giải thích. "622/624" hiện là 100% | Khoa | Xác nhận |
| S7 | Tiến độ: Tổng quan 294 đúng hạn, trang Tiến độ 300 (khác mốc tính) | Khoa | Xác nhận |
| S8 | Thẻ "Dự kiến tốt nghiệp đúng hạn 73,1%" thực ra là số **đang hoàn thiện**; trang Tốt nghiệp ghi 0 đủ yêu cầu. Không nói khóa nào | Khoa | Xác nhận |
| S9 | Nhật ký hỗ trợ cho nhập thời gian thực hiện **sau** thời điểm ghi (có hoạt động ghi 09/10, thực hiện 22/10) | GVCN | Màn hình |
| S10 | Danh sách điều kiện tốt nghiệp lặp một dòng "Còn thiếu … tín chỉ" (thấy ở một sinh viên) | Khoa | Màn hình |

## 4. Đối chiếu quy định

| Mã | Quy định | Hệ thống hiện nay | Dữ liệu hiện có |
|---|---|---|---|
| R1 | QĐ 99, Điều 13.4–13.5: rèn luyện yếu, kém **hai học kỳ liên tiếp** thì tạm ngừng học ít nhất một kỳ; lần thứ hai thì buộc thôi học | **Không cảnh báo.** Tiêu chí rèn luyện đang tắt với lý do chưa xác định được điểm đã công nhận | **41** sinh viên đang trong lớp có điểm công nhận dưới 50 ở cả HK01 và HK02 2025-2026 |
| R2 | QĐ 600, Điều 18.2a: cảnh báo **quá 2 lần** liên tiếp thì buộc thôi học. TB 1270 (xử lý HK2 2024-2025, K45–K48): **từ 2 học kỳ** liên tiếp | Dùng ngưỡng 3. Hai văn bản khác nhau, **cần Trường xác nhận** | 18 sinh viên ở mức nguy cơ buộc thôi học; thêm 27 người chuỗi 2 sẽ thuộc diện nếu theo TB 1270 |
| R3 | TB 1270: không đăng ký học phần không lý do thì bị cảnh báo; 2 kỳ liên tiếp thì buộc thôi học | Không thấy màn hình nào liệt kê người chưa đăng ký kỳ hiện tại | 77 sinh viên chưa có đăng ký HK01 2026-2027; 30 người không có ở cả hai kỳ gần nhất. Cần xác nhận dữ liệu đăng ký đã đủ |
| R4 | QĐ 600, Điều 8.1e: học kỳ chính đăng ký 15–25 tín chỉ, vượt phải được duyệt | Không báo | HK02 2025-2026: 17 người dưới 15, 5 người trên 25 (cao nhất 44), chưa tính GDTC, GDQP |
| R5 | TB 1270, mục 3.2: giảng viên chủ nhiệm liên hệ sinh viên và phụ huynh, họp tư vấn, nhận đơn cam kết, đơn cứu xét | Hình thức hỗ trợ không có phụ huynh, họp lớp, đơn; không có ô kết quả. **Không hiện số điện thoại**, dù bản ghi nguồn lưu trong CSDL có số của 622 sinh viên | |
| R6 | QĐ 600, Điều 10.3: giảng viên chủ nhiệm theo dõi, tư vấn sinh viên | Danh sách ghi "GVCN/CVHT lớp …" cả khi chưa phân công; Ban chủ nhiệm Khoa không ghi được can thiệp | **9/10 lớp chưa có cố vấn**, nên chỉ quản trị viên xử lý được |
| R7 | QĐ 600, Điều 17.1b, 17.1d: chuẩn ngoại ngữ, tin học; không bị đình chỉ, truy cứu hình sự | Tab "Chuẩn đầu ra" chỉ có GPA, GDTC, GDQP và **không nói các điều kiện còn lại chưa được xét** | |
| R8 | QĐ 600, Điều 12.3: Khoa lập danh sách đủ điều kiện làm khóa luận, đồ án trước học kỳ cuối | Không thấy danh sách này | |

## 5. Dữ liệu thiếu theo từng vai

| Vai | Cần mà chưa có |
|---|---|
| Ban chủ nhiệm Khoa | Danh sách và bộ lọc nguy cơ buộc thôi học; cố vấn và sĩ số từng lớp; người chưa đăng ký |
| GVCN/CVHT | Số điện thoại; ngay trong danh sách: GPA kỳ, tín chỉ nợ, chuỗi cảnh báo, lý do; xếp theo mức nguy cơ; trình độ năm học; kết quả buổi tư vấn |
| Trợ lý CTSV | Danh sách dự kiến cảnh báo, buộc thôi học để gửi Khoa (TB 1270, mục 3.1); theo dõi đơn |
| Quản trị | Nhắc lớp chưa phân công cố vấn; email tài khoản đều trống |

## 6. Dữ liệu thừa

- Hồ sơ sinh viên: tab "Đăng ký học phần" liệt kê toàn bộ lịch sử, trùng Bảng điểm; cột "Thời gian ghi nhận" là ngày nạp dữ liệu.
- Hồ sơ sinh viên: "Số lượt học phần đã tải: Chưa tải"; "Vai trò trong lớp"; địa chỉ thường trú đầy đủ không cần cho việc theo dõi.
- Danh sách can thiệp: "Phạm vi phụ trách" lặp cột Lớp; "Cập nhật" giống nhau ở mọi dòng.
- Cột trống: "Thời gian" của năm học, "Học kỳ áp dụng" của quyết định.
- Bộ lọc CTĐT có chương trình không có sinh viên, hiện dạng "mã - mã"; "Kỳ thống kê" có cả kỳ chưa tới.
- Kế hoạch đào tạo hiện chung 45 bản lưu trữ.

## 7. Khó hiểu, khó dùng

- Mức cảnh báo có nhiều tên: Đỏ/Vàng, Nguy cơ cao/Cần chú ý, Cần lưu ý/Bình thường/Chưa ghi nhận nguy cơ.
- Tiến độ có ba tên: Đúng hạn, Đúng tiến độ, Đáp ứng yêu cầu đến mốc.
- Hai lựa chọn lọc gần giống nhau: "Cần xác minh (Nguy cơ cao)" và "Nguy cơ cao và cần xác minh".
- Bảng điểm xếp theo **học kỳ lộ trình**, nhưng đặt dòng "Tổng kết học kỳ" dưới nhóm môn có môn học ở kỳ khác, dễ đọc sai GPA.
- Tổng quan để "Tất cả năm học" nhưng thật ra hiện HK02 2025-2026.
- Danh sách can thiệp xếp theo lớp, tên; 324 hồ sơ đều "Chưa xử lý" nên khó biết bắt đầu từ ai.
- Ngăn chi tiết rất dài, biểu mẫu ghi nhận nằm cuối.
- Quyết định cảnh báo mang tên "Quyết định khác"; chuyển lớp mang tên "Chuyển khóa ngành".
- Từ kỹ thuật còn lộ: `lastScore`, `open`, `draft`, mã nhóm `B2:25`.
- Trợ lý CTSV thấy "Dashboard Quản trị Hệ thống … toàn trường" và thẻ tốt nghiệp mà trang đó báo 403.
- Tên vai "Quản trị viên" thoáng hiện cho tài khoản khác khi đang tải; trang "Đào tạo" chỉ xem nhưng đề "Quản trị".
- Ngày sinh dạng `2003-12-07`; xuất danh sách sinh viên chỉ có JSON; trang 404 bằng tiếng Anh.
- Điện thoại: bảng can thiệp phải cuộn ngang, cột bị ép.

So với lần kiểm đầu: lỗi không chọn được đợt khi chạy đánh giá tốt nghiệp đã hết.

## 8. Thứ tự đề xuất

| Đợt | Việc | Cần Trường xác nhận |
|---|---|---|
| 1 | S1–S4: biểu đồ thiếu lớp, "cần trả nợ" sai, tín chỉ học phần, loại Kém | Không |
| 2 | S5, S6–S8, R7: bỏ ghi tự động khi mở trang; thống nhất số và tên; ghi rõ điều kiện chưa xét | Không |
| 3 | Công cụ cho GVCN: cột lý do, sắp theo mức, số điện thoại, hình thức hỗ trợ theo TB 1270, nhắc lớp thiếu cố vấn | Quyền xem số điện thoại |
| 4 | R1–R4: cảnh báo rèn luyện, ngưỡng buộc thôi học, không đăng ký, khối lượng đăng ký | Có |

## 9. Đã sửa S1–S4 (27/11/2026)

| Mã | Thay đổi | Xem lại trên bản sao |
|---|---|---|
| S1 | Biểu đồ vẽ mọi lớp trong phạm vi, cao dần theo số lớp | Đủ 10 lớp |
| S2 | Môn tự chọn trượt không còn nằm trong "Cần xử lý" khi nhóm của nó đã đủ tín chỉ; lịch sử học vẫn ghi trượt. Đợt đã lưu được lọc tương tự khi mở chi tiết | Sinh viên đã xem: từ 12 còn 7 mục; chỉ còn môn tự chọn của nhóm thiếu |
| S3 | Tín chỉ và giờ lấy từ CTĐT; học phần ngoài mọi CTĐT lấy tín chỉ từ lượt đăng ký; không có thì hiện "—". Bỏ cột "Học phần tiên quyết" vì không có dữ liệu | 144/144 học phần có tín chỉ; 47 học phần không có giờ hiện "—" |
| S4 | Sáu loại theo Điều 15.6, có loại Kém; màu từ xanh đến đỏ; ghi số và tỷ lệ | Kém 16, Yếu 144 |

Test: backend 536 (535 đạt, 1 bỏ qua), frontend 83/83; kiểm kiểu đạt, lint không lỗi.

Còn lại: tệp Excel, PDF của **đợt tốt nghiệp đã lưu** vẫn mang dòng "cần trả nợ" cũ cho đến khi chạy đợt đánh giá mới. S5–S10 và mục 4–7 chưa sửa. Mã sửa ở commit `2e43351`.
