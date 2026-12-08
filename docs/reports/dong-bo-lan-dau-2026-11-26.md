# Khác biệt của lần cập nhật đầu tiên (kiểm trên bản sao, 26/11/2026)

Đo trên bản sao mới của CSDL A, nguồn giả lập tại máy dùng dữ liệu đã lấy ngày 17/10/2026. Chạy trên CSDL thật với nguồn hiện tại, số liệu có thể khác: **luôn xem trước rồi mới áp dụng**.

## 1. Tổng hợp: 477 dòng

| Nhóm dữ liệu | Thêm | Sửa | Gỡ | Vì sao |
|---|---:|---:|---:|---|
| Quyết định | | 169 | | Cờ "là cảnh báo học vụ" chuyển từ sai sang đúng theo bộ nhận diện của đợt 0 (CSDL chưa chạy lệnh bù cờ) |
| Học phần CTĐT | | 57 | 238 | CSDL còn học phần và học kỳ do lệnh nạp cũ hoặc lệnh bổ sung tự suy ra; nguồn không có (mục 2) |
| Chương trình đào tạo | | | 3 | `CQ24CT-KHDL`, `CQ24CT-MMT`, `CQ24CT-PM`: không có sinh viên, nguồn không trả học phần. Mỗi mã còn 2 kế hoạch và 4 quy tắc tốt nghiệp trỏ tới (giữ nguyên, chương trình chỉ bị ẩn) |
| Điểm chưa rõ học kỳ | | | 3 | Ba dòng cách ly trước đây (`API_PROGRAM_SCOPE_CONFLICT`, học phần `20LH0001`, `20CT1101`, `20CT1102`) không có trong nguồn. Giá trị cũ còn trong lịch sử cập nhật |
| Học phần | | 5 | | Tên GDTC, GDQP bỏ dấu `*`, theo tên trong CTĐT của nguồn |
| Sinh viên | | 1 | | Một sinh viên từ "không còn trong lớp" thành "còn trong lớp" theo nguồn |
| Tổng kết học kỳ | | 1 | | Chỉ khác bản ghi gốc của nguồn, các cột điểm không đổi |

Ba bảng giảm quá 5% nên hệ thống dừng chờ xác nhận: chương trình 11 → 8, học phần CTĐT 593 → 355, điểm chưa rõ học kỳ 16 → 13.

## 2. Học phần CTĐT

| Chương trình | Sinh viên | Gỡ | Sinh viên được đánh giá còn thấy học phần không |
|---|---:|---:|---|
| CQ23CT-MMT | 47 | 37 | 35 học phần chung được bù khi đọc từ chương trình gốc (học kỳ 1–5); 2 học phần tốt nghiệp được bù (mục 3) |
| CQ23CT-PM | 116 | 37 | Như trên |
| CQ23CT, CQ24CT, CQ25CT | 358 | 2 mỗi mã | 2 học phần tốt nghiệp được bù (mục 3) |
| CQ22CT | 0 | 2 | Không ảnh hưởng sinh viên |
| CQ24CT-KHDL/MMT/PM | 0 | 52 mỗi mã | Không ảnh hưởng sinh viên |

57 dòng sửa: 53 học kỳ trong CTĐT của `CQ22CT-MMT` và `CQ22CT-PM` trở về giá trị nguồn (phần lớn là 1); 4 dòng được bù học kỳ, loại bắt buộc ghi theo chữ của nguồn; 3 dòng được bù số tiết.

## 3. Quy tắc đọc

**Đã thêm ngày 26/11, theo quyết định của người dùng: khối tốt nghiệp.** `20CT4201D` Thực tập nghề nghiệp (8 TC) và `20CT4202D` Đồ án tốt nghiệp (10 TC), học kỳ 9, bắt buộc, được bổ sung khi đọc chương trình để tính cho chương trình CNTT `CQ22CT`–`CQ25CT` (kể cả chuyên ngành). Căn cứ: Chương trình đào tạo K44 và Kế hoạch giảng dạy 2026–2027. Không ghi vào CSDL. Nếu nguồn đã có học phần thì theo nguồn; chương trình chưa có học phần nào thì không bổ sung.

Không có quy tắc này, 521 sinh viên K47–K49 mất 18 tín chỉ khỏi chương trình khi xét tốt nghiệp. Kiểm lại trên bản sao sau khi thêm:

| So giữa bản sao chưa cập nhật và đã cập nhật | Kết quả |
|---|---|
| Chương trình dùng để tính, 7 chương trình có sinh viên | 6 chương trình giống hệt; `CQ22CT-MMT` chỉ khác học kỳ của `20CT3203` |
| Tiến độ hiển thị của 625 sinh viên (chương trình, tín chỉ, trạng thái) | 0 khác biệt |
| Đợt tốt nghiệp chạy mới, 7 phạm vi | Số học phần bằng đợt trước khi cập nhật (33, 54, 55, 28), đều có 2 học phần tốt nghiệp |

**Còn thiếu, chưa làm**

1. **Học kỳ của hai học phần `CQ22CT-MMT`** không có trong chương trình gốc nên không bù được: `20CT3203` Mẫu thiết kế (7 → 1), `TC1002C` Giáo dục thể chất 2 (2 → 1).
2. **Trang Đào tạo** hiện đúng dữ liệu nguồn: không có khối tốt nghiệp bổ sung và không có học phần chung ở chương trình chuyên ngành.
3. **Khoá và sao chép kế hoạch của chương trình chuyên ngành** chỉ đối chiếu học phần riêng của chuyên ngành (nay thêm khối tốt nghiệp). Kế hoạch mới có học phần chung sẽ không khoá được. Bốn kế hoạch chuyên ngành đang khoá trên bản sao không có học phần nào như vậy.

**Bổ sung sau lần cập nhật thật:** ba chương trình `CQ24CT-MMT`, `CQ24CT-PM`, `CQ24CT-KHDL` có kế hoạch đào tạo nên nay được giữ lại, và học kỳ 6 của chúng được bù theo Kế hoạch giảng dạy (mục 13 của báo cáo kiểm thử).

## 4. Ảnh hưởng lên kết quả

| Kết quả | Số sinh viên so được | Đổi |
|---|---:|---|
| Tiến độ đào tạo | 623 | 0; thêm 1 (sinh viên vừa "còn trong lớp") |
| Dự kiến tốt nghiệp | 625 | 0 kết luận. 1 sinh viên `CQ23CT-PM` đổi tiêu chí GDQP từ "chờ" sang "chưa có dữ liệu" do đợt trước tính bằng phiên bản quy tắc cũ (v7, nay v8), minh chứng không đổi |
| Cảnh báo học tập | 2.768 lượt sinh viên – học kỳ | 0 |

Các số ở bảng trên đo trước khi thêm quy tắc khối tốt nghiệp; lúc đó chương trình trong đợt tốt nghiệp mới của K47–K49 thiếu đúng 2 học phần này (ví dụ `CQ23CT-PM` 54 → 52). Xem mục 3.
