# Dồn thao tác đánh giá về tab Cấu hình

Ngày: 2026-11-27. Trạng thái: đã được thay bằng [thiết kế đánh giá tự động](2026-11-27-automatic-evaluation-design.md).

## Mục đích

Người dùng ưu tiên gọn và nhanh. Ba trang xem kết quả (Tổng quan, Cảnh báo học tập, Dự kiến tốt nghiệp) chỉ để xem. Việc tính lại chủ yếu tự động; phần còn lại làm ở Cấu hình.

## Mục tiêu

1. Bỏ sáu nút ở đầu ba trang: Tổng quan "Làm mới", "Xử lý Cảnh báo"; Cảnh báo "Làm mới dữ liệu", "Chạy lại đánh giá / Khởi tạo đánh giá"; Tốt nghiệp "Làm mới dữ liệu", "Chạy đánh giá đợt mới".
2. "Cập nhật dữ liệu" tính dự kiến tốt nghiệp cho mọi nhóm sinh viên ở kỳ hiện tại.
3. Lưu ngưỡng cảnh báo xong thì tính lại được ngay tại chỗ.
4. Cấu hình có tab "Đánh giá" để chạy tay; Ban chủ nhiệm Khoa mở được tab này.

## Không làm

- Không đổi quyền của vai trò nào, không đổi công thức đánh giá.
- Không đổi việc trang Cảnh báo tự đối soát lịch sử khi mở (lỗi S5, còn để ngỏ).
- Không đụng các nút trong trang Tiến độ đào tạo và trang chi tiết chương trình đào tạo.
- Không tự chốt điểm thêm ở đâu.

## Các cách đã xét

| Cách | Nội dung | Đánh đổi |
|---|---|---|
| **1 (đã chọn)** | Tự tính nhiều hơn, phần còn lại dồn về Cấu hình | Phải sửa cả phần tự tính; lượt cập nhật lâu hơn và lưu thêm đợt tốt nghiệp |
| 2 | Chỉ chuyển hai chức năng chạy sang tab "Đánh giá" | Làm nhanh, nhưng vẫn phải nhớ vào bấm sau khi đổi ngưỡng hoặc khi có nhóm, học kỳ mới |

## Thiết kế

### Tab trong Cấu hình

| Tab | Thấy khi có quyền |
|---|---|
| Dữ liệu từ nguồn | `data.sync` |
| Cấu hình cảnh báo | `academic_warning.policy.manage` |
| Đánh giá | `academic_warning.calculate` hoặc `graduation.evaluate` |

- Mục "Cấu hình" trên menu hiện khi có ít nhất một trong bốn quyền trên.
- Chỉ có một tab thì không vẽ thanh tab. Không có tab nào thì báo không có quyền.
- Mở thẳng được một tab bằng `/settings?tab=evaluation`.
- Các tab đã mở vẫn giữ nguyên nội dung, để ngưỡng đang nhập không mất.

### Tab "Đánh giá"

Hai thẻ, mỗi thẻ theo quyền tương ứng:

- **Cảnh báo học tập**: nút "Cập nhật đánh giá cảnh báo", mở hộp thoại hiện có (chọn kỳ, xác nhận chốt điểm).
- **Dự kiến tốt nghiệp**: nút "Cập nhật dự kiến tốt nghiệp", mở hộp thoại hiện có (chọn nhóm và kỳ), mặc định nhóm đầu tiên.

Chạy xong thì thẻ hiện liên kết sang trang xem kết quả. Hộp thoại cảnh báo được tách khỏi trang Cảnh báo thành thành phần riêng.

### Sau khi lưu ngưỡng

Dưới thông báo "Đã lưu phiên bản N" có nút **"Tính lại cảnh báo"** (khi có quyền `academic_warning.calculate`). Nút mở hộp thoại cảnh báo, chọn sẵn học kỳ chính đã chốt điểm gần nhất, không phải kỳ hiện tại. Các kỳ cũ hơn giữ kết quả đã lưu; muốn tính lại thì chọn kỳ trong hộp thoại.

### Tự tính sau "Cập nhật dữ liệu"

- Vẫn chỉ tính lại khi lượt cập nhật có thay đổi.
- Phạm vi tốt nghiệp đã có đợt ở kỳ hiện tại: chạy lại như hiện nay, lỗi vẫn được báo.
- Nhóm chưa có đợt ở kỳ hiện tại: kiểm tra dữ liệu trước; chạy được thì tạo đợt, chưa chạy được thì bỏ qua và không coi là lỗi của lượt cập nhật.
- Cảnh báo và tiến độ giữ nguyên cách tính hiện nay.

### Trang xem kết quả

- Lỗi tải dữ liệu phải luôn có nút "Thử lại" (trang Cảnh báo hiện chưa có).
- Chỗ trống "chưa có đợt đánh giá" có liên kết "Mở tab Đánh giá" cho người có quyền chạy; người khác chỉ thấy câu thông báo.
- Câu chữ đang nhắc tên nút cũ được sửa theo (trang Tốt nghiệp, thông báo lưu ngưỡng, dòng "chỉ cập nhật khi chạy lại").

## Kiểm thử

- Backend: chọn đúng phạm vi tốt nghiệp để chạy (đã có đợt, nhóm mới chạy được, nhóm mới chưa chạy được, nhóm hết sinh viên).
- Frontend: tab theo từng bộ quyền; học kỳ chọn sẵn sau khi lưu ngưỡng.
- Chạy toàn bộ test, typecheck, lint; xem trên bản sao dữ liệu với bốn vai thử.

## Để người làm quyết định

Tên tệp, cách chia thành phần giao diện, câu chữ phụ trong hai thẻ.
