# Hộp thoại cập nhật dự kiến tốt nghiệp — thiết kế đã duyệt (27/11/2026)

## Mục đích

Người dùng cập nhật dự kiến tốt nghiệp của một nhóm sinh viên mà không thể chọn nhầm. Hộp thoại cũ cho ghép khóa và CTĐT tùy ý (44 tổ hợp, chỉ 7 có sinh viên), có ô "Đối tượng sinh viên" không đổi kết quả, và nút "Xác nhận chạy" lần đầu chỉ kiểm tra.

## Mục tiêu

- Chỉ chọn được **nhóm có thật** (khóa và CTĐT có sinh viên đang theo học ở học kỳ chọn), trong phạm vi quyền của người dùng.
- Một lựa chọn học kỳ, mặc định kỳ hiện tại, không có kỳ chưa tới.
- Kiểm tra tự chạy; một nút "Chạy cho N sinh viên".
- Máy chủ chặn đợt không có sinh viên.

## Không làm

- Không đổi cách tính kết quả của sinh viên.
- Không đổi hay xóa đợt đã lưu; API vẫn nhận `targetType` như trước.

## Cách đã cân nhắc

| Cách | Đánh đổi |
|---|---|
| **1. Chọn một nhóm có thật (đã chọn)** | Thêm một API nhỏ liệt kê nhóm |
| 2. Giữ bốn ô, lọc CTĐT theo khóa | Người dùng vẫn phải tự ghép |
| 3. Bỏ hộp thoại, nút "Cập nhật" trên từng thẻ | Khó chạy cho kỳ cũ hoặc nhóm chưa có thẻ |

## Thiết kế

```
Cập nhật dự kiến tốt nghiệp                              ✕
Nhóm sinh viên
[ K46 · Kỹ thuật phần mềm (CQ22CT-PM) · 84 sinh viên  ▾ ]
Tính đến học kỳ
[ HK01 2026-2027 (kỳ hiện tại)                         ▾ ]
✓ Sẵn sàng. (lưu ý, nếu có)
                          [ Hủy ]  [ Chạy cho 84 sinh viên ]
```

- `GET /api/v1/graduation-evaluations/groups?assessmentAcademicTermId=…`, quyền `graduation.evaluate`, lọc theo phạm vi dữ liệu.
- Danh sách nhóm dùng cùng điều kiện sinh viên với bước kiểm tra trước.
- Kiểm tra trước trả `NO_STUDENTS` khi nhóm rỗng. Bước tính lại sau cập nhật dữ liệu bỏ qua nhóm không còn sinh viên, không báo lỗi.
- Nhóm đang xem trên trang được chọn sẵn.
- Tên nhóm: tên CTĐT; nếu nguồn chỉ ghi mã thì suy từ đuôi `-PM`, `-MMT`, `-KHDL`, mã chung ghi "Chưa chia chuyên ngành".
