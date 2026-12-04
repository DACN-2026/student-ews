ảng# Chức năng Tiến độ đào tạo

Tài liệu dành cho người mới tìm hiểu hệ thống và người chuẩn bị trình bày, bảo vệ đồ án. Nội dung được đối chiếu với mã nguồn ngày 18/10/2026; phần liên quan đến tốt nghiệp cập nhật ngày 03/12/2026. Các ví dụ số liệu là ví dụ minh họa, không phải hồ sơ sinh viên thật.

## 1. Tổng quan

### Hệ thống giải quyết vấn đề gì?

Một sinh viên có thể học đúng lớp nhưng còn thiếu môn của các kỳ trước; cũng có thể đã tích lũy nhiều tín chỉ nhưng chưa hoàn thành một môn bắt buộc. Chỉ nhìn tổng tín chỉ hoặc năm học sẽ khó biết sinh viên đang theo kịp chương trình hay không.

Chức năng **Tiến độ đào tạo** trả lời câu hỏi: **“Đến thời điểm đang xét, sinh viên đã hoàn thành những yêu cầu nào và còn chậm ở đâu?”**

Người sử dụng chính là cố vấn học tập, giáo vụ và ban chủ nhiệm khoa. Cố vấn dùng để hướng dẫn từng sinh viên; giáo vụ và khoa dùng để theo dõi lớp, khóa, chương trình và nhu cầu học lại, học bù.

### Một số từ cần biết

| Từ ngữ | Cách hiểu đơn giản |
|---|---|
| Học phần | Một môn học trong chương trình. |
| Tín chỉ, viết tắt TC | Đơn vị đo khối lượng học tập của một môn. |
| Chương trình đào tạo, viết tắt CTĐT | Danh sách môn học và các yêu cầu cần hoàn thành của ngành/chương trình. |
| Môn bắt buộc | Môn sinh viên phải hoàn thành theo chương trình áp dụng. |
| Nhóm tự chọn | Nhóm cho phép chọn môn, nhưng vẫn phải đủ số tín chỉ yêu cầu của nhóm. |
| Mốc đánh giá | Thời điểm chốt phạm vi tính, chẳng hạn trước kỳ đang học hoặc đến hết một kỳ đã chọn. |

**Nguyên tắc dữ liệu:** Kết quả do hệ thống quản lý đào tạo của Trường cung cấp là dữ liệu chuẩn. Hệ thống này tiếp nhận, đối chiếu với chương trình và hiển thị; không tự sửa điểm, tính lại điểm trung bình của Trường hoặc tự công nhận hai môn tương đương.

## 2. Tiến độ đào tạo

### 2.1. Dữ liệu đầu vào

| Nhóm dữ liệu | Dùng để làm gì? |
|---|---|
| Hồ sơ, lớp, khóa và chương trình áp dụng | Xác định đúng lộ trình của từng sinh viên. |
| Danh mục học phần trong chương trình | Biết môn nào bắt buộc, môn nào thuộc nhóm lựa chọn, số tín chỉ và kỳ dự kiến. |
| Kế hoạch đào tạo | Xác định yêu cầu đến từng mốc; không mặc định mọi khóa có kế hoạch giống nhau. |
| Đăng ký học phần theo năm học, học kỳ | Biết sinh viên đang học môn nào, học lại hay học ghép ở kỳ khác. |
| Kết quả học phần do Trường cung cấp | Xác định đã đạt, không đạt hoặc đang chờ kết quả. |
| Kết quả chuyển/miễn và quyết định liên quan | Ghi nhận phần đã được Trường công nhận đúng thời điểm. |
| Tình trạng đang học, bảo lưu, rời lớp | Xác định có thuộc danh sách theo dõi hiện tại hay chỉ tra cứu lịch sử. |

### 2.2. Cách xử lý

1. Xác định sinh viên, chương trình áp dụng và mốc đánh giá.
2. Lấy các môn, kết quả và thông tin công nhận có giá trị tại mốc đó.
3. Ghép kết quả vào đúng học phần theo mã hoặc quan hệ mã đã xác định trong hệ thống. Tên giống nhau chỉ giúp tìm trường hợp liên quan, chưa đủ để thay thế môn.
4. Với mỗi học phần, kiểm tra có kết quả đạt đã được xác nhận hay chưa. Nhiều lần học cùng một môn không làm tín chỉ được cộng nhiều lần.
5. Kiểm tra các môn bắt buộc của các học kỳ đã qua và yêu cầu của các nhóm tự chọn.
6. Tổng hợp tiến độ, chênh lệch tín chỉ và danh sách môn còn thiếu để người dùng xem chi tiết.

Một môn đã đạt nhưng đang học cải thiện vẫn được giữ kết quả hoàn thành trước đó. Một môn từng không đạt, nay mới đăng ký học lại, chưa được xem là đã hoàn thành chỉ vì đã đăng ký.

### 2.3. Ba số liệu dễ bị nhầm

| Số liệu | Ý nghĩa |
|---|---|
| Chênh lệch tín chỉ | So sánh số tín chỉ học thuật đã đạt được đưa vào mốc với số tín chỉ theo kế hoạch của các kỳ được xét. |
| Môn bắt buộc còn thiếu | Các môn bắt buộc của các học kỳ đã qua nhưng chưa có kết quả hoàn thành hợp lệ. |
| Tín chỉ đã đạt so với toàn chương trình | Tín chỉ đã đạt trên tổng tín chỉ chương trình yêu cầu; xem ở mục Toàn chương trình đào tạo trong chi tiết sinh viên. |

Công thức hiển thị chênh lệch:

```text
Chênh lệch = Tín chỉ đã đạt trong phạm vi mốc − Tín chỉ theo kế hoạch đến mốc
```

Ví dụ: kế hoạch đến mốc là 98 TC, sinh viên đạt 94 TC trong phạm vi tính thì chênh lệch là **−4 TC**. Con số này không có nghĩa sinh viên chỉ còn thiếu 4 TC để tốt nghiệp.

**Chênh lệch là một phép so sánh; trạng thái tiến độ còn phụ thuộc yêu cầu học phần và nhóm tự chọn.** Sinh viên có thể dư tín chỉ nhưng vẫn chậm vì thiếu môn bắt buộc. Ngược lại, không lấy riêng dấu âm để kết luận sinh viên nợ một số môn tương ứng.

### 2.4. Cách xác định trạng thái

| Kết quả | Cách hiểu |
|---|---|
| Đúng tiến độ | Đã đáp ứng môn bắt buộc, tín chỉ và yêu cầu nhóm được áp dụng đến mốc. |
| Chậm tiến độ | Có yêu cầu của các học kỳ đã qua chưa hoàn thành, chẳng hạn thiếu môn bắt buộc hoặc thiếu tín chỉ theo yêu cầu chương trình/nhóm. |
| Chưa thể xác nhận | Hệ thống chưa xác định đủ căn cứ áp dụng để kết luận, chẳng hạn chưa ghép được kết quả vào đúng chương trình. Đây không phải kết luận sinh viên học yếu. |

Phần học kỳ đang diễn ra được phân biệt với các kỳ đã qua. Môn mới đăng ký, chưa có kết quả không được cộng vào tín chỉ đã đạt. Các môn điều kiện như Giáo dục thể chất, Giáo dục quốc phòng được xem riêng, không cộng tùy ý vào tín chỉ học thuật của chương trình.

### 2.5. Ví dụ và cách hành động

Sinh viên A dư 3 TC so với kế hoạch, nhưng chưa đạt một môn bắt buộc 4 TC của kỳ trước. Hệ thống vẫn xác định **chậm tiến độ**, đồng thời chỉ rõ môn còn thiếu.

Cố vấn cần kiểm tra môn đó có được mở trong kỳ tới không, có môn tiên quyết nào liên quan không và lập kế hoạch đăng ký phù hợp. Dư tín chỉ tự chọn không tự thay thế được môn bắt buộc này.

## 3. Toàn chương trình đào tạo

Tiến độ đào tạo xét **yêu cầu đến một mốc trong lộ trình**. Để người phụ trách thấy cả chặng đường, đầu chi tiết tiến độ của mỗi sinh viên có mục **Toàn chương trình đào tạo**:

| Thông tin | Cách đọc |
|---|---|
| Tín chỉ đã đạt | So với tổng tín chỉ chương trình yêu cầu. |
| GPA tích lũy hệ 4 | Số do Trường cung cấp, theo tổng kết của học kỳ ghi bên dưới; hệ thống không tính lại. |
| Giáo dục thể chất; Giáo dục quốc phòng và an ninh | Đã đạt, được công nhận hoặc miễn, đang chờ điểm hoặc còn thiếu học phần. |

Một sinh viên năm hai có thể **đúng tiến độ** nhưng còn nhiều môn của năm ba, năm tư. Vì vậy, “đúng tiến độ” không đồng nghĩa “đủ điều kiện tốt nghiệp”.

**Hệ thống không xét tốt nghiệp.** Công nhận tốt nghiệp, gồm chuẩn ngoại ngữ, kỷ luật và pháp lý, do Trường thực hiện. Trang Dự kiến (Xét) tốt nghiệp trước đây đã được gỡ ngày 03/12/2026.

## 4. Cảnh báo học tập

Tiến độ chậm là một thông tin để Cảnh báo học tập xem xét cùng điểm trung bình, kết quả không đạt, nợ học phần, vắng thi và tình trạng đăng ký.

Hai khái niệm không giống nhau: sinh viên có thể còn một môn bắt buộc nhưng điểm trung bình tốt; hoặc đang đủ tiến độ nhưng kết quả học kỳ giảm mạnh và cần hỗ trợ.

Khi chuyển thông tin tiến độ sang cảnh báo, phải dùng kết quả phù hợp với học kỳ đang xét. Không lấy kết quả hiện tại để giải thích ngược cho một kỳ lịch sử.

Xem mô tả riêng tại [Cảnh báo học tập](03-canh-bao-hoc-tap.md).

## 5. Liên kết chức năng

```text
Dữ liệu chuẩn của Trường + Chương trình, kế hoạch áp dụng
                           ↓
          Tiến độ đào tạo: đang theo kịp đến đâu?
                           ↓
          Cảnh báo học tập: cần hỗ trợ vì sao?
```

Hai chức năng dùng chung hồ sơ và kết quả học tập, nhưng xét theo những câu hỏi khác nhau. Danh sách môn chưa đạt, môn đang học lại và môn đã được công nhận phải được giải thích nhất quán giữa các màn hình.

Người dùng thường đi từ danh sách tiến độ, mở chi tiết sinh viên để biết môn còn thiếu và tình hình toàn chương trình, rồi dùng phần cảnh báo/hỗ trợ để ghi nhận phương án tư vấn khi cần.

## 6. Trường hợp đặc biệt

| Trường hợp | Cách hiểu và cách xử lý |
|---|---|
| Vắng thi, ký hiệu VT | VT ghi nhận việc vắng thi. Đạt hay không đạt căn cứ kết quả Trường đã xác định; không tự đổi VT thành điểm 0 hoặc điểm F. |
| Học lại | Khi chưa có kết quả đạt mới, nghĩa vụ chưa hoàn thành trước đó vẫn còn. Khi đã đạt trong phạm vi mốc, môn được ghi nhận hoàn thành, không cộng lặp tín chỉ. |
| Học cải thiện | Giữ trạng thái đã hoàn thành nếu có kết quả đạt trước đó; lượt học cải thiện chưa có kết quả không làm mất tín chỉ đã đạt. Điểm trung bình dùng số liệu Trường cung cấp. |
| Học bù/học ghép với khóa khác | Giữ mã môn và kỳ đăng ký thực tế. Sinh viên năm tư học chung lớp năm nhất không bị đổi thành sinh viên năm nhất. |
| Môn khác mã nhưng trùng tên | Không tự công nhận tương đương. Nếu chỉ đang học và chờ kết quả, ghi nhận là đang chờ; khi dùng kết quả để đáp ứng chương trình phải có căn cứ ghép mã/công nhận phù hợp. |
| Chuyển ngành hoặc chuyển trường đến | Dùng chương trình áp dụng hiện tại và phần được Trường công nhận. Không coi các kỳ trước thời điểm tiếp nhận là sinh viên bỏ đăng ký tại Trường. |
| Chuyển/miễn | Ghi nhận đúng kết quả và thời điểm công nhận có căn cứ; không tùy ý đưa kết quả công nhận sau này vào đánh giá của kỳ trước. |
| Bảo lưu/nghỉ học tạm thời | Xét theo thời gian hiệu lực của quyết định; không đưa vào danh sách theo dõi hiện tại như sinh viên đang học bình thường. Hồ sơ lịch sử được giữ lại. |
| Thôi học, chuyển đi, rời lớp | Loại khỏi phạm vi theo dõi hiện tại khi tình trạng có hiệu lực; vẫn có thể tra cứu lịch sử theo quyền. |
| Không đăng ký môn | Kiểm tra đúng kỳ, tình trạng học và quyết định liên quan. Không tự kết luận thôi học hoặc gán điểm 0. |
| Màn hình báo cần kiểm tra dữ liệu | Cần tìm rõ hệ thống chưa ghép được mã, thời điểm hay quy tắc nào. Không mặc định dữ liệu Trường bị thiếu; cũng không tự điền số để làm mất thông báo. |

## 7. Triển khai kỹ thuật

### 7.1. Các thành phần, giải thích bằng ngôn ngữ đơn giản

| Thành phần | Vai trò |
|---|---|
| Nguồn dữ liệu Trường | Cung cấp hồ sơ, đăng ký, kết quả và thông tin công nhận. |
| Cơ sở dữ liệu PostgreSQL | Nơi hệ thống lưu dữ liệu để tra cứu và xử lý. |
| Prisma | Công cụ giúp mã xử lý đọc, ghi cơ sở dữ liệu. |
| Backend | Phần chạy trên máy chủ, kiểm tra quyền và tính toán nghiệp vụ. |
| Frontend | Phần giao diện người dùng mở trên trình duyệt. |
| API của hệ thống | Các địa chỉ nhận yêu cầu từ giao diện và trả kết quả, có thể hiểu là cửa trao đổi dữ liệu giữa giao diện và máy chủ. |

Nguồn API của Trường và API nội bộ của hệ thống có vai trò khác nhau: một bên cung cấp dữ liệu chuẩn, một bên phục vụ cách tra cứu và hiển thị của ứng dụng này.

### 7.2. Nơi đọc mã nguồn

| Thành phần | Mã nguồn tiêu biểu |
|---|---|
| Trang chính và danh sách | [Trang tiến độ](../../apps/frontend/app/(dashboard)/training-progress/page.tsx), [danh sách tra cứu](../../apps/frontend/components/training-progress/StudentProgressLookupTab.tsx). |
| Chi tiết sinh viên | [StudentProgressDetail.tsx](../../apps/frontend/components/training-progress/StudentProgressDetail.tsx). |
| Tính tiến độ từng sinh viên và tổng hợp | [student-training-progress.ts](../../apps/backend/lib/services/student-training-progress.ts). |
| Nạp dữ liệu theo nhóm để giảm thời gian chờ | [student-progress-loader.ts](../../apps/backend/lib/services/student-progress-loader.ts). |
| Kế hoạch và các đợt tính được lưu | [training-progress.ts](../../apps/backend/lib/services/training-progress.ts). |
| Số liệu toàn chương trình trong chi tiết | [student-standing.ts](../../apps/backend/lib/services/student-standing.ts). |
| Nhận diện học phần và kết quả nguồn | [academic-course-rules.ts](../../apps/backend/lib/academic-course-rules.ts), [course-recognition.ts](../../apps/backend/lib/course-recognition.ts). |
| Kết quả chuyển/miễn | [source-credit-recognition.ts](../../apps/backend/lib/services/source-credit-recognition.ts). |

Các nhóm bảng chính gồm hồ sơ sinh viên, chương trình, học phần, đăng ký, kết quả, kế hoạch tiến độ và kết quả từng đợt tính. Cấu trúc cụ thể nằm trong [schema.prisma](../../apps/backend/prisma/schema.prisma).

### 7.3. Địa chỉ trao đổi dữ liệu tiêu biểu

Tất cả địa chỉ dưới đây có tiền tố `/api/v1`:

| Địa chỉ | Mục đích |
|---|---|
| `GET /training-progress/overview` | Lấy danh sách và số liệu tổng hợp trong phạm vi được phép xem. |
| `GET /students/[id]/training-progress` | Lấy tiến độ chi tiết của một sinh viên. |
| `/training-progress/plans` | Xem/quản lý kế hoạch theo quyền. |
| `/training-progress/completion-runs` | Xem/tạo các đợt đánh giá hoàn thành theo quyền. |

Luồng xử lý: **người dùng chọn bộ lọc → máy chủ kiểm tra quyền → lấy đúng dữ liệu và mốc → đối chiếu học phần, nhóm → trả danh sách và chi tiết**. Thuật toán ở đây là tập quy tắc đối chiếu, không phải mô hình học máy dự đoán.

Danh sách tổng hợp có bộ nhớ tạm ngắn hạn 60 giây để dùng lại khi chuyển trang. Phạm vi quyền và bộ lọc liên quan được đưa vào việc chọn kết quả; tối ưu tải không có nghĩa bỏ bớt sinh viên để tính thống kê. Cần phân biệt dữ liệu đang được xem với một đợt tính lịch sử đã lưu.

## 8. Câu hỏi phản biện và cách trả lời

| Câu hỏi | Gợi ý trả lời |
|---|---|
| Vì sao dư tín chỉ vẫn chậm tiến độ? | Vì còn môn bắt buộc hoặc yêu cầu nhóm của các học kỳ đã qua chưa đạt. Tổng tín chỉ không thay thế được mọi yêu cầu của chương trình. |
| Số âm ở cột chênh lệch có phải số tín chỉ còn thiếu để tốt nghiệp không? | Không. Đó là mức chênh so với kế hoạch đến mốc, không phải so với toàn chương trình. |
| Hệ thống có cho biết ai đủ điều kiện tốt nghiệp không? | Không. Chi tiết sinh viên cho biết tín chỉ, GPA tích lũy, GDTC và GDQP; việc xét và công nhận tốt nghiệp do Trường thực hiện. |
| Học ghép với năm nhất có làm sai năm học sinh viên không? | Không. Kỳ đăng ký thực tế và vị trí môn trong chương trình là hai thông tin khác nhau. Hệ thống giữ cả hai để đối chiếu. |
| Hai môn cùng tên có tự thay thế nhau không? | Không. Cần mã phù hợp hoặc căn cứ công nhận/quan hệ mã đã xác định. Tên giống nhau chưa chứng minh tương đương. |
| Hệ thống có tính lại điểm của Trường không? | Không. Hệ thống dùng kết quả đạt/không đạt và điểm trung bình của Trường, rồi tính các chỉ số phục vụ theo dõi. |
| Vì sao phải chọn đúng mốc đánh giá? | Vì kết quả đạt ở kỳ sau không được làm thay đổi cách giải thích tình trạng của kỳ trước. |
| Tại sao không bỏ hết thông báo cần kiểm tra? | Vì cần xử lý đúng nguyên nhân. Nếu chưa xác định được căn cứ áp dụng mà vẫn kết luận đạt/không đạt thì có thể hướng dẫn sinh viên sai. |
| Chức năng này đem lại hành động cụ thể gì? | Chỉ ra môn và nhóm còn thiếu để cố vấn lên kế hoạch học lại, học bù, đăng ký phù hợp và theo dõi kết quả tiếp theo. |
