# Thiết kế: Dòng thời gian học vụ dùng chung cho SEWS

**Ngày:** 26/11/2026. **Trạng thái:** đã duyệt; đợt 0 đã triển khai và kiểm lại (báo cáo kiểm thử mục 10).
Căn cứ: [phân tích quy chế](../../PHAN_TICH_QUY_CHE_VA_DE_XUAT_SUA_2026-11-26.md), [báo cáo kiểm thử](../../reports/KET_QUA_KIEM_THU_2026-11-26.md) (mã lỗi E01–E29).
Dấu **(đề xuất)** là chỗ người thiết kế tự quyết, bạn sửa được.

## 1. Mục đích

SEWS cảnh báo sớm sinh viên có nguy cơ bị cảnh báo học tập. Dữ liệu học vụ chỉ đến từ Trường (hiện là bộ giả lập Apidog). Người dùng cần: một nút cập nhật dữ liệu, xem lại học kỳ các năm cũ, ba chức năng nói cùng một điều theo quy chế Đại học Đà Lạt.

**Mục tiêu**
- Một cách hiểu duy nhất về học kỳ, kỳ hè, lần học, quyết định và chuỗi cảnh báo.
- Cập nhật dữ liệu không làm mất dữ liệu do hệ thống tạo ra.
- Không có đường nào cho người dùng thêm, sửa, xoá dữ liệu của Trường.

**Không làm:** mô hình học máy (giai đoạn NCKH); tự tính lại GPA; tự ra quyết định cảnh báo hay thôi học; điểm rèn luyện làm tiêu chí cảnh báo.

**Coi là thất bại nếu:** một lần cập nhật làm mất hồ sơ hỗ trợ hoặc phân công; số "chưa đánh giá" hiện thành 0; kết quả dự kiến bị trình bày như quyết định.

## 2. Phương án đã chọn

| Phương án | Đánh đổi |
|---|---|
| A. Vá từng lỗi | Nhanh, nhưng mỗi màn hình vẫn tự chọn kỳ nên mâu thuẫn tái diễn |
| **B. Dòng thời gian dùng chung — đã duyệt 26/11** | Tốn công đầu; giữ bộ tính đã kiểm đúng, chỉ gom phần đọc theo kỳ |
| C. Viết lại kèm học máy | Quá lớn cho giai đoạn này |

## 3. Ràng buộc

- Giữ Next.js, Prisma, PostgreSQL hiện có; đọc hướng dẫn Next.js kèm package trước khi viết mã (`AGENTS.md`).
- Bộ tính tiêu chí Điều 18 đã khớp khi tính lại 623 kết quả: **không đổi ngưỡng**.
- Đợt đánh giá đã lưu không bị sửa; tính lại luôn tạo đợt mới.
- **Điều kiện trước khi code:** thư mục chính đang có 41 tệp sửa và nhiều tệp mới chưa commit. Bản sửa phải dựa trên các thay đổi đó, nên cần được commit trước.

## 4. Dòng thời gian học vụ

Một mô-đun ở backend, `lib/academic-timeline/`, **tính khi đọc, không lưu bảng mới (đề xuất)** để luôn khớp dữ liệu vừa cập nhật. Đọc theo lô cho danh sách.

```text
buildTimelines(studentIds, { upToTermId? }) → Timeline[]

Timeline
 └ terms[]  (xếp theo thời gian)
     term        năm, mã, là kỳ hè?, kỳ chính neo (với kỳ hè)
     state       đã chốt | đang học | chưa có dữ liệu
     summary     GPA kỳ, GPA tích lũy, TC đăng ký/đạt  — giữ nguyên số của Trường
     yearLevel   từ TC tích lũy (Đ15.7); kỳ chính tính cả kỳ hè liền sau (Đ15.8), ghi "sau hè"
     attempts[]  mọi lần học: điểm, ký hiệu, đạt | không đạt | chờ | chưa rõ, lần thứ mấy
     events[]    quyết định đã phân loại
     warning     quyết định chính thức · kết quả hệ thống tính (đợt nào)
 └ sequence   chuỗi cảnh báo (mục 4.2)
```

Mỗi phần có một việc: **bộ phân loại quyết định**, **bộ dựng kỳ**, **bộ đếm chuỗi**. Ba chức năng và màn lịch sử chỉ đọc kết quả của chúng.

### 4.1. Một bộ phân loại quyết định

Mở rộng `standingDecisionEffect` (đang đọc đúng `FullText`) và dùng nó ở mọi nơi, kể cả khi nạp dữ liệu. Loại: cảnh báo, cứu xét, nghỉ tạm thời, học lại, thôi học, chuyển trường đến/đi, chuyển lớp, chuyển ngành, trúng tuyển, kỷ luật, đã xoá/thu hồi, khác. Cờ `is_academic_warning` đặt theo bộ này; điền lại cho dữ liệu cũ (sửa E29). Giữ xác minh thủ công đang lưu trong quyết định.

### 4.2. Chuỗi cảnh báo (đã duyệt)

- Chỉ kỳ chính. Cứu xét không tính thêm lần; quyết định đã xoá/thu hồi không tính.
- Kỳ đã ban hành (có ít nhất một quyết định cảnh báo, không phải cứu xét, cho kỳ đó): theo quyết định.
- Kỳ chính đã chốt điểm gần nhất, chưa ban hành: cộng 1 **dự kiến** nếu chạm tiêu chí Điều 18.
- Thiếu căn cứ: "chưa đủ căn cứ", không phải 0.
- Kết quả: `{ official, provisional, level, terms[] }`. Mức: 2 → cần chú ý; từ 3 (tính cả dự kiến) → **nguy cơ buộc thôi học**. Đợt HK2 2024–2025 dùng mốc 2 theo TB1270, như mã hiện có.
- Hiển thị: "2 lần theo quyết định + 1 dự kiến".
- Kỳ nghỉ được duyệt: chuỗi bỏ qua kỳ nghỉ và nối tiếp. Cứu xét: giữ số lần, gắn nhãn "đã cứu xét" (mục 10, câu 2 và 3).
- Kỳ chưa ban hành mà hệ thống tính không chạm tiêu chí: chuỗi hiện tại 0, vẫn hiện số lần theo quyết định. Còn kỳ chưa ban hành xen giữa thì không nối, ghi "chưa đủ căn cứ".

## 5. Cập nhật dữ liệu

Thay lệnh nạp xoá trắng hiện tại bằng đồng bộ theo phần thay đổi.

```text
Bấm Cập nhật
 1 Khoá: mỗi lúc một lượt
 2 Lấy đủ 6 nguồn cho mọi lớp đã khai báo
 3 Kiểm tra: đúng cấu trúc; số dòng mỗi nguồn không giảm quá 5% (đề xuất) — nếu giảm thì dừng, quản trị xem và xác nhận
 4 So khoá tự nhiên → thêm / đổi / không còn ở nguồn
 5 Áp dụng trong một giao dịch, giữ nguyên định danh nội bộ
 6 Tính lại: tình trạng rời lớp, nghỉ học → tiến độ → cảnh báo (đợt mới khi đầu vào đổi) → hồ sơ hỗ trợ → tốt nghiệp kỳ hiện tại
 7 Ghi lịch sử lượt cập nhật
```

| Dữ liệu | Khoá tự nhiên |
|---|---|
| Sinh viên · lớp · học phần · CTĐT | mã số / mã |
| Học phần của CTĐT | CTĐT + học phần |
| Lượt học và điểm | sinh viên + kỳ + mã chương trình học + mã học phần lớp + mã lịch (giữ cách dựng khoá hiện có) |
| Tổng kết kỳ · tích lũy | sinh viên + chương trình (+ kỳ) |
| Rèn luyện | sinh viên + kỳ |
| Quyết định | sinh viên + số quyết định |
| Miễn giảm | mã đối tượng của nguồn |

- **Không bao giờ chạm:** tài khoản, vai trò, phân công cố vấn, ngưỡng và chính sách, quy tắc tốt nghiệp, kế hoạch đã khoá, đợt đánh giá đã lưu, hồ sơ và nhật ký hỗ trợ, khóa học thực tế đã cấu hình, xác minh quyết định thủ công.
- **Không còn ở nguồn (đề xuất):** bảng có `deleted_at` thì đánh dấu; lượt học, tổng kết, rèn luyện, học phần của CTĐT thì xoá và lưu bản trước khi xoá trong lịch sử.
- **Lỗi:** bước 1–5 lỗi thì dữ liệu không đổi. Bước 6 lỗi thì dữ liệu đã cập nhật, lượt ghi "tính lại chưa xong" và có nút chạy lại; các trang cảnh báo điều đó.
- **Chạy:** tác vụ nền trong backend, giao diện hỏi tiến độ; lượt dở do khởi động lại được đánh dấu thất bại **(đề xuất)**.
- **Lưu:** bảng `sync_runs` (ai, lúc nào, trạng thái, số thêm/đổi/bỏ, lỗi) và `sync_changes` (bản ghi trước/sau).
- **Quyền:** mới, `data.sync`, chỉ quản trị.
- **Khoá API:** chỉ đọc từ biến môi trường. Bỏ việc tự dò khoá trên trang tài liệu công khai. Khoá đã công khai cần chủ dịch vụ đổi (AT01).
- **Danh sách lớp:** chuyển khỏi mã nguồn thành cấu hình của quản trị, để thêm khóa mới.
- **Đúng theo nguồn (đã chốt 26/11):** dữ liệu học vụ trong CSDL đúng như nguồn Apidog (tài liệu `docs/Portal Online DLU Proxy.md`), không lưu thêm dữ liệu nào khác — kể cả học phần CTĐT từng bổ sung bằng tay hoặc suy ra từ chương trình gốc. Quy định về CTĐT trong `docs/` được áp dụng bằng quy tắc khi đọc, không ghi thành dữ liệu.
- **Khối tốt nghiệp (đã chốt 26/11):** `20CT4201D` (8 TC) và `20CT4202D` (10 TC), học kỳ 9, bổ sung khi đọc chương trình CNTT `CQ22CT`–`CQ25CT` mà nguồn không liệt kê (`program-curriculum.ts`, `loadGraduationBlockRows`).
- **Kế hoạch chuyên ngành (đã chốt 26/11):** cập nhật không ẩn chương trình đang có kế hoạch đào tạo; chuyên ngành K48 mà nguồn không liệt kê học phần được bù học kỳ 6 theo Kế hoạch giảng dạy 2026–2027 khi đọc (`loadSpecializationRows`).
- **Giao diện:** nút ở trang Cấu hình, trang lịch sử cập nhật, dòng "Dữ liệu cập nhật lúc …" trên mọi trang.

## 6. Chỉ đọc dữ liệu của Trường

Bỏ nút và API ghi cho: sinh viên, điểm, quyết định, miễn giảm, nhập tệp; năm học, học kỳ, lớp, khóa, học phần, CTĐT **(đề xuất, câu 4 mục 10)**. Bỏ các quyền tương ứng khỏi vai trò.

Giữ phần của hệ thống: tài khoản, phân quyền, phân công cố vấn, ngưỡng cảnh báo, hỗ trợ sinh viên, chạy đợt đánh giá, kế hoạch đào tạo, xác minh quyết định.

## 7. Giao diện

**Bộ chọn kỳ dùng chung** (năm học, học kỳ gồm kỳ hè), nằm trên địa chỉ trang, áp dụng cho Tổng quan, Tiến độ, Cảnh báo, Tốt nghiệp.

| Tình huống | Hiển thị |
|---|---|
| Kỳ chưa đánh giá | "Chưa đánh giá", không số 0 |
| Chưa có đợt tốt nghiệp cho kỳ | "Chưa có đợt", không lấy số khác thay |
| Chọn kỳ hè | Số liệu mô tả kỳ hè; phần cảnh báo, tốt nghiệp ghi "xét theo kỳ chính …" kèm liên kết |
| Kỳ tương lai | Không liệt kê |
| Lỗi tải | Báo lỗi và nút thử lại, không hiện 0 |

Tiến độ theo kỳ cũ dùng khả năng tính "đến hết kỳ" đã có. Tốt nghiệp kỳ cũ không tự tính hồi tố **(đề xuất)**.

**Hồ sơ sinh viên, thẻ Bảng điểm**

```text
[ Theo học kỳ đã học ]  [ Theo chương trình đào tạo ]

▾ 2025–2026 · HK2   GPA kỳ · TC đăng ký/đạt · Năm 2   Cảnh báo: dự kiến
    mã · tên · TC · điểm · ký hiệu · kết quả · lần học thứ 2
    Quyết định trong kỳ
  └ Kỳ hè   GPA hè · TC đạt/đăng ký · "Sau hè: TC tích lũy, nợ còn lại"
▸ 2025–2026 · HK1   …
```

Vắng thi hiện "Vắng thi — Trường ghi không đạt". Đầu hồ sơ hiện chuỗi cảnh báo.

## 8. Cảnh báo sớm và tốt nghiệp

**Tín hiệu trong kỳ đang học** (tách khỏi kết quả kỳ đã kết thúc, luôn ghi "theo dữ liệu cập nhật lúc …"):
- Chưa ghi nhận đăng ký, không có quyết định nghỉ.
- Đăng ký dưới 15 hoặc trên 25 TC ở kỳ chính, trừ kỳ cuối khóa; hè trên 12 TC (16 nếu chỉ học lại, cải thiện).
- Còn môn nợ chưa đăng ký lại.
- "Không đạt thêm X TC thì vượt 50% / 24 TC nợ".
- Hết hạn nghỉ theo `FullText` mà chưa có quyết định học lại; không đọc được hạn thì ghi "cần kiểm tra".

**Tốt nghiệp bổ sung:** điều kiện làm đồ án (Đ12.3a); hạng dự kiến và giảm hạng khi học lại quá 5% hoặc bị kỷ luật (Đ17.3); hạn học tối đa (hiện chỉ có xác minh tay) và 3 năm bổ sung (Đ17.4). Điều kiện không có dữ liệu ghi "xét ngoài hệ thống" hoặc "chưa có căn cứ".

## 9. Các đợt, mỗi đợt một kế hoạch triển khai riêng

| Đợt | Nội dung | Xong khi |
|---|---|---|
| 0 | E01, E02, E03, E06; chọn kỳ hè hiện giải thích thay vì lỗi; E29 gồm bộ phân loại (4.1) và cách đếm (4.2), hiện ở hồ sơ sinh viên | Mỗi lỗi có test tái hiện chuyển đạt; 169 quyết định được đánh dấu, 2 dòng chỉ cứu xét không đánh dấu; 30 hồ sơ nêu ở E29 hiện ít nhất 2 lần theo quyết định |
| 1 | Chỉ đọc (E04), đồng bộ, lịch sử cập nhật | Chạy hai lần liên tiếp: lần hai 0 thay đổi; mã băm bảng của hệ thống không đổi; ngắt nguồn giữa chừng: dữ liệu không đổi |
| 2 | Dòng thời gian, bộ chọn kỳ, bảng điểm theo kỳ (E08–E10, E15) | Ba chức năng khớp nhau ở cùng kỳ; hồ sơ thử hè hiện đủ 6 lượt kèm kỳ |
| 3 | Danh sách nguy cơ theo chuỗi, tín hiệu trong kỳ, E05 | Mỗi quy tắc có ca biên; danh sách nguy cơ đối chiếu được với truy vấn độc lập |
| 4 | Tốt nghiệp bổ sung và lỗi còn lại | Ca biên đạt; kiểm lại giao diện theo kế hoạch 26/11 |

**Kiểm thử chung:** trước đợt 2, chụp kết quả cảnh báo, tiến độ, tốt nghiệp của toàn bộ sinh viên trên bản sao dữ liệu; sau mỗi đợt so lại, mọi chênh lệch phải giải thích bằng một quy tắc trong tài liệu này.

## 10. Cần bạn quyết

Đã chốt ở đợt 0 (câu 2 và 3 theo đề xuất):
1. **Commit các thay đổi đang dở ở thư mục chính** (mục 3).
2. Kỳ nghỉ được duyệt nằm giữa hai kỳ cảnh báo: chuỗi **bỏ qua kỳ nghỉ và nối tiếp** (đề xuất) hay bắt đầu lại?
3. Có cứu xét: chuỗi **giữ nguyên, gắn nhãn "đã cứu xét"** (đề xuất) hay đặt lại?

Đã chốt trước đợt 1:

4. Trang Đào tạo chuyển hẳn sang chỉ đọc: **có**; kế hoạch đào tạo vẫn do hệ thống quản lý.

Cần trước đợt 3:

5. Hồ sơ hỗ trợ khi về mức bình thường: nhóm **"Chờ đóng"** (đề xuất) hay tự đóng?
