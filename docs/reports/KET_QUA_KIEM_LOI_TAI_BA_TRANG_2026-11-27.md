# Kiểm báo lỗi khi tải dữ liệu thất bại: Đào tạo, Cảnh báo học tập, Cấu hình (27/11/2026)

Phạm vi: ba trang chưa kiểm ở [đợt sửa lỗi tải](KET_QUA_SUA_LOI_TAI_2026-11-27.md).

Trạng thái: **đã sửa cả 10 lỗi**, đưa lên bản đang chạy ngày 27/11 (`9e352bf`). Sau khi đưa lên mới kiểm không đăng nhập (máy chủ phản hồi, chặn truy cập chưa đăng nhập, mã giao diện mới được phục vụ).

Cách kiểm: dùng trình duyệt trên bản sao CSDL (mã `5884000`, tài khoản quản trị), chặn từng yêu cầu cho trả lỗi 500 hoặc cắt kết nối, xem màn hình, bỏ chặn rồi thử lại. Bản sao đã xoá sau khi kiểm; không ghi gì vào CSDL gốc.

## Lỗi tìm thấy (trước khi sửa)

| Mức | Trang | Khi tải lỗi | Đáng lẽ |
|---|---|---|---|
| Cao | Đào tạo, hộp tạo kế hoạch | Đổi chương trình đào tạo mà học phần tải lỗi: vẫn giữ danh sách của chương trình cũ, không báo gì. Bấm lưu vẫn "Đã tạo kế hoạch đào tạo thành công"; bản nháp trên bản sao có 1/9 học phần không thuộc chương trình đã chọn | Báo lỗi, bỏ danh sách cũ, không cho lưu |
| Cao | Đào tạo, xem kế hoạch | Hộp chi tiết hiện nội dung của kế hoạch xem trước đó. Lỗi máy chủ có hộp thoại báo; mất mạng thì không báo gì | Không hiện kế hoạch khác; báo lỗi và cho thử lại |
| Cao | Đào tạo, tab Học kỳ | Đổi năm học: bảng vẫn là học kỳ của năm trước, dưới tên năm mới | Bỏ bảng cũ |
| Vừa | Đào tạo, hộp tạo kế hoạch | Mở hộp khi tải lỗi: ghi "CTĐT chưa có học phần nào" | Ghi chưa tải được |
| Vừa | Đào tạo, tab Học kỳ | Thử lại tải được rồi mà thông báo lỗi vẫn còn, sang tab khác cũng còn | Tắt thông báo |
| Vừa | Đào tạo, các tab danh mục | Bảng trống ghi "(0)", "Tổng cộng: 0 học phần" bên dưới thông báo lỗi | Không đếm là 0 |
| Vừa | Cấu hình, thay đổi của một lượt cập nhật | Không có nút thử lại. Mạng có lại, hoặc bấm lại đúng lượt đó, vẫn lỗi | Có "Thử lại" |
| Nhẹ | Cảnh báo, mở hồ sơ can thiệp | Chỉ có nút "Đóng", không có thử lại | Có "Thử lại" |
| Nhẹ | Cảnh báo, đổi kỳ thống kê | Số liệu kỳ trước vẫn hiện (nhãn "Kỳ đánh giá" ghi đúng kỳ cũ) trong khi ô chọn ghi kỳ mới; có thông báo và "Thử lại" | Bỏ số cũ, như ở Tổng quan |
| Nhẹ | Cảnh báo, lần tải đầu | Câu lỗi chung, không nêu lý do máy chủ trả về | Nêu lý do |

Theo đọc mã, chưa thử: bản nháp sai học phần sẽ bị chặn ở bước khoá kế hoạch; máy chủ không kiểm tra điều này lúc lưu. Nút chốt điểm trên bảng học kỳ cũ sẽ bị máy chủ từ chối vì học kỳ không thuộc năm đang chọn (câu trả lời bằng tiếng Anh).

## Đạt

- Cảnh báo: danh sách "Cần can thiệp" và "Lịch sử can thiệp", phần tổng hợp công việc can thiệp, quyết định học vụ và kết quả cảnh báo chính thức trong hồ sơ đều có thông báo và nút "Thử lại". Đã bấm thử lại ở tổng quan, tổng hợp và lịch sử: tải lại được.
- Cấu hình: lịch sử cập nhật và ngưỡng cảnh báo có thông báo và "Thử tải lại" chạy được; hai nút cập nhật bị khoá khi chưa tải được lịch sử.
- Trang chi tiết chương trình đào tạo: thông báo và "Thử lại" chạy được.

## Đã sửa

Kiểm lại cùng cách trên một bản sao mới (mã đã sửa), bản sao đã xoá sau khi kiểm.

| Lỗi (theo thứ tự bảng trên) | Sau khi sửa | Kết quả kiểm |
|---|---|---|
| Đổi chương trình, học phần tải lỗi | Bỏ danh sách cũ, báo lỗi kèm "Thử lại", khoá nút lưu | Đạt: gửi thử biểu mẫu không tạo yêu cầu lưu; thử lại tải được danh sách mới; câu trả lời đến muộn của lựa chọn trước không ghi đè |
| Xem kế hoạch tải lỗi | Không hiện kế hoạch khác; nêu lý do và cho thử lại | Đạt với lỗi 500 và mất mạng |
| Đổi năm học, học kỳ tải lỗi | Bỏ bảng của năm trước, ghi chưa tải được | Đạt: thử lại hiện đúng năm đã chọn |
| Mở hộp tạo kế hoạch khi tải lỗi | Ghi chưa tải được, cho thử lại | Đạt: thử lại vẫn tích sẵn học phần học kỳ 1 |
| Thông báo lỗi học kỳ không tắt | Tắt khi tải được; thông báo chỉ theo tab đang xem | Đạt. Ô học kỳ trong hộp tạo kế hoạch cũng có "Thử lại" |
| Tab danh mục ghi "(0)" | Thay bảng bằng câu chưa tải được; khoá "Tạo Kế hoạch mới" khi thiếu danh mục cần dùng; cột khóa của lớp ghi "Chưa tải được" | Đạt ở cả 7 tab; "Thử lại" tải lại được |
| Thay đổi của lượt cập nhật | Có "Thử lại" | Đạt |
| Hồ sơ can thiệp | Có "Thử lại" | Đạt |
| Đổi kỳ thống kê | Ẩn số liệu kỳ trước, ghi "Chưa tải được kỳ đã chọn" | Đạt: thử lại hiện đúng kỳ đã chọn |
| Lần tải đầu | Nêu lý do máy chủ trả về | Đạt |

Kiểm tự động: frontend 138/138 (thêm 11 test); typecheck đạt; lint 0 lỗi; build đạt. Mã backend không đổi.

## Sửa thêm ở máy chủ: học phần ngoài chương trình

Trạng thái: sửa sau, đưa lên bản đang chạy ngày 27/11 (`30ca1f2`). Sau khi đưa lên mới kiểm không đăng nhập (máy chủ phản hồi, chặn yêu cầu lưu khi chưa đăng nhập, mã máy chủ mới đã được build).

Trước đó máy chủ chỉ kiểm học phần có trong danh mục chung khi lưu kế hoạch. Nay:

- Tạo kế hoạch mới: mọi học phần phải nằm trong chương trình đã chọn (tính cả học phần chương trình đào tạo và kế hoạch giảng dạy bổ sung, giống bước khoá kế hoạch). Sai thì từ chối, nêu mã học phần, không ghi gì.
- Sửa bản nháp (chỉ qua API): không thêm được học phần ngoài chương trình; học phần bản nháp đang có thì giữ được.
- Tạo phiên bản mới: sao chép được cả học phần mà chương trình không còn ghi.

Kiểm trên bản sao CSDL (đã xoá sau khi kiểm): 57 kế hoạch đang lưu đều nằm trong chương trình của mình; tạo và sửa sai bị từ chối (422), không ghi gì; tạo kế hoạch đúng, sửa đúng và tạo phiên bản mới cho 2 kế hoạch đã khoá của chuyên ngành K48 đều được. Kiểm tự động: backend 573 đạt, 1 bỏ qua (thêm 5 test); typecheck đạt; lint 0 lỗi; build đạt.

## Sửa thêm: hộp tạo kế hoạch thiếu học phần quy định bổ sung

Trạng thái: sửa trên cùng nhánh, đưa lên bản đang chạy ngày 27/11 (`1eefad6`). Sau khi đưa lên mới kiểm không đăng nhập (máy chủ phản hồi, chặn truy cập chưa đăng nhập, mã mới đã được build và phục vụ).

Lỗi (tái hiện trên bản sao CSDL): hộp chỉ liệt kê học phần nguồn ghi cho chương trình, trong khi bước khoá còn đòi học phần chương trình đào tạo và kế hoạch giảng dạy bổ sung. 9 trong 11 chương trình bị thiếu; ba chuyên ngành K48 (CQ24CT-KHDL, -MMT, -PM) hộp ghi "CTĐT chưa có học phần nào". Kế hoạch học kỳ 9 của CQ23CT và học kỳ 6 của CQ24CT-MMT lập từ hộp không khoá được vì thiếu học phần bắt buộc.

Nay hộp liệt kê cả các học phần đó, gắn nhãn "Theo quy định". Danh sách học phần của chương trình ở chỗ khác vẫn đúng như nguồn; CSDL không thêm dòng nào.

Kiểm trên bản sao: CQ24CT-MMT hiện 9 học phần, CQ23CT thêm 2 học phần học kỳ 9; chọn trên giao diện, lưu và khoá được cả hai. Kiểm tự động: backend 575 đạt, 1 bỏ qua (thêm 2 test); frontend 139/139 (thêm 1 test); typecheck đạt; lint 0 lỗi; build đạt.

## Còn lại

- Hồ sơ can thiệp tải lỗi vẫn ghi câu chung, không nêu lý do máy chủ trả về.
- Ô "Học kỳ lộ trình" trong hộp tạo kế hoạch ghi "(1 - 8)" nhưng nhận cả học kỳ 9.

## Chưa kiểm

- Vai trò khác ngoài quản trị.
- Lỗi khi thực hiện thao tác (lưu, khoá, lưu trữ kế hoạch, chốt điểm, xuất tệp).
- Hộp danh sách sinh viên theo mức cảnh báo, lịch sử chuỗi cảnh báo và phần đối chiếu dữ liệu trong hồ sơ.
