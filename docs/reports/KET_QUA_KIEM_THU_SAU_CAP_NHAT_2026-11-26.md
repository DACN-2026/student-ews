# Kiểm thử sau khi thay đổi cơ cấu dữ liệu (26/11/2026)

Đối chiếu hệ thống ở commit `e7795e5`, trên CSDL đang chạy sau hai lần cập nhật (17:31 và 22:07), với:
Quy chế đào tạo kèm Quyết định 600/QĐ-ĐHĐL (đọc trang 3–24, Điều 3–20), [Kế hoạch đào tạo 2026–2027](../ke-hoach-dao-tao-2026-2027.md) và Chương trình đào tạo K44 (`docs/2020_CTDT_K44.pdf`).

## 1. Kết luận

- **So với trước khi đổi cơ cấu dữ liệu, kết quả tính không đổi** (đo trên bản sao cùng dữ liệu): tiến độ 625 sinh viên, cảnh báo 2.768 lượt sinh viên – học kỳ; chương trình dùng để xét tốt nghiệp giữ nguyên sau khi thêm hai quy tắc đọc. Hai ngoại lệ: một tiêu chí GDQP của một sinh viên (đợt cũ tính bằng phiên bản quy tắc trước) và học kỳ của `20CT3203` ở `CQ22CT-MMT` (7 → 1).
- **Kế hoạch 2026–2027:** cả 12 kế hoạch đạt kiểm tra khoá; số tín chỉ tự chọn khớp tài liệu. Lệch trạng thái ở hai kế hoạch K48.
- **CTĐT K44:** `CQ22CT` và `CQ23CT` chuyên ngành PM, MMT đủ 104 tín chỉ bắt buộc; khác biệt là đổi mã.
- **Quy chế 600:** phần cảnh báo học vụ khớp; còn thiếu ở học phần tương đương, giới hạn công nhận tín chỉ, điều kiện tốt nghiệp và thời gian học tối đa (mục 4). Quy tắc số tín chỉ khi công nhận (Điều 16.2a) đã sửa sau lần kiểm này (mục 8).
- **Trường hợp đặc biệt:** trong dữ liệu hiện tại chưa phát hiện sinh viên nào bị tính sai vì khác mã môn hay đổi chương trình. Thử bằng dữ liệu giả cho thấy có tình huống sẽ bị tính thiếu nếu phát sinh (mục 6).

## 2. Cách kiểm

| Việc | Cách làm |
|---|---|
| Test tự động | Backend 516 (515 đạt, 1 bỏ qua), frontend 79/79 |
| Kế hoạch, nợ học phần, học phần công nhận | Gọi chính các hàm của hệ thống trên CSDL đang chạy, phiên chỉ đọc (đã thử ghi và bị từ chối) |
| Trường hợp đặc biệt | Gọi hàm của hệ thống với dữ liệu giả; quét 625 sinh viên |
| CTĐT K44 | Tách danh mục từ văn bản trích của PDF (110 dòng học phần), so theo mã và tên |

Chưa kiểm qua giao diện. Chưa kiểm chuẩn đầu ra, đề cương và điều kiện tiên quyết.

## 3. Kế hoạch đào tạo 2026–2027

| Khóa, học kỳ lộ trình | Chương trình | Tự chọn tối thiểu (tài liệu / hệ thống) | Tổng TC | Trạng thái |
|---|---|---|---:|---|
| K49, HK3 | CQ25CT | 6 + GDTC / 6 + 1 học phần GDTC 3 | 18 | Đã khoá, khớp |
| K49, HK4 | CQ25CT | 3 / 3 | 16 | Đã khoá, khớp |
| K48, HK5 | CQ24CT | 3 / 3 | 16 | Đã khoá, khớp |
| K48, HK6 | CQ24CT-MMT | 7 / 7 | 17 | **Tài liệu: dự thảo; hệ thống: đã khoá** |
| K48, HK6 | CQ24CT-PM | 9 / 9 | 19 | **Tài liệu: dự thảo; hệ thống: đã khoá** |
| K48, HK6 | CQ24CT-KHDL | 6 / 6 | 16 | Dự thảo, khớp |
| K47, HK7 | MMT, PM | 9 / 9 | 18 | Đã khoá, khớp |
| K47, HK8 | MMT, PM | 12 / 12 | 18 | Đã khoá, khớp |
| K46, HK9 | MMT, PM | 0 / 0 | 18 | Đã khoá, khớp |

Cột tự chọn so với tài liệu Markdown. Cột tổng tín chỉ so với danh sách học phần trong script lập kế hoạch, vì tài liệu không ghi tổng.

Cả 111 sinh viên K48 đang mang mã chung `CQ24CT`, nên hai kế hoạch K48 đã khoá chưa áp dụng cho sinh viên nào. K47 còn 8 sinh viên mã chung `CQ23CT`, chưa có kế hoạch chuyên ngành (tài liệu đã nêu).

## 4. Quy chế 600

| Điều | Nội dung | Hệ thống | Đánh giá |
|---|---|---|---|
| 18.1 | Ngưỡng cảnh báo: không đạt trên 50% tín chỉ đăng ký; nợ trên 24; GPA kỳ 0,8 / 1,0; GPA tích lũy 1,2–1,8 theo trình độ năm | Đúng ngưỡng, có test biên | Đạt |
| 18.2a | Cảnh báo quá 2 lần liên tiếp thì buộc thôi học | Đếm chuỗi và báo nguy cơ; không tự ra quyết định | Đạt |
| 18.2b, 5.2d | Vượt thời gian học tối đa | **Chưa có.** Chưa khóa nào chạm hạn | Thiếu |
| 15.7 | Trình độ năm: dưới 35, 70, 105 tín chỉ | Đúng tại cả sáu mốc biên | Đạt |
| 15.8 | Gộp học kỳ hè vào kỳ chính trước để xếp trình độ năm | Chưa xác minh được nguồn có gộp | Chưa rõ |
| 13.5c | `I` (hoãn thi), `X` (chưa đủ điểm) là chưa có điểm | Phát hiện khi thử thêm: nguồn ghi `NotScore=0` thì bị tính trượt và tính nợ | Đã sửa (mục 9) |
| 13.6, 15.5 | Học lại, cải thiện: tính kết quả cao nhất | GPA lấy của Trường; nợ học phần hết khi có một lần đạt | Đạt |
| 3.3, 4.3b | Học phần tự chọn thay thế | Theo nhóm tự chọn K44 | Đạt |
| 4.3a, 4.3c | Danh mục học phần tương đương do Khoa duyệt | Chỉ có vài cặp mã khai trong mã nguồn | **Thiếu** |
| 16.2a | Công nhận khi số tín chỉ **bằng hoặc lớn hơn** | Lúc kiểm: tiến độ chỉ tính khi bằng đúng; nợ học phần và đợt đánh giá tiến độ tính cả khi ít hơn | Đã sửa (mục 8) |
| 16.2b, 16.6 | Công nhận tối đa 50% chương trình, trong 5 năm | Không kiểm, tin dữ liệu Trường | Thiếu |
| 17.1a | Đủ tín chỉ, GPA từ trung bình | 150 / 104 / 46 tín chỉ, GPA ≥ 2,00 | Đạt |
| 17.1b | GDTC, GDQP; chuẩn ngoại ngữ và tin học | Có GDTC, GDQP. **Ngoại ngữ đang tắt, tin học không có** | **Thiếu** |
| 17.1d | Không bị đình chỉ học, không bị truy cứu hình sự | Quy tắc đang tắt | Thiếu |
| 17.3 | Hạng tốt nghiệp, hạ bậc khi học lại trên 5% hoặc bị kỷ luật | Không tính | Thiếu |
| 20 | Điều kiện chuyển ngành | Việc xét của Trường, hệ thống không kiểm | Ngoài phạm vi |

## 5. Chương trình đào tạo K44

Khớp: 150 tín chỉ = 104 bắt buộc + 46 tự chọn; tự chọn theo khối A6 9, A7 6, B2 25, B3 6.

| Chương trình | Bắt buộc trong hệ thống | Nhận xét |
|---|---:|---|
| CQ22CT-PM, CQ23CT-PM | 104 | Đủ; 4 học phần khác mã |
| CQ22CT-MMT, CQ23CT-MMT | 104 | Đủ; 3 học phần khác mã |
| CQ24CT (chung) | 79 | Chưa đến giai đoạn đủ học phần chuyên ngành |
| CQ25CT | 66 | **Nguồn chưa liệt kê 4 học phần chung bắt buộc:** `LC3101`, `20CT2101`, `20CT2202`, `20CT2205` |
| CQ24CT-KHDL (0 sinh viên) | 89 | Chưa có 5 học phần bắt buộc chuyên ngành: `20CT3211`, `20CT3212`, `20CT3202`, `20CT4111`, `20CT4112` |

Bốn học phần của `CQ25CT`: CTĐT K44 xếp ở học kỳ 3–5, còn kế hoạch hiện hành xếp cho K48 ở học kỳ 5. K49 đang ở học kỳ 3 và kế hoạch 2026–2027 của khóa này không dùng chúng. Cần có trước khi lập kế hoạch học kỳ 5 của K49.

Phép so này giả định `CQ22`–`CQ25` theo CTĐT K44. Thứ tự học kỳ của K48, K49 khác tài liệu, và chưa có văn bản CTĐT của các khóa sau để đối chiếu.

Đổi mã giữa tài liệu và dữ liệu (cùng tên): `20TN0002 → 20TN1202`, `20TN1001 → 20TN1201`, `20TN1002 → 20TN2102`, `20CT3102 → 20CT3132D`.

Tài liệu có một chỗ không nhất quán: bảng cấu trúc ghi tự chọn chuyên ngành 25 tín chỉ, phần Khoa học dữ liệu ghi "ít nhất 26". Hệ thống dùng 25.

## 6. Trường hợp đặc biệt

### Dữ liệu hiện tại (625 sinh viên)

- Không ai đạt một học phần mà không được tính vì khác mã, khác đuôi `D`, khác số tín chỉ hay trùng tên.
- Nợ học phần tại HK02 2025-2026: cả 625 sinh viên đủ dữ liệu, không ai cần đối soát; 42 sinh viên nợ trên 24 tín chỉ.
- Không có điểm ghi dưới chương trình khác chương trình hiện tại.
- Học phần công nhận: 7 dòng `R` của một sinh viên và 6 dòng `M` của hai sinh viên đều được tính.

### Thử bằng dữ liệu giả

| Tình huống | Kết quả |
|---|---|
| Đạt `TN1008D` thay `20TN1202`, sinh viên `CQ22CT-PM`, `CQ23CT` | Được tính |
| Như trên, sinh viên `CQ24CT`, `CQ25CT` | **Không được tính** |
| Đạt theo mã trong CTĐT (`20TN0002`) | **Không được tính** |
| Đạt `20CT4202` khi chương trình ghi `20CT4202D` | **Không được tính** (dữ liệu hiện dùng thống nhất mã có `D`) |
| Công nhận 5 tín chỉ cho học phần 4 tín chỉ | Lúc kiểm: **không được tính**. Sau sửa: được tính, ghi 4 tín chỉ |
| Công nhận 3 tín chỉ cho học phần 4 tín chỉ | Lúc kiểm: tiến độ không tính nhưng **nợ học phần và đợt đánh giá tiến độ vẫn tính**. Sau sửa: không nơi nào tính |
| Học lại: trượt rồi đạt; cải thiện: đạt rồi trượt | Không còn nợ (đúng) |
| Chuyển ngành: đạt môn ngành cũ khác mã, cùng tên | Không tự công nhận, đánh dấu cần đối soát |
| Chuyển ngành: trượt môn bắt buộc, đã đạt môn cũ cùng tên | Vẫn nợ, đánh dấu cần đối soát |
| Chuyển ngành: trượt môn chỉ có ở ngành cũ | Không tính nợ |
| Chuyển ngành: đã đạt môn **cùng mã** ở ngành cũ | **Tự tính**, không cần quyết định công nhận (Điều 16.3 yêu cầu xét công nhận) |

Hệ thống không có chức năng đổi điểm môn ngành cũ sang môn ngành mới. Chưa biết nguồn của Trường trả gì sau khi một sinh viên đổi chương trình.

## 7. Việc cần quyết định

| Ưu tiên | Việc | Cần từ Trường |
|---|---|---|
| 1 | Bảng học phần tương đương dùng chung cho mọi chương trình (gồm bốn cặp đổi mã ở mục 5) | Danh mục được duyệt |
| 2 | Chuẩn ngoại ngữ, tin học, kỷ luật khi xét tốt nghiệp | Dữ liệu xác nhận |
| 3 | Cảnh báo vượt thời gian học tối đa | Loại bằng áp dụng (4 hay 4,5 năm) |
| 4 | Trạng thái kế hoạch K48 MMT, PM | Khoá hay dự thảo |
| 5 | `CQ25CT` và `CQ24CT-KHDL` thiếu học phần bắt buộc | Bổ sung ở nguồn, hoặc cho phép bù theo CTĐT khi đọc |

## 8. Sửa quy tắc công nhận tín chỉ (Điều 16.2a)

Quy tắc mới, chỉ áp cho kết quả Trường công nhận (`R`, `M`):

- Số tín chỉ bằng hoặc lớn hơn học phần trong CTĐT: được tính, theo số tín chỉ của CTĐT.
- Ít hơn: không tính ở tiến độ, nợ học phần, dự kiến tốt nghiệp và đợt đánh giá tiến độ. Nợ học phần chuyển sang cần đối soát.
- Đăng ký học thông thường giữ như cũ: tiến độ và dự kiến tốt nghiệp đòi số tín chỉ bằng đúng. GDTC, GDQP ở tiến độ và đợt đánh giá không so số tín chỉ.

| Kiểm | Kết quả |
|---|---|
| 9 test mới, `tests/credit-recognition.test.ts` | Đã thấy đỏ trước khi sửa, đạt sau khi sửa |
| Toàn bộ test backend, kiểm kiểu | 525 test: 524 đạt, 1 bỏ qua; kiểm kiểu đạt |
| 13 kết quả công nhận đang có (3 sinh viên), đọc CSDL ở chế độ chỉ đọc | Tất cả bằng đúng số tín chỉ CTĐT, nên kết quả hiện tại không đổi |
| Nợ học phần 625 sinh viên tại HK02 2025-2026 | Giống trước khi sửa |

Chưa làm: trần 50% khối lượng công nhận (Điều 16.2b) và thời hạn 5 năm (Điều 16.6). Chưa kiểm qua giao diện. Số phiên bản phép tính giữ nguyên vì không có kết quả nào thay đổi. Mã sửa ở commit `1cb822c`, đã build và chạy từ 22:49.

## 9. Sửa cách tính điểm `I`, `X` (Điều 13.5c)

Quy tắc mới: `I` hoặc `X` mà Trường chưa ghi đạt thì là **chờ kết quả**, kể cả khi nguồn ghi `NotScore=0`.

| Nơi tính | Sau sửa |
|---|---|
| Nợ học phần | Không tính nợ; học lại mang `I`, `X` không xóa nợ cũ |
| Tiến độ, dự kiến tốt nghiệp | Hiển thị đang chờ điểm |
| Tỷ lệ tín chỉ không đạt trong kỳ | Không cộng vào phần trượt; tỷ lệ để chờ đủ dữ liệu như môn chờ điểm |
| Theo dõi học kỳ hè | Đếm là chờ kết quả, không đếm là trượt |
| Bảng điểm trên giao diện | Hiển thị chờ kết quả |

Trường đã ghi đạt thì vẫn tính đạt. `F` và `VT` không đổi. Đợt đánh giá tiến độ vẫn xem môn `I`, `X` của kỳ trước là chưa hoàn thành, vì đợt này chỉ ghi nhận môn đã đạt.

| Kiểm | Kết quả |
|---|---|
| 5 test mới ở backend, 1 ở frontend | Các phép kiểm hành vi mới đã đỏ trước khi sửa, đạt sau khi sửa |
| Toàn bộ test, kiểm kiểu | Backend 530 (529 đạt, 1 bỏ qua), frontend 80/80; kiểm kiểu đạt |
| Dữ liệu đang có, đọc ở chế độ chỉ đọc | Không có dòng điểm `I`, `X`; 3.456 lượt sinh viên – học kỳ đếm theo quy tắc cũ và mới giống nhau; nợ học phần 625 sinh viên không đổi |

Chưa kiểm qua giao diện. Chưa biết nguồn của Trường ghi `NotScore` thế nào cho hai loại điểm này. Thay đổi ở commit `39ad65d`.

Đình chỉ học do kỷ luật vẫn chưa được xử lý: sinh viên tiếp tục bị theo dõi và cảnh báo (dữ liệu hiện không có quyết định đình chỉ).
