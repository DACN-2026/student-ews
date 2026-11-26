# Chức năng Cảnh báo học tập

Tài liệu dành cho người mới tìm hiểu hệ thống và người chuẩn bị trình bày, bảo vệ đồ án. Nội dung được đối chiếu với mã nguồn ngày 18/10/2026. Những ngưỡng nêu dưới đây mô tả bộ quy tắc trong hệ thống; khi trình bày một đợt cụ thể cần dùng đúng chính sách, phiên bản và phạm vi áp dụng của đợt đó.

## 1. Tổng quan

### Chức năng này để làm gì?

Chức năng **Cảnh báo học tập** trả lời câu hỏi: **“Sinh viên nào cần được chú ý hoặc hỗ trợ sớm, vì sao và nên làm gì tiếp theo?”**

Một bảng điểm có nhiều con số nhưng chưa giúp người phụ trách nhận ngay những trường hợp cần xử lý. Chức năng này tập hợp kết quả học tập, tiến độ, vắng thi, đăng ký và quyết định liên quan; sau đó chỉ rõ nguyên nhân và mức ưu tiên hỗ trợ.

Người sử dụng chính là cố vấn học tập, giáo vụ và ban chủ nhiệm khoa. Cố vấn xem từng sinh viên và ghi nhận hỗ trợ; giáo vụ và khoa theo dõi tình hình theo lớp, khóa và phạm vi được phân quyền.

### Những khái niệm cần phân biệt

| Khái niệm | Ý nghĩa |
|---|---|
| GPA | Điểm trung bình theo thang điểm được nêu; phần học vụ đang mô tả chủ yếu dùng thang 4. |
| Tín chỉ, viết tắt TC | Đơn vị đo khối lượng học tập của môn. |
| Cảnh báo theo quy tắc | Kết quả hệ thống đối chiếu số liệu với điều kiện, ngưỡng đã xác định. |
| Theo dõi sớm | Phát hiện dấu hiệu cần hỗ trợ trước hoặc ngoài ngưỡng học vụ. |
| Quyết định cảnh báo chính thức | Quyết định do Trường ban hành và được lưu trong hồ sơ. |
| Can thiệp/hỗ trợ | Các việc như trao đổi nguyên nhân, lập kế hoạch học lại và hẹn theo dõi. |

**Kết quả và điểm trung bình của Trường là dữ liệu chuẩn.** Hệ thống không tự sửa điểm hoặc tính lại GPA để tạo cảnh báo. Màu nguy cơ do hệ thống hiển thị cũng không tự trở thành quyết định cảnh báo, kỷ luật hay thôi học của Trường.

## 2. Tiến độ đào tạo

Tiến độ cho biết sinh viên có còn yêu cầu đến hạn chưa hoàn thành không. Cảnh báo sử dụng thông tin đó để xác định trường hợp cần chú ý, cùng với các dấu hiệu khác.

Ví dụ, sinh viên còn môn bắt buộc của kỳ trước dù không thiếu tổng tín chỉ vẫn cần được hướng dẫn hoàn thành môn. Trường hợp này khác với việc điểm học kỳ thấp hoặc vắng thi nhiều môn.

Phần tiến độ dùng trong cảnh báo phải phù hợp học kỳ đang đánh giá. Không lấy số liệu hiện tại để kết luận ngược về tiến độ ở một học kỳ cũ.

Xem mô tả riêng tại [Tiến độ đào tạo](01-tien-do-dao-tao.md).

## 3. Dự kiến tốt nghiệp

Dự kiến tốt nghiệp chỉ rõ yêu cầu toàn chương trình còn thiếu; Cảnh báo học tập giúp chọn trường hợp cần hỗ trợ sớm và lý do ưu tiên.

Sinh viên năm đầu còn nhiều môn để tốt nghiệp là bình thường. Điều đó không đủ để xếp nguy cơ cao. Ngược lại, sinh viên gần tốt nghiệp còn một môn nợ kéo dài có thể cần hỗ trợ dù tổng số tín chỉ đã cao.

Khi hướng dẫn sinh viên, người phụ trách có thể kết hợp nguyên nhân cảnh báo với danh sách yêu cầu tốt nghiệp còn thiếu để lập kế hoạch cụ thể.

Xem mô tả riêng tại [Dự kiến tốt nghiệp](02-du-kien-tot-nghiep.md).

## 4. Cảnh báo học tập

### 4.1. Dữ liệu đầu vào

| Dữ liệu | Dùng để làm gì? |
|---|---|
| Hồ sơ, khóa, chương trình và thời điểm tiếp nhận | Xác định đúng người, chính sách áp dụng và các kỳ thuộc quá trình học tại Trường. |
| GPA học kỳ và GPA tích lũy | Đối chiếu ngưỡng và xem mức suy giảm giữa các kỳ chính liền nhau khi có đủ căn cứ. |
| Đăng ký học phần trong kỳ | Xác định khối lượng đăng ký, tỷ lệ không đạt và tình trạng không đăng ký. |
| Kết quả học phần, lịch sử học lại/cải thiện | Xác định không đạt trong kỳ và nghĩa vụ còn nợ tại mốc xét. |
| Môn học và yêu cầu chương trình | Phân biệt môn bắt buộc, nhóm lựa chọn và môn điều kiện; không coi mọi lần trượt cũ là nợ hiện tại. |
| Kết quả tiến độ | Xác định chậm tiến độ và yêu cầu đến hạn còn thiếu. |
| VT | Nhận diện việc vắng thi để hướng dẫn thi bổ sung hoặc học lại theo kết quả và quy định áp dụng. |
| Quyết định cảnh báo, bảo lưu, tiếp nhận lại, thôi học… | Đặt kết quả học tập và đăng ký vào đúng bối cảnh. |
| Chính sách, bộ ngưỡng và học kỳ đánh giá | Biết đang so sánh với tiêu chí nào, áp dụng cho ai, vào thời điểm nào. |

Theo phạm vi đã thống nhất của phiên bản này, **chưa đưa điểm rèn luyện vào phần cảnh báo học tập đang mô tả**. Mã nguồn có các trường và khả năng cấu hình liên quan, nhưng không nên trình bày đó là tiêu chí đã được đưa vào phạm vi nghiệp vụ hiện tại.

### 4.2. Ba nhóm căn cứ

| Nhóm | Ví dụ | Ý nghĩa |
|---|---|---|
| Đối chiếu học vụ theo chính sách | Tỷ lệ tín chỉ không đạt, GPA, nợ tín chỉ. | Cho biết số liệu có vượt ngưỡng trong bộ quy tắc áp dụng hay không. |
| Theo dõi sớm | GPA sát ngưỡng/giảm, môn còn nợ không đạt nhiều lần, VT. | Giúp hỗ trợ sớm; một số tiêu chí chỉ hoạt động khi được bật và cấu hình. |
| Bối cảnh đăng ký, tiến độ và quyết định | Không đăng ký, chậm tiến độ, chuỗi quyết định cảnh báo, cứu xét. | Giúp hiểu đúng tình trạng để không kết luận nhầm. |

### 4.3. Các ngưỡng học vụ trong bộ quy tắc QĐ600 của mã nguồn

Bộ quy tắc có kiểm tra phạm vi khóa được áp dụng. Bảng này giải thích logic được triển khai, không thay thế việc xác định chính sách có hiệu lực cho từng sinh viên.

| Tiêu chí | Ngưỡng trong bộ định nghĩa |
|---|---|
| Tỷ lệ tín chỉ không đạt trong học kỳ | **Trên 50%**. Đúng 50% chưa vượt tiêu chí này. |
| GPA học kỳ chính đầu tiên | **Dưới 0,80**. |
| GPA các học kỳ chính tiếp theo | **Dưới 1,00**. |
| GPA tích lũy theo trình độ năm thứ nhất | **Dưới 1,20**. |
| GPA tích lũy theo trình độ năm thứ hai | **Dưới 1,40**. |
| GPA tích lũy theo trình độ năm thứ ba | **Dưới 1,60**. |
| GPA tích lũy theo trình độ năm thứ tư | **Dưới 1,80**. |
| Tín chỉ còn nợ tại mốc xét | **Trên 24 TC**. Đúng 24 TC chưa vượt tiêu chí này. |

Trình độ năm dùng cho bảng GPA tích lũy được mã nguồn phân theo tín chỉ tích lũy do Trường cung cấp: dưới 35 TC là mức năm 1; từ 35 đến dưới 70 là năm 2; từ 70 đến dưới 105 là năm 3; từ 105 trở lên là năm 4. Không lấy riêng số năm kể từ nhập học để thay cho cách phân loại này.

Kỳ chính đầu tiên cũng phải xác định theo quá trình học của sinh viên. Không lấy kỳ đầu tiên mà hệ thống tình cờ nhìn thấy làm kỳ đầu nhập học, nhất là với sinh viên chuyển trường.

### 4.4. Cách tính tỷ lệ tín chỉ không đạt

```text
Tỷ lệ không đạt = Tín chỉ không đạt trong kỳ / Tín chỉ đăng ký học thuật của kỳ
```

Hệ thống giới hạn đúng học kỳ, loại trừ môn điều kiện theo quy tắc nhận diện và không đếm lặp cùng một lượt đăng ký. Kết quả đạt/không đạt phải xác định được; môn đang chờ kết quả không được tự gán không đạt để hoàn thành phép tính.

Ví dụ giả định: đăng ký 20 TC học thuật, đã xác định không đạt 12 TC và kết quả các môn đều rõ thì tỷ lệ là 60%, vượt ngưỡng trên 50%. Nếu vẫn còn kết quả chưa xác định khiến tỷ lệ chưa đủ căn cứ, hệ thống cần nêu rõ giới hạn của tiêu chí này.

### 4.5. Nợ môn và chậm tiến độ khác nhau thế nào?

**Nợ học phần tại mốc xét** xét kết quả không đạt và phần nghĩa vụ chưa được giải quyết sau học lại, thay thế tự chọn phù hợp hoặc công nhận có căn cứ. Không cộng mãi tất cả lần trượt trong lịch sử.

**Chậm tiến độ** xét yêu cầu phải hoàn thành đến một mốc của chương trình. Môn chưa từng đăng ký cũng có thể khiến sinh viên chậm tiến độ, nhưng không vì vậy mà được coi là đã trượt môn đó.

Các nhóm tự chọn phải theo cấu trúc chương trình. Không bắt sinh viên học lại mọi môn tự chọn từng không đạt nếu nghĩa vụ lựa chọn đã được đáp ứng hợp lệ; cũng không dùng tín chỉ tự chọn bất kỳ để xóa môn bắt buộc.

### 4.6. Ngưỡng theo dõi nội bộ

Mã nguồn có ngưỡng mặc định để theo dõi nợ tín chỉ và chậm tiến độ:

| Chỉ số | Cần chú ý từ | Nguy cơ cao từ |
|---|---|---|
| Nợ tín chỉ | 13 TC | 19 TC |
| Mức thiếu tín chỉ tiến độ được đánh giá | 4 TC | 12 TC |

Đây là ngưỡng nội bộ có thể cấu hình, khác với ngưỡng học vụ “nợ trên 24 TC”. Các dấu hiệu GPA thấp/giảm, tỷ lệ không đạt theo dõi sớm và không đạt nhiều lần còn phụ thuộc cấu hình bật/tắt. Không lấy giá trị gợi ý trên màn hình cấu hình làm bằng chứng rằng tiêu chí đang được bật.

Hệ thống còn xem môn bắt buộc đến hạn chưa hoàn thành; đủ tổng tín chỉ không tự loại bỏ dấu hiệu chậm tiến độ.

### 4.7. Phân loại và cách đọc kết quả

| Kết quả người dùng thấy | Cách hiểu |
|---|---|
| Chưa ghi nhận nguy cơ | Chưa thấy dấu hiệu đạt ngưỡng trong phần đã đánh giá; không bảo đảm mọi tiêu chí đều đã đánh giá được. |
| Cần theo dõi | Có dấu hiệu cần chú ý như sát ngưỡng, vắng thi hoặc chậm đến mức theo dõi. |
| Nguy cơ cao | Có tiêu chí vượt ngưỡng học vụ hoặc mức nguy cơ cao của tiến độ, nợ, đăng ký/bối cảnh được áp dụng. |
| Chưa đủ dữ liệu | Chưa có đủ căn cứ đánh giá để đưa ra phân loại phù hợp; phải xem rõ tiêu chí và nguyên nhân. |

Cần đọc **mức ưu tiên**, **nguyên nhân** và **mức độ đánh giá được các tiêu chí** cùng nhau. Một sinh viên có đủ căn cứ vượt ngưỡng ở một tiêu chí vẫn cần được chú ý dù tiêu chí khác chưa đánh giá được. Không lấy phần chưa đánh giá được để xóa kết luận đã có căn cứ.

Nếu cùng tỷ lệ đã được xác định vượt ngưỡng học vụ, giao diện không cần lặp thêm một thẻ theo dõi sớm cho chính tỷ lệ đó. Tín hiệu độc lập như VT vẫn được giữ để giải thích nguyên nhân và cách hỗ trợ.

Theo dõi trong kỳ sử dụng kết quả hiện có và chưa coi điểm chưa chốt là kết luận học vụ đã hoàn tất. Kỳ hè được phân biệt với kỳ chính, không tự hợp nhất để tạo một kỳ cảnh báo học vụ mới khi chưa có căn cứ áp dụng.

### 4.8. Từ cảnh báo đến hỗ trợ

1. Chọn học kỳ, phạm vi lớp/khóa và nhóm cần theo dõi.
2. Mở sinh viên, đọc nguyên nhân, số liệu, ngưỡng so sánh và bảng điểm liên quan.
3. Kiểm tra bối cảnh: có VT, học lại, chuyển ngành, bảo lưu hoặc quyết định nào ảnh hưởng không?
4. Trao đổi với sinh viên để biết nguyên nhân thực tế; không suy nguyên nhân cá nhân chỉ từ điểm số.
5. Ghi nhận người phụ trách, nội dung hỗ trợ và lịch theo dõi khi cần.
6. Theo dõi việc thực hiện, cập nhật hoạt động và xem kết quả học tập mới ở lần đánh giá phù hợp.

| Nguyên nhân | Hướng hỗ trợ có thể thực hiện |
|---|---|
| GPA thấp hoặc giảm | Trao đổi khó khăn, điều chỉnh kế hoạch học, theo dõi kỳ tiếp theo. |
| Môn bắt buộc chưa hoàn thành | Kiểm tra môn tiên quyết và khả năng mở lớp; lên kế hoạch đăng ký. |
| VT | Xem từng môn và kết quả Trường xác định để hướng dẫn thi bổ sung hoặc học lại theo quy định áp dụng. |
| Không đạt nhiều lần | Rà soát cách học, khối lượng đăng ký và nhu cầu hỗ trợ học thuật. |
| Không đăng ký | Kiểm tra tình trạng học, quyết định và liên hệ làm rõ; không tự kết luận bỏ học. |

“Đã hỗ trợ xong” không đồng nghĩa điểm đã tăng hoặc mọi nguy cơ đã hết. Nhật ký hỗ trợ và kết quả học tập là hai loại thông tin riêng.

## 5. Liên kết chức năng

```text
Tiến độ đào tạo → Chỉ ra yêu cầu đến hạn chưa hoàn thành
                         ↓
Cảnh báo học tập → Giải thích dấu hiệu, xác định mức ưu tiên hỗ trợ
                         ↓
Dự kiến tốt nghiệp → Bổ sung danh sách yêu cầu toàn chương trình còn thiếu
                         ↓
Cố vấn lập kế hoạch, ghi nhận hỗ trợ và theo dõi kết quả tiếp theo
```

Luồng này mô tả cách người dùng phối hợp ba chức năng, không có nghĩa máy chủ luôn chạy cả ba theo đúng thứ tự mỗi lần mở trang. Chúng dùng chung dữ liệu chuẩn nhưng có bộ quy tắc và phạm vi đánh giá riêng.

## 6. Trường hợp đặc biệt

| Trường hợp | Cách xử lý để tránh hiểu nhầm |
|---|---|
| VT nhưng kết quả đã rõ | Giữ VT là thông tin vắng thi; đạt/không đạt theo Trường. Nếu kết quả là không đạt, tín chỉ có thể tham gia phép tính tương ứng; VT không tự làm tiêu chí thành thiếu dữ liệu. |
| VT và không có điểm số dạng số | Không tự tạo điểm 0, F hoặc tính lại GPA. Có kết quả đạt/không đạt rõ vẫn phải dùng đúng kết quả đó. |
| Đang học lại môn đã không đạt | Giữ nghĩa vụ chưa hoàn thành đến khi có kết quả đạt; ghi riêng phần đang học lại/chờ kết quả. |
| Đang học cải thiện môn đã đạt | Không làm mất tín chỉ đã hoàn thành và không biến lượt cải thiện chưa có kết quả thành một lần trượt mới. |
| Chuyển trường đến | Dùng mốc tiếp nhận và phần Trường công nhận; không coi thời gian trước khi vào Trường là bỏ đăng ký. |
| Chuyển ngành, môn khác mã | Theo đúng chương trình và căn cứ công nhận. Không tự quy đổi vì tên giống nhau. |
| Học ghép/học bù ở lớp khóa dưới | Giữ mã và kỳ học thực tế. Môn đang chờ kết quả không tự tạo nợ mới và chưa xóa nghĩa vụ cũ. |
| Môn tự chọn từng không đạt | Xem nghĩa vụ lựa chọn còn thiếu thật sự, không mặc định phải học lại tất cả môn từng trượt khi đã đáp ứng nhóm hợp lệ. |
| Không đăng ký một kỳ | Phân biệt có căn cứ xác nhận 0 tín chỉ đăng ký với việc chưa xác định được đăng ký. Kiểm tra bảo lưu và thời điểm nhập học trước khi cảnh báo. |
| Không đăng ký nhiều kỳ | Xét chuỗi kỳ chính phù hợp và quyết định liên quan. Là dấu hiệu cần xử lý, chưa tự chứng minh sinh viên đã thôi học. |
| Bảo lưu/nghỉ tạm thời | Áp dụng theo quyết định và thời gian hiệu lực, không theo dõi như sinh viên đang học bình thường; hồ sơ hỗ trợ hiện tại có kiểm soát theo tình trạng. |
| Thôi học/chuyển đi/rời lớp | Không tiếp tục đưa vào hàng chờ hỗ trợ hiện tại khi tình trạng có hiệu lực; giữ dữ liệu lịch sử. |
| Có nhiều quyết định cảnh báo/cứu xét | Đọc số quyết định, kỳ và hiệu lực. Không tự ban hành quyết định thôi học chỉ từ số lượng cảnh báo. |
| Có thông báo cần kiểm tra | Nêu rõ hệ thống còn vướng ở ghép mã, mốc, quy tắc hay tiêu chí nào. Không khẳng định nguồn Trường thiếu dữ liệu chỉ vì ứng dụng chưa xử lý xong. |

## 7. Triển khai kỹ thuật

### 7.1. Luồng xử lý

```text
Chọn kỳ và chính sách → Kiểm tra quyền, phạm vi sinh viên
                                  ↓
Lấy kết quả và quyết định đúng mốc → Tính các chỉ số có đủ căn cứ
                                  ↓
Đối chiếu từng tiêu chí → Tổng hợp mức ưu tiên, nguyên nhân, giới hạn
                                  ↓
Lưu đợt đánh giá → Hiển thị và xuất báo cáo theo quyền
                                  ↓
Ghi nhận hỗ trợ, phân công, hoạt động và theo dõi kết quả tiếp theo
```

**API** là các địa chỉ giao diện dùng để yêu cầu máy chủ lấy/tính dữ liệu. **Cơ sở dữ liệu** lưu hồ sơ, điểm, quy tắc, kết quả cảnh báo và hoạt động hỗ trợ. **Module** là nhóm mã phụ trách một việc. **Thuật toán** đang dùng là bộ quy tắc có số liệu và lời giải thích; không phải mô hình học máy dự đoán xác suất bỏ học.

### 7.2. Mã nguồn và dữ liệu chính

| Thành phần | Mã nguồn tiêu biểu |
|---|---|
| Trang cảnh báo | [reports/page.tsx](../../apps/frontend/app/(dashboard)/reports/page.tsx). |
| Chi tiết nguyên nhân và hỗ trợ | [StudentWarningWorkspace.tsx](../../apps/frontend/components/warnings/StudentWarningWorkspace.tsx). |
| Đợt đánh giá và tổng hợp | [academic-warnings.ts](../../apps/backend/lib/services/academic-warnings.ts). |
| Định nghĩa chính sách | [academic-warning-policy.ts](../../apps/backend/lib/services/academic-warning-policy.ts). |
| Quy tắc đối chiếu học vụ | [academic-warning-qd600-rules.ts](../../apps/backend/lib/services/academic-warning-qd600-rules.ts). |
| Tỷ lệ không đạt và phân loại trình độ năm | [academic-warning-capabilities.ts](../../apps/backend/lib/services/academic-warning-capabilities.ts). |
| Nợ học phần | [academic-debt.ts](../../apps/backend/lib/services/academic-debt.ts). |
| Tín hiệu theo dõi sớm | [early-warning-signals.ts](../../apps/backend/lib/services/early-warning-signals.ts). |
| Bối cảnh đăng ký và quyết định | [academic-standing-rules.ts](../../apps/backend/lib/services/academic-standing-rules.ts). |
| Theo dõi hiện tại và lịch sử hỗ trợ | [early-warning-monitoring.ts](../../apps/backend/lib/services/early-warning-monitoring.ts), [warning-actions.ts](../../apps/backend/lib/services/warning-actions.ts). |

Trong [schema.prisma](../../apps/backend/prisma/schema.prisma), các nhóm dữ liệu gồm chính sách (`AcademicWarningPolicy`), đợt đánh giá (`AcademicWarningRun`), kết quả sinh viên (`AcademicWarningStudentResult`), nguyên nhân (`AcademicWarningReason`), kết quả nhóm (`AcademicWarningGroupResult`) và hồ sơ/sự kiện hỗ trợ (`WarningAction`, `WarningActionEvent`). Chúng liên kết với dữ liệu học tập và quyết định của sinh viên.

### 7.3. Các địa chỉ trao đổi dữ liệu tiêu biểu

Tiền tố chung: `/api/v1`.

| Địa chỉ | Công dụng |
|---|---|
| `GET /reports/academic-warnings` | Lấy dữ liệu báo cáo cảnh báo. |
| `GET /academic-warnings/runs` | Xem các đợt đánh giá. |
| `POST /academic-warnings/runs` | Tạo đợt đánh giá theo quyền. |
| `GET /academic-warnings/runs/[runId]/students/[studentId]` | Xem kết quả một sinh viên trong một đợt. |
| `GET /academic-warnings/students/[studentId]/monitoring` | Xem thông tin theo dõi hiện tại. |
| `/academic-warnings/policies/early-warning` | Xem/cập nhật ngưỡng theo dõi sớm theo quyền. |
| `/academic-warnings/interventions` | Tra cứu hồ sơ hỗ trợ; các địa chỉ con phục vụ hoạt động, phân công và theo dõi theo quyền. |
| `/academic-warnings/actions` | Tạo/tra cứu và cập nhật hành động hỗ trợ qua các địa chỉ tương ứng, theo quyền. |

Kết quả đợt đánh giá được gắn với học kỳ, chính sách, phiên bản và bằng chứng để truy lại lý do. Theo dõi hiện tại và kết quả học kỳ đã lưu được phân biệt. Thông tin mới có thể cần một lần đánh giá mới; ghi chú của cố vấn không tự sửa điểm hoặc xóa nguyên nhân của một đợt cũ.

## 8. Câu hỏi phản biện và cách trả lời

| Câu hỏi | Gợi ý trả lời |
|---|---|
| Cảnh báo ở đây có phải quyết định chính thức không? | Không. Hệ thống đối chiếu và hỗ trợ ưu tiên xử lý; quyết định của Trường là dữ liệu riêng có số, ngày và phạm vi áp dụng. |
| Tại sao VT không tự là điểm F? | Vì VT mô tả vắng thi. Kết quả đạt/không đạt và GPA đã có từ hệ thống Trường; ứng dụng phải giữ đúng ý nghĩa đó. |
| Đúng 50% không đạt có vượt ngưỡng trên 50% không? | Không. Phải phân biệt “trên” với “từ”. Các ngưỡng theo dõi nội bộ có thể khác. |
| Đúng 24 TC nợ đã vượt ngưỡng trên 24 TC chưa? | Chưa theo tiêu chí đó; vẫn có thể thuộc nhóm cần theo dõi hoặc nguy cơ cao theo ngưỡng nội bộ. |
| Vì sao không cộng tất cả môn từng trượt thành nợ? | Vì có môn đã học lại đạt, được công nhận hoặc nghĩa vụ tự chọn đã được đáp ứng. Cần xét nợ còn lại tại mốc. |
| Không đăng ký có phải bỏ học không? | Chưa thể kết luận. Cần kiểm tra bảo lưu, tiếp nhận, tình trạng hiện tại và bằng chứng đăng ký. |
| Thiếu một tiêu chí có làm mất mọi cảnh báo không? | Không. Tiêu chí có đủ căn cứ vẫn được dùng; phần chưa đánh giá được phải hiển thị riêng, rõ nguyên nhân. |
| Hệ thống có dự đoán sinh viên chắc chắn bỏ học không? | Không. Phiên bản đang mô tả dùng quy tắc và dấu hiệu đã có để hỗ trợ theo dõi. |
| Vì sao nguy cơ cao nhưng chưa có quyết định cảnh báo của Trường? | Vì nguy cơ cao còn có thể đến từ ngưỡng nội bộ về nợ, tiến độ hoặc tình trạng đăng ký. Phải đọc đúng nguồn của từng tiêu chí. |
| Đã đóng hồ sơ hỗ trợ có xóa cảnh báo không? | Không. Hoàn tất công việc hỗ trợ và cải thiện kết quả học tập là hai trạng thái khác nhau. |
| Có sử dụng điểm rèn luyện trong phạm vi này không? | Chưa. Tài liệu tập trung cảnh báo học tập theo phạm vi đã thống nhất; khả năng cấu hình trong mã nguồn không đồng nghĩa đã đưa vào sử dụng. |
