# Đánh giá và kế hoạch sửa chức năng Cảnh báo học tập (06/12/2026)

Người dùng được xét: Ban chủ nhiệm Khoa (BCN) và giáo viên chủ nhiệm (GVCN). Họ vào xem sau khi có điểm và liên hệ sinh viên qua Zalo.

## 1. Kết luận

- **Phép tính đúng với dữ liệu.** Các tiêu chí theo Điều 18 khớp dữ liệu nguồn.
- **Có một lỗi nghiêm trọng đang hiển thị trên bản chạy:** 45 sinh viên đang được lưu theo mốc buộc thôi học cũ (3 kỳ), mốc đúng là 2 kỳ.
- **Cách dùng chưa khớp nhu cầu:** quy trình xử lý nhiều bước gần như không ai dùng, còn nhóm quan trọng nhất (cần xét thôi học) lại khó tìm.

## 2. Đã kiểm tra thế nào

Đọc (chỉ đọc) cơ sở dữ liệu đang chạy, kỳ HK2 2025–2026, 623 sinh viên. Tính lại toàn bộ kỳ này trên **bản sao**. Thử phân quyền và dữ liệu nhập sai qua API. Không sửa mã, không ghi vào dữ liệu thật.

| Kiểm tra | Kết quả |
|---|---|
| GPA kỳ, GPA tích lũy so với dữ liệu nguồn | 0 sai lệch |
| GPA kỳ tính lại từ điểm từng môn | 577/577 khớp |
| Ngưỡng GPA kỳ và GPA tích lũy theo năm | 0 sinh viên bị xét sai |
| Tỷ lệ tín chỉ không đạt trên 50% (588 sinh viên) | 0 bỏ sót, 0 báo thừa |
| Tín chỉ nợ | Không ai bị tính cao hơn tổng môn trượt chưa đạt; 141 người được giảm nhờ môn thay thế (phần giảm này chưa tính lại độc lập) |
| Không đăng ký học phần (35) | Đúng, 2 người chỉ có sinh hoạt công dân 0 tín chỉ |
| Sinh viên bị gắn mức đều có hồ sơ | 179/179 nguy cơ cao, 146/146 cần chú ý |
| Tính lại trên bản sao | 622 người được tính lại, không ai đổi mức; chỉ khác mốc chuỗi cảnh báo |
| Phân quyền | GVCN không xem được sinh viên lớp khác, BCN không ghi được hỗ trợ |

Dữ liệu hiện có là dữ liệu giả, nên các kết quả trên chứng minh hệ thống tính nhất quán với dữ liệu, chưa chứng minh dữ liệu giống thực tế.

## 3. Điểm tốt (nên giữ)

1. Tách rõ mức nguy cơ nội bộ và đối chiếu QĐ600, ghi rõ không phải quyết định của Trường.
2. Chuỗi cảnh báo phân biệt “theo quyết định” và “dự kiến”.
3. Thiếu căn cứ thì ghi “chưa đánh giá”, không đoán (vắng thi, môn thay thế).
4. Mỗi kết quả lưu kèm phiên bản chính sách và quy tắc; tính lại không sinh hồ sơ trùng.
5. Cấu hình ngưỡng kiểm tra đầu vào chặt, lưu thành phiên bản mới, tự tính lại, kèm trích Điều 18.
6. Phân quyền theo lớp đúng.
7. Tín hiệu sớm trong kỳ cho biết việc cần làm khi chưa có điểm.
8. GVCN thấy số điện thoại ngay trong danh sách.

## 4. Lỗi sai

| Mã | Mức | Lỗi | Bằng chứng |
|---|---|---|---|
| L1 | Nghiêm trọng | 45 sinh viên lưu theo mốc 3 kỳ. Sau khi tính lại: 28 người “Thuộc diện buộc thôi học, cần xét”, 17 người “Dự kiến” | Quy tắc đổi ngày 28/11 (commit `56c3a7d`), sau lần tính 26/11, nhưng không tăng phiên bản quy tắc (vẫn v27). Thử trên bản sao: lệnh chạy lại mà trang Cấu hình dùng **bỏ qua cả 7 nhóm**. Cập nhật dữ liệu cũng không tính lại vì dữ liệu không đổi |
| L2 | Vừa | Một sự việc hiện thành hai lý do | 98/99 người GPA kỳ dưới ngưỡng quy chế và 93/94 người trượt trên 50% có thêm lý do “theo dõi sớm” cùng chỉ số. Nhóm nguy cơ cao trung bình 5,9 lý do, 108/179 người có từ 6 lý do |
| L3 | Vừa | Người cần xét thôi học bị chìm | Danh sách chỉ ghi chung “Cảnh báo học vụ liên tiếp — ưu tiên hỗ trợ”, không có bộ lọc, Tổng quan không có số đếm. Chỉ lọc được ở Tín hiệu sớm |
| L4 | Nhỏ (tiềm ẩn) | Còn một môn chờ điểm thì không xét tỷ lệ không đạt, kể cả khi phần đã trượt đã quá 50% | `evaluateFailedCreditRatio`. HK2 2025–2026 không ai bị ảnh hưởng; các kỳ cũ có 1–3 người thiếu kết quả mỗi kỳ |
| L5 | Nhỏ | Bấm “Xem DS” từ Tổng quan, tải lại trang thì mất bộ lọc | `openOverviewQueue` không đổi địa chỉ trang |
| L6 | Nhỏ | “Chờ đóng” ở tài khoản GVCN thấy 20 và 21 ở hai nơi | Chưa tìm nguyên nhân |
| L7 | Nhỏ | Hồ sơ của sinh viên đã thôi học (2549A044) vẫn ở trạng thái mở | Đã được ẩn khỏi danh sách và không ghi thêm được, chỉ còn trong dữ liệu |

**Đính chính đánh giá trước:** tôi từng nói không có nút tính lại. Thực ra có: **Đào tạo → Học kỳ → biểu tượng ✓✓** ở dòng học kỳ (chỉ Quản trị). Nút này không có chữ nên rất khó nhận ra. Bạn có thể bấm ở **HK02 2025-2026** để hết lỗi L1 ngay, trước khi sửa mã.

## 5. Còn thiếu

- Danh sách “cần xét thôi học” cho BCN, vì TB 1270 yêu cầu Khoa xử lý theo hạn sau khi có điểm.
- Cách đánh dấu “đã liên hệ” đủ đơn giản, và con số đã liên hệ x/N theo lớp.
- 9/10 lớp (566 sinh viên) chưa có GVCN, trong khi BCN chỉ được xem. Đây là việc phân công, không cần sửa mã.
- Cơ chế tự biết kết quả đang theo quy tắc cũ (gốc của L1).
- Không đăng ký học phần không lý do chưa được tính vào chuỗi cảnh báo dự kiến như TB 1270 nêu (30/35 người).
- Chưa thấy tiêu chí buộc thôi học do quá thời gian đào tạo tối đa.

## 6. Đang thừa

- Quy trình xử lý: hình thức hỗ trợ, trạng thái, hẹn theo dõi, quá hạn, chờ đóng, lịch sử. Toàn hệ thống mới có 5 lần ghi hỗ trợ, đều là thử.
- Lý do lặp (L2) và tin tốt (“Sau hè: GPA tích lũy tăng”) nằm trong cột lý do cảnh báo.
- Các API `academic-warnings/runs*` và `policies` kiểu cũ không giao diện nào gọi; hàm `reconcilePastTermsWithGrades` chỉ còn bài kiểm thử gọi.
- Tỷ lệ gắn mức quá rộng: 325/623 (52%). 59 người “nguy cơ cao” không chạm quy chế, đều có chậm tiến độ ở mức cao.

## 7. Kế hoạch sửa

Mỗi việc làm theo thứ tự: viết bài kiểm thử cho lỗi → sửa → chạy toàn bộ kiểm thử → chạy bản chưa commit cho bạn xem → bạn quyết định commit. Mọi con số được đối chiếu trên bản sao trước.

### Đợt 1 – Đúng số liệu (nên làm ngay)

| Việc | Nội dung | File chính | Đạt khi |
|---|---|---|---|
| 1.1 | Tăng phiên bản quy tắc lên v28; thêm bài kiểm thử chốt kết quả mẫu theo phiên bản, đổi quy tắc mà quên tăng thì kiểm thử hỏng | `academic-warning-qd600-rules.ts`, `tests/` | Nút chạy lại tính lại được kết quả cũ |
| 1.2 | Kết quả kỳ chốt gần nhất khác phiên bản thì cập nhật dữ liệu tự tính lại; trang Cấu hình báo rõ và có nút “Tính lại” | `lib/sync/recalculate.ts`, `EarlyWarningSettingsPage.tsx` | Không còn kết quả lệch phiên bản mà không ai biết |
| 1.3 | Đổi biểu tượng ✓✓ thành nút có chữ | `academics/page.tsx` | Nhìn là hiểu |
| 1.4 | Đã vượt ngưỡng quy chế thì không hiện thêm lý do theo dõi sớm cùng chỉ số (chỉ đổi cách hiển thị, không xóa dữ liệu) | `intervention-cases.ts`, hồ sơ sinh viên | Hết 98 và 93 trường hợp lặp |
| 1.5 | Phần trượt chắc chắn đã quá 50% thì kết luận ngay (đi cùng 1.1) | `academic-warning-capabilities.ts`, `academic-warning-qd600-rules.ts` | Có bài kiểm thử cho trường hợp còn môn chờ điểm |

Sau đợt 1: bạn bấm tính lại HK02 2025-2026 trên bản chạy. Kỳ vọng: không ai đổi mức, 45 người có câu đúng theo mốc 2 kỳ.

### Đợt 2 – Đúng nhu cầu (cần bạn duyệt hướng B)

| Việc | Nội dung | Đạt khi |
|---|---|---|
| 2.1 | Bộ lọc và số đếm “Cần xét thôi học” ở Tổng quan và danh sách, tách “theo quyết định” và “dự kiến” | HK2 2025–2026 ra 28 và 17 |
| 2.2 | Một nút “Đã liên hệ” thay cho trạng thái, biểu mẫu, hẹn theo dõi, tab lịch sử. Lưu người bấm và giờ bấm, hoàn tác được, người chưa liên hệ lên đầu; có điểm kỳ mới thì tính lại từ đầu | GVCN xử lý một sinh viên bằng một lần bấm |
| 2.3 | Bảng theo lớp cho BCN: cần xét thôi học, nguy cơ cao, cần chú ý, đã liên hệ, GVCN; bấm vào ra danh sách | Tải lại trang vẫn giữ bộ lọc (L5) |
| 2.4 | Ngăn chi tiết ngắn lại: số điện thoại, lý do chính, nút ở trên; minh chứng thu gọn; bỏ tin tốt khỏi cột lý do; kỳ chưa có điểm thì chỉ sang Tín hiệu sớm | Xem trên máy tính và điện thoại |
| 2.5 | Dọn: API và hàm không dùng, hồ sơ người đã rời lớp (L7); tìm nguyên nhân L6 nếu số “Chờ đóng” còn lại | Kiểm thử vẫn đạt |

Đợt 2 không đổi cấu trúc cơ sở dữ liệu và giữ nguyên dữ liệu hỗ trợ cũ.

### Đợt 3 – Ngưỡng cảnh báo (cần Khoa quyết)

| Việc | Nội dung | Ảnh hưởng đo được |
|---|---|---|
| 3.1 | Bỏ chậm tiến độ và GPA tích lũy giảm khỏi mức cảnh báo (vẫn xem ở Tiến độ đào tạo) | Đo trên 4 cặp kỳ: tỷ lệ gắn mức 49% → 42%, vẫn bắt được 93% người bị Trường cảnh báo kỳ sau |
| 3.2 | Tính “không đăng ký” (xác nhận 0 tín chỉ, không có quyết định giải thích) vào chuỗi dự kiến theo TB 1270 | Phải đo trên bản sao trước khi áp dụng |
| 3.3 | Quá thời gian đào tạo tối đa | Chỉ làm khi dữ liệu nguồn đủ căn cứ |

## 8. Việc không phải sửa mã

- Phân công GVCN cho 9 lớp.
- Hỏi Phòng Đào tạo cách tính học phần vắng thi khi xét cảnh báo.
- Khoa thống nhất ngưỡng theo dõi sớm trước khi áp dụng.

## 9. Cần bạn quyết

1. Làm đợt 1? (đề xuất: làm ngay)
2. Duyệt hướng B cho đợt 2?
3. Đợt 3: đồng ý 3.1 và 3.2? Ngưỡng GPA theo dõi sớm giữ 2,0?
