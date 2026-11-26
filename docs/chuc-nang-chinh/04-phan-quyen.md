# Chức năng Phân quyền

Tài liệu dành cho người mới tìm hiểu hệ thống và người chuẩn bị trình bày, bảo vệ đồ án. Nội dung được đối chiếu với mã nguồn ngày 18/10/2026. Các tình huống là ví dụ giả định; quyền thực tế phụ thuộc cấu hình đang lưu trên máy chủ.

## 1. Tổng quan

### Chức năng này giải quyết vấn đề gì?

Trong hệ thống có nhiều người cùng làm việc nhưng trách nhiệm khác nhau. Cố vấn cần theo dõi lớp phụ trách; ban chủ nhiệm khoa cần tổng hợp tình hình trong khoa; người quản trị cần quản lý tài khoản và quyền truy cập.

Nếu ai đăng nhập cũng có thể xem mọi hồ sơ, sửa mọi cấu hình hoặc thay quyền của người khác thì thông tin sinh viên có thể bị sử dụng sai và kết quả xử lý khó kiểm soát.

Chức năng **Phân quyền** trả lời ba câu hỏi:

1. **Người đang sử dụng là ai?** Xác định bằng tài khoản đăng nhập.
2. **Người đó được làm gì?** Chẳng hạn xem hồ sơ, tạo đợt đánh giá hoặc ghi nhận hỗ trợ.
3. **Người đó được làm việc với dữ liệu nào?** Chẳng hạn sinh viên lớp phụ trách, sinh viên trong khoa hoặc toàn hệ thống.

Phân quyền là chức năng hỗ trợ cho ba nghiệp vụ chính: Tiến độ đào tạo, Dự kiến tốt nghiệp và Cảnh báo học tập. Nó không thay đổi điểm hay kết quả học tập do Trường cung cấp; nó kiểm soát ai được truy cập và thực hiện thao tác với những dữ liệu đó.

### Một số từ cần biết

| Từ ngữ | Cách hiểu đơn giản |
|---|---|
| Tài khoản | Thông tin đăng nhập của một người dùng. |
| Vai trò | Nhóm trách nhiệm, ví dụ quản trị, ban chủ nhiệm khoa, cố vấn học tập. |
| Quyền thao tác | Một việc được phép làm, ví dụ xem bảng điểm hoặc xuất báo cáo. |
| Phạm vi dữ liệu | Giới hạn dữ liệu người dùng được làm việc, ví dụ một lớp hoặc một khoa. |
| Phân công cố vấn | Gắn một tài khoản với lớp và học kỳ phụ trách. |
| Xác thực | Kiểm tra người dùng đã đăng nhập hợp lệ hay chưa. |
| Phân quyền | Kiểm tra người đã đăng nhập có được thực hiện yêu cầu cụ thể hay không. |

Ví dụ: một cố vấn có quyền xem bảng điểm nhưng chỉ phụ trách lớp A. Quyền xem bảng điểm không tự cho phép người đó xem bảng điểm của lớp B.

## 2. Quản lý tài khoản

### 2.1. Những việc hiện có

Trong trang Phân quyền, mục **Tài khoản người dùng** phục vụ xem danh sách, tạo tài khoản và cập nhật thông tin tài khoản theo quyền được cấp.

| Thông tin/thao tác | Ý nghĩa |
|---|---|
| Tên đăng nhập | Dùng để nhận diện tài khoản khi đăng nhập. |
| Họ tên, email | Thông tin người dùng để quản lý và liên hệ. |
| Mật khẩu | Dùng để xác thực đăng nhập; máy chủ lưu giá trị đã băm, không lưu mật khẩu ở dạng đọc trực tiếp. |
| Trạng thái hoạt động | Tài khoản đang được phép sử dụng hay bị ngừng hoạt động. |
| Vai trò được giao | Xác định các nhóm quyền và phạm vi có thể áp dụng. |

Khi tạo hoặc đặt lại mật khẩu qua phần quản lý này, mã nguồn kiểm tra độ dài tối thiểu 8 ký tự. Việc tài khoản được tạo thành công không tự bảo đảm người đó đã có đầy đủ quyền hoặc đã được phân công lớp.

### 2.2. Quy trình tạo tài khoản

Giao diện tạo tài khoản hướng dẫn qua các bước **Tài khoản → Vai trò → Phạm vi → Xác nhận**:

1. Nhập thông tin người dùng và mật khẩu.
2. Chọn vai trò đang được hệ thống cung cấp.
3. Xem phạm vi tương ứng; với cố vấn có thể chọn phân công lớp và học kỳ ngay nếu có quyền thực hiện.
4. Kiểm tra lại thông tin rồi tạo tài khoản.
5. Kiểm tra kết quả phân công nếu có yêu cầu phân công ngay.

Bước tạo tài khoản và bước phân công lớp là hai yêu cầu riêng trong mã nguồn. Nếu tạo tài khoản thành công nhưng phân công chưa thành công, tài khoản vẫn có thể đã tồn tại; cần xử lý phần phân công còn thiếu, không tạo lại tài khoản một cách máy móc.

Không nên hiểu bước “Phạm vi” là người dùng được tự chọn xem mọi dữ liệu. Phạm vi thực tế còn phụ thuộc vai trò, thông tin khoa và phân công lớp đang được máy chủ sử dụng.

### 2.3. Ngừng sử dụng tài khoản

Khi tài khoản bị chuyển sang trạng thái không hoạt động, máy chủ không tiếp tục chấp nhận tài khoản đó ở các yêu cầu xác thực tiếp theo. Dữ liệu học tập của sinh viên không bị xóa theo việc ngừng tài khoản cán bộ.

Không mô tả chức năng này là tự động thu hồi những tệp người dùng đã tải về trước đó; một tệp đã xuất ra ngoài hệ thống là tình huống khác với quyền truy cập các yêu cầu mới.

## 3. Vai trò và quyền thao tác

### 3.1. Vai trò dùng để làm gì?

Thay vì cấp từng quyền cho từng người một cách rời rạc, hệ thống gom các quyền vào vai trò, rồi giao vai trò cho tài khoản.

```text
Tài khoản người dùng → Vai trò được giao → Các quyền của vai trò
```

Một tài khoản có thể có nhiều vai trò trong mô hình dữ liệu và các địa chỉ quản lý của máy chủ. Quyền được tổng hợp từ các vai trò đang hoạt động; tên vai trò nổi bật trên giao diện không phải căn cứ duy nhất để xác định toàn bộ quyền.

Các nhóm được mã nguồn/giao diện nhận diện gồm:

| Nhóm vai trò | Công việc gắn với vai trò |
|---|---|
| Quản trị hệ thống | Quản lý tài khoản, quyền và cấu hình; vai trò `admin` được mã kiểm tra quyền xử lý đặc biệt với quyền quản trị rộng. |
| Ban chủ nhiệm khoa | Theo dõi và vận hành các nghiệp vụ trong phạm vi khoa được xác định. |
| Cố vấn học tập/GVCN | Theo dõi sinh viên, xem kết quả và ghi nhận hỗ trợ trong phạm vi lớp được phân công. |
| Giáo vụ khoa | Làm việc với chương trình, kế hoạch và dữ liệu học vụ theo quyền được giao. |
| Công tác sinh viên | Làm việc với hồ sơ, quyết định và chính sách liên quan theo quyền được giao. |
| Truyền thông | Sử dụng các phần dữ liệu được cấp quyền; không mặc định có quyền xem hoặc sửa mọi hồ sơ. |

Bảng này giải thích nhóm công việc mà mã nguồn nhận diện, không khẳng định tất cả vai trò đều đang được tạo hoặc có cùng bộ quyền trong mọi cơ sở dữ liệu. Danh sách vai trò và quyền đang lưu trên máy chủ mới là căn cứ thực thi.

### 3.2. Quyền được chia nhỏ như thế nào?

| Nhóm công việc | Các quyền cần phân biệt |
|---|---|
| Sinh viên | Xem, tạo, cập nhật, xóa, nhập và xuất dữ liệu. |
| Bảng điểm | Xem, nhập và xuất. |
| Đào tạo | Quản lý lớp, khóa; quản lý năm học, học kỳ, học phần và chương trình. |
| Tiến độ đào tạo | Xem, quản lý kế hoạch và chạy tính toán. |
| Dự kiến tốt nghiệp | Xem, tạo đợt đánh giá và xuất kết quả. |
| Cảnh báo học tập | Xem, chạy đánh giá, quản lý chính sách, ghi/cập nhật hoạt động hỗ trợ và phân công hỗ trợ. |
| Quản trị | Quản lý tài khoản, quản lý vai trò/quyền và phân công cố vấn. |

**Quyền xem không đồng nghĩa quyền sửa, quyền chạy đánh giá hoặc quyền xuất tệp.** Một người có thể xem kết quả nhưng không được tạo đợt tính mới hoặc tải danh sách ra ngoài.

### 3.3. Thay đổi quyền của vai trò

Mục **Vai trò & Quyền hạn** cho phép người có quyền quản lý vai trò xem và cập nhật tập quyền của vai trò. Khi thay đổi, cần hiểu rằng những người cùng có vai trò đó đều chịu ảnh hưởng ở các yêu cầu kiểm tra quyền tiếp theo.

Máy chủ kiểm tra quyền mới có hợp lệ và được phép gán hay không. Cập nhật tập quyền được xử lý trong một giao dịch cơ sở dữ liệu, tức là nhóm thay đổi liên quan được thực hiện cùng nhau thay vì cố ý để lại một phần cập nhật dở dang.

Giao diện có tên và mô tả các vai trò, nhưng không nên suy ra rằng trang này đã có đầy đủ chức năng tự tạo/xóa vai trò tùy ý hoặc tự định nghĩa một loại phạm vi dữ liệu mới. Khả năng đã có cần phân biệt với hướng mở rộng sau này.

## 4. Phạm vi dữ liệu và phân công cố vấn

### 4.1. Phạm vi được xác định thế nào?

| Phạm vi | Cách hệ thống xác định |
|---|---|
| Toàn hệ thống/toàn bộ sinh viên | Dựa trên vai trò quản trị hoặc phạm vi toàn cục được cấp trong dữ liệu quyền. Phạm vi rộng không tự thay thế mọi quyền thao tác, trừ cơ chế riêng của vai trò quản trị. |
| Khoa | Dựa trên mã khoa trong hồ sơ cán bộ và các chương trình đào tạo đang hoạt động thuộc khoa đó. Không chỉ dựa vào tên hiển thị “Ban chủ nhiệm khoa”. |
| Lớp được phân công | Dựa trên phân công đang hoạt động giữa tài khoản, lớp và học kỳ. |
| Không xác định được phạm vi phù hợp | Không tự mở ra toàn bộ dữ liệu sinh viên để bù cho việc chưa cấu hình. |

Danh sách sinh viên và hồ sơ thường dựa trên lớp được phân công đang hoạt động. Với kế hoạch và các đợt đánh giá, hệ thống còn đối chiếu học kỳ, khóa và chương trình liên quan. Vì vậy, phân công đúng lớp nhưng sai học kỳ vẫn có thể khiến người dùng không xem được một đợt đánh giá cần tra cứu.

### 4.2. Phân công cố vấn

Mục **Phân công Cố vấn học tập** phục vụ chọn tài khoản, lớp và học kỳ; xem phân công đang hoạt động; thu hồi phân công khi cần.

Quy trình điển hình:

1. Tài khoản đã tồn tại và đang hoạt động.
2. Tài khoản có vai trò/quyền phù hợp để sử dụng chức năng theo dõi sinh viên.
3. Người có quyền phân công chọn đúng tài khoản, lớp và học kỳ.
4. Máy chủ kiểm tra các đối tượng này tồn tại rồi lưu phân công.
5. Khi thay đổi người phụ trách, cập nhật hoặc thu hồi phân công phù hợp; kiểm tra lại quyền và dữ liệu được phép xem.

**Giao vai trò cố vấn và phân công lớp là hai việc khác nhau.** Chỉ có vai trò mà chưa có lớp có thể khiến người dùng đăng nhập được nhưng không có sinh viên trong phạm vi được giao. Ngược lại, chỉ có một bản phân công mà thiếu quyền xem nghiệp vụ cũng chưa đủ để sử dụng chức năng.

Trong cấu trúc dữ liệu hiện tại, **mỗi lớp chỉ có một bản phân công cho một học kỳ; mỗi người cũng chỉ có một bản phân công cho một học kỳ**. Vì vậy, không nên mô tả phiên bản này đã hỗ trợ một cố vấn phụ trách nhiều lớp trong cùng kỳ. Ràng buộc theo cặp người–học kỳ còn có thể làm phân công mới bị từ chối dù bản cũ đã thu hồi; cần kiểm tra bản ghi hiện có để xử lý đúng.

### 4.3. Ví dụ

Giả sử cố vấn A được giao lớp X ở học kỳ 1, có quyền xem sinh viên, điểm và cảnh báo:

- Có thể xem thông tin sinh viên lớp X trong phạm vi máy chủ xác định.
- Khi xem một đợt cảnh báo, còn phải khớp học kỳ và phạm vi của đợt.
- Không tự được xem sinh viên lớp Y chỉ vì biết mã sinh viên hoặc đường dẫn hồ sơ.
- Không tự có quyền quản lý tài khoản của người khác hay thay đổi chính sách cảnh báo.

Nếu tài khoản này đồng thời có thêm vai trò phạm vi khoa, dữ liệu được xem có thể rộng hơn lớp X. Khi giải thích quyền, phải xem toàn bộ vai trò được giao, không chỉ riêng vai trò cố vấn.

## 5. Liên kết với ba chức năng chính

| Chức năng | Phân quyền kiểm soát những gì? |
|---|---|
| [Tiến độ đào tạo](01-tien-do-dao-tao.md) | Ai được xem tiến độ; ai được quản lý kế hoạch, chạy tính; dữ liệu của lớp, khóa, chương trình nào được đưa vào phạm vi. |
| [Dự kiến tốt nghiệp](02-du-kien-tot-nghiep.md) | Ai được xem, tạo đợt đánh giá và xuất kết quả; được thao tác với sinh viên và các đợt thuộc phạm vi nào. |
| [Cảnh báo học tập](03-canh-bao-hoc-tap.md) | Ai được xem nguyên nhân, chạy đánh giá, sửa ngưỡng, ghi hoạt động hoặc phân công hỗ trợ; giới hạn sinh viên và hồ sơ hỗ trợ được phép truy cập. |

```text
Tài khoản đăng nhập
        ↓
Đọc vai trò và quyền hiện tại
        ↓
Có quyền thực hiện thao tác? → Không: từ chối
        ↓ Có
Xác định dữ liệu thuộc phạm vi cho phép
        ↓
Thực hiện nghiệp vụ và trả kết quả phù hợp
```

Thống kê, danh sách, chi tiết và xuất báo cáo cần được đọc trong bối cảnh phạm vi người dùng. Cố vấn xem lớp phụ trách và cán bộ xem cả khoa có thể nhận số lượng khác nhau mà không có nghĩa kết quả học tập của một sinh viên bị tính khác.

## 6. Trường hợp đặc biệt và cách hiểu đúng

| Trường hợp | Cách xử lý/giải thích |
|---|---|
| Đăng nhập được nhưng không thấy một chức năng | Kiểm tra quyền chức năng. Đăng nhập hợp lệ chưa có nghĩa được sử dụng mọi nghiệp vụ. |
| Có menu nhưng thao tác bị từ chối | Quyền có thể đã thay đổi hoặc còn thiếu quyền cho thao tác đó. Quyết định cuối cùng nằm ở máy chủ, không ở menu. |
| Có quyền xem nhưng danh sách trống | Kiểm tra phân công lớp, thông tin khoa, bộ lọc và phạm vi đợt đánh giá; không mặc định API của Trường thiếu sinh viên. |
| Đã có vai trò cố vấn nhưng chưa thấy lớp | Cần phân công lớp đang hoạt động; không lấy tên vai trò thay cho bản phân công. |
| Được phân công đúng lớp nhưng không thấy đợt kỳ trước | Kiểm tra học kỳ của phân công và của đợt, cùng quyền tra cứu. Không tự mở rộng toàn bộ lịch sử của khoa. |
| Một tài khoản có nhiều vai trò | Quyền và phạm vi được tổng hợp. Thêm vai trò có thể mở rộng quyền hoặc phạm vi; phải kiểm tra toàn bộ tập được giao. |
| Thay đổi quyền khi người dùng đang mở trang | Yêu cầu mới được máy chủ kiểm tra theo quyền hiện tại. Giao diện có thể cần tải lại thông tin phiên; dữ liệu đã hiển thị trước đó không tự bị xóa khỏi trí nhớ hoặc tệp đã tải. |
| Tài khoản bị ngừng hoạt động | Những yêu cầu xác thực tiếp theo không được chấp nhận; không xóa dữ liệu sinh viên vì cán bộ ngừng sử dụng. |
| Thu hồi phân công | Phân công đó không còn mở phạm vi lớp. Nếu người dùng vẫn có vai trò phạm vi khoa/toàn cục thì có thể còn truy cập bằng phạm vi khác. |
| Hai người được phân công cùng lớp, cùng kỳ | Cấu trúc hiện tại chỉ cho một bản phân công lớp–học kỳ; thao tác gán lại có thể cập nhật người phụ trách hiện có. Cần xem kỹ kết quả sau khi lưu. |
| Một người được phân công thêm lớp trong cùng kỳ | Bị giới hạn bởi ràng buộc người–học kỳ hiện tại; không coi đây là chức năng nhiều lớp đã được hỗ trợ. |
| Đổi mã sinh viên trên đường dẫn để xem hồ sơ khác | Máy chủ kiểm tra phạm vi đối tượng, không chỉ tên trang. Hồ sơ ngoài phạm vi có thể bị từ chối hoặc trả không tìm thấy theo cách xử lý của địa chỉ đó. |
| Có quyền xuất nhưng chọn dữ liệu ngoài phạm vi | Quyền xuất không tự mở rộng phạm vi dữ liệu. Cần thỏa cả quyền thao tác và phạm vi. |
| Thay quyền của một vai trò dùng chung | Ảnh hưởng các tài khoản đang có vai trò đó, không chỉ người đang được xem ở màn hình quản trị. |
| Sinh viên bảo lưu/thôi học | Đây là tình trạng nghiệp vụ của sinh viên, khác với tài khoản cán bộ bị khóa. Phân quyền không tự thay đổi tình trạng học hoặc xóa lịch sử. |

## 7. Triển khai kỹ thuật

### 7.1. Mô hình xử lý

Mô hình được dùng là **phân quyền theo vai trò**, thường viết tắt là RBAC. Có thể hiểu đơn giản: giao một nhóm trách nhiệm cho người dùng, nhóm đó mang theo các quyền thao tác. Hệ thống kết hợp mô hình này với giới hạn dữ liệu theo khoa hoặc lớp.

| Thành phần | Vai trò |
|---|---|
| Giao diện trên trình duyệt | Hiển thị menu, nút và trang phù hợp với thông tin quyền của phiên đăng nhập. |
| Máy chủ | Kiểm tra phiên, quyền thao tác và phạm vi; không chỉ tin vào việc nút đã bị ẩn trên giao diện. |
| API | Địa chỉ giao diện gửi yêu cầu, ví dụ xem người dùng hoặc thay quyền của vai trò. |
| Cơ sở dữ liệu PostgreSQL | Lưu tài khoản, vai trò, quyền, phân công và nhật ký thay đổi. |
| Mã truy cập dữ liệu Prisma | Đọc, cập nhật dữ liệu và thực hiện giao dịch liên quan. |

### 7.2. Cách kiểm tra một yêu cầu

1. Đọc bằng chứng đăng nhập từ cookie hoặc thông tin xác thực trong yêu cầu. Cookie có thể hiểu là thông tin phiên trình duyệt gửi kèm để máy chủ nhận diện người đã đăng nhập.
2. Kiểm tra bằng chứng hợp lệ, xác định tài khoản và trạng thái hoạt động.
3. Đọc vai trò đang hoạt động và quyền hiện tại từ cơ sở dữ liệu. Không chỉ dùng tập quyền cũ được ghi trong thông tin đăng nhập trước đó.
4. Kiểm tra quyền mà thao tác yêu cầu.
5. Với dữ liệu nghiệp vụ, xác định phạm vi sinh viên, lớp hoặc đợt đánh giá phù hợp rồi áp dụng khi truy vấn/kiểm tra đối tượng.
6. Thực hiện yêu cầu hoặc trả kết quả từ chối. Các thay đổi quản trị liên quan có ghi nhật ký tại những địa chỉ đã triển khai ghi nhận.

Một số mã trả về cần biết khi giải thích kỹ thuật: `401` là chưa có xác thực hợp lệ; `403` là không có quyền phù hợp. Truy cập một đối tượng ngoài phạm vi có thể nhận `404` để không trả chi tiết về đối tượng đó. Không nên quy mọi lỗi truy cập thành “hệ thống thiếu dữ liệu”.

### 7.3. Các nhóm dữ liệu chính

| Tên trong mã nguồn | Nội dung lưu |
|---|---|
| `User` | Tài khoản, thông tin người dùng, mật khẩu đã băm và trạng thái. |
| `Role` | Vai trò, phạm vi dữ liệu và trạng thái vai trò. |
| `Permission` | Danh mục quyền, đối tượng/thao tác và việc quyền có được phép gán hay không. |
| `UserRole` | Tài khoản được giao những vai trò nào. |
| `RolePermission` | Vai trò có những quyền nào. |
| `LecturerProfile` | Thông tin cán bộ, gồm mã khoa dùng để xác định phạm vi. |
| `ClassAdvisorAssignment` | Người phụ trách, lớp, học kỳ, trạng thái và thông tin giao/thu hồi phân công. |
| `AuditLog` | Người thực hiện, thao tác, đối tượng và thông tin thay đổi được ghi lại. |

Cấu trúc cụ thể nằm trong [schema.prisma](../../apps/backend/prisma/schema.prisma). Nhật ký quản trị giúp truy lại thay đổi; không nên mô tả rằng chỉ vì có bảng nhật ký nên mọi hành vi hoặc mọi lần xem hồ sơ đều đã được ghi đầy đủ.

### 7.4. Nơi đọc mã nguồn

| Thành phần | Mã nguồn tiêu biểu |
|---|---|
| Trang quản lý ba nhóm tài khoản, vai trò và cố vấn | [rbac/page.tsx](../../apps/frontend/app/(dashboard)/rbac/page.tsx). |
| Thông tin phiên và quyền phía giao diện | [authStore.ts](../../apps/frontend/stores/authStore.ts). |
| Menu theo quyền | [Sidebar.tsx](../../apps/frontend/components/Sidebar.tsx). |
| Đọc người dùng và quyền mới nhất trên máy chủ | [get-actor.ts](../../apps/backend/lib/auth/get-actor.ts). |
| Kiểm tra đăng nhập và quyền | [authorize.ts](../../apps/backend/lib/auth/authorize.ts), [types.ts](../../apps/backend/lib/auth/types.ts). |
| Xác định quyền theo địa chỉ và thao tác | [api-permissions.ts](../../apps/backend/lib/auth/api-permissions.ts). |
| Giới hạn dữ liệu theo khoa, lớp, đợt | [data-scope.ts](../../apps/backend/lib/auth/data-scope.ts). |
| Xử lý tài khoản, tập quyền và phân công | [rbac.ts](../../apps/backend/lib/services/rbac.ts). |
| Ghi nhật ký thay đổi | [audit.ts](../../apps/backend/lib/services/audit.ts). |

Các danh sách quyền mẫu trong mã giao diện giúp mô tả nhóm công việc, nhưng quyền do máy chủ đọc từ cơ sở dữ liệu mới quyết định việc chấp nhận yêu cầu. Thuật toán ở đây là kiểm tra điều kiện và lọc dữ liệu, không phải mô hình học máy.

### 7.5. Địa chỉ trao đổi dữ liệu tiêu biểu

Tiền tố chung: `/api/v1`.

| Địa chỉ | Công dụng | Quyền quản lý tương ứng |
|---|---|---|
| `GET /rbac/users` | Xem tài khoản. | `user.manage` |
| `POST /rbac/users` | Tạo tài khoản. | `user.manage` |
| `PUT /rbac/users/[id]` | Cập nhật tài khoản, vai trò hoặc trạng thái theo dữ liệu gửi. | `user.manage` |
| `POST /rbac/users/[id]/roles` | Giao thêm vai trò đang tồn tại. | `user.manage` |
| `DELETE /rbac/users/[id]/roles/[roleCode]` | Gỡ một vai trò của tài khoản. | `user.manage` |
| `GET /rbac/roles` | Xem vai trò và tập quyền. | `role.manage` |
| `GET /rbac/permissions` | Xem danh mục quyền. | `role.manage` |
| `PUT /rbac/roles/[id]/permissions` | Thay tập quyền của vai trò. | `role.manage` |
| `GET /rbac/advisors` | Xem phân công đang hoạt động. | `advisor_assignment.manage` |
| `POST /rbac/advisors` | Phân công/cập nhật cố vấn cho lớp và kỳ. | `advisor_assignment.manage` |

Người có quyền quản lý tài khoản không tự có quyền sửa tập quyền của vai trò hoặc phân công cố vấn nếu chưa được cấp những quyền quản lý tương ứng. Vai trò quản trị `admin` là trường hợp được mã kiểm tra quyền xử lý đặc biệt.

## 8. Câu hỏi phản biện và cách trả lời

| Câu hỏi | Gợi ý trả lời |
|---|---|
| Đăng nhập và phân quyền khác nhau thế nào? | Đăng nhập xác nhận người dùng là ai; phân quyền xác định họ được làm gì và với dữ liệu nào. |
| Vì sao phải tách quyền thao tác và phạm vi dữ liệu? | Vì có quyền xem điểm không có nghĩa được xem điểm của mọi sinh viên. Cần thỏa cả việc được phép làm và dữ liệu được phép dùng. |
| Ẩn nút trên giao diện đã đủ chưa? | Chưa. Người dùng có thể gửi yêu cầu trực tiếp; máy chủ vẫn phải kiểm tra quyền và phạm vi. |
| Biết đường dẫn hồ sơ người khác có xem được không? | Không chỉ nhờ biết đường dẫn. Yêu cầu xem đối tượng còn phải qua kiểm tra quyền và phạm vi của máy chủ. |
| Giao vai trò cố vấn đã đủ để thấy sinh viên chưa? | Chưa. Cần phân công lớp đang hoạt động, và các đợt đánh giá còn cần phù hợp học kỳ/phạm vi. |
| Một người có hai vai trò thì lấy vai trò nào? | Máy chủ tổng hợp quyền và phạm vi từ các vai trò hợp lệ; không chỉ dùng nhãn vai trò đang nổi bật trên giao diện. |
| Khi thu hồi quyền có phải đợi đăng xuất mới chặn được không? | Các yêu cầu kiểm tra quyền tiếp theo đọc dữ liệu quyền hiện tại. Giao diện có thể cần cập nhật phiên để hiển thị đúng; việc đã tải dữ liệu trước đó là vấn đề riêng. |
| Thu hồi phân công lớp có bảo đảm không còn thấy lớp đó không? | Chỉ thu hồi phạm vi từ phân công ấy. Nếu người dùng vẫn có phạm vi khoa hoặc toàn cục thì có thể còn được xem qua phạm vi đó. |
| Phạm vi khoa được xác định chỉ bằng tên vai trò không? | Không. Còn dựa vào mã khoa của cán bộ và chương trình thuộc khoa trong dữ liệu hệ thống. |
| Có thể giao một cố vấn nhiều lớp cùng kỳ không? | Cấu trúc dữ liệu hiện tại giới hạn một bản phân công người–học kỳ. Không trình bày nhiều lớp cùng kỳ là khả năng đã có. |
| Thay quyền của vai trò có chỉ ảnh hưởng một người không? | Không. Những tài khoản cùng có vai trò đó đều chịu ảnh hưởng khi kiểm tra quyền tiếp theo. |
| Phân quyền có làm thay đổi dữ liệu chuẩn của Trường không? | Không. Nó kiểm soát truy cập và thao tác; kết quả học tập vẫn lấy từ dữ liệu chuẩn. Quyền thực hiện một thao tác cũng phải đi qua kiểm tra nghiệp vụ của thao tác đó. |
| Vai trò truyền thông có chắc chỉ xem số liệu tổng hợp không? | Không suy ra từ tên vai trò. Phải kiểm tra các quyền và phạm vi thực tế đang được gán trên máy chủ. |
