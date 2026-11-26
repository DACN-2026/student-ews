# Chức năng Dự kiến tốt nghiệp

Tài liệu dành cho người mới tìm hiểu hệ thống và người chuẩn bị trình bày, bảo vệ đồ án. Nội dung được đối chiếu với mã nguồn ngày 18/10/2026. Các ví dụ là tình huống giả định. Ngưỡng đánh giá thực tế phải lấy theo cấu hình của chương trình được chọn.

## 1. Tổng quan

### Mục tiêu

Chức năng **Dự kiến tốt nghiệp** trả lời câu hỏi: **“Theo dữ liệu và điều kiện đang áp dụng, sinh viên đã đáp ứng những gì và còn phải hoàn thành gì để được xem xét tốt nghiệp?”**

Chức năng giúp cố vấn học tập, giáo vụ và ban chủ nhiệm khoa phát hiện sớm môn còn thiếu, nhóm tự chọn chưa đủ, điểm trung bình chưa đạt yêu cầu hoặc điều kiện đang chờ hoàn thành/xác nhận. Nhờ đó, người phụ trách có thể hướng dẫn trước khi đến đợt xét tốt nghiệp.

Đây là kết quả hỗ trợ rà soát. Công nhận tốt nghiệp chính thức thuộc thẩm quyền của Trường. Tên “dự kiến” cũng không có nghĩa hệ thống bảo đảm sinh viên sẽ tốt nghiệp vào một ngày cụ thể.

### Thuật ngữ cơ bản

| Từ ngữ | Cách hiểu đơn giản |
|---|---|
| Học phần | Một môn học. |
| Tín chỉ, viết tắt TC | Đơn vị đo khối lượng học tập. |
| Chương trình đào tạo, viết tắt CTĐT | Danh mục môn và các yêu cầu phải hoàn thành của chương trình. |
| GPA tích lũy hệ 4 | Điểm trung bình tích lũy theo thang 4 do Trường cung cấp. |
| Nhóm tự chọn | Nhóm môn được lựa chọn, có yêu cầu tín chỉ riêng. |
| Đợt đánh giá | Một lần hệ thống đánh giá một phạm vi sinh viên, tại một học kỳ, theo bộ điều kiện xác định. |

**Dữ liệu Trường là dữ liệu chuẩn.** Hệ thống sử dụng kết quả đó để đối chiếu yêu cầu; không tự cho sinh viên qua môn, sửa điểm hoặc suy ra hai môn tương đương chỉ vì trùng tên.

## 2. Tiến độ đào tạo

Tiến độ đào tạo cho biết sinh viên đang theo kịp **mốc trong lộ trình** hay không. Dự kiến tốt nghiệp kiểm tra **toàn bộ yêu cầu của chương trình**.

Ví dụ, sinh viên năm hai đã hoàn thành đủ các yêu cầu đến hết năm hai có thể đang đúng tiến độ, nhưng chưa hoàn thành các môn năm ba và năm tư. Vì vậy, kết quả đúng tiến độ không đủ để kết luận đạt yêu cầu tốt nghiệp.

Dự kiến tốt nghiệp kế thừa dữ liệu chương trình, kết quả học phần và kết quả đánh giá hoàn thành phù hợp với kỳ xét. Không lấy riêng cột chênh lệch tín chỉ của trang tiến độ để tính số tín chỉ còn thiếu tốt nghiệp.

Xem mô tả riêng tại [Tiến độ đào tạo](01-tien-do-dao-tao.md).

## 3. Dự kiến tốt nghiệp

### 3.1. Dữ liệu đầu vào

| Dữ liệu | Mục đích |
|---|---|
| Sinh viên, khóa, lớp, chương trình áp dụng | Chọn đúng người và đúng yêu cầu đào tạo. |
| Cấu trúc chương trình, môn bắt buộc và nhóm tự chọn | Xác định những gì phải hoàn thành. |
| Quy tắc tốt nghiệp của chương trình | Xác định ngưỡng tổng tín chỉ, tín chỉ bắt buộc/tự chọn, GPA và điều kiện được áp dụng. |
| Kết quả học phần và kết quả chuyển/miễn | Xác định phần đã hoàn thành có căn cứ. |
| Đăng ký đang học, chưa có kết quả | Phân biệt phần đang hoàn thiện với phần chưa có phương án đáp ứng. |
| GPA tích lũy do Trường cung cấp | Đối chiếu ngưỡng điểm trung bình. |
| Kết quả Giáo dục thể chất và Giáo dục quốc phòng, thông tin công nhận | Đánh giá các điều kiện này theo quy tắc áp dụng. |
| Học kỳ đánh giá và tình trạng sinh viên | Giới hạn thời gian và phạm vi đánh giá. |

### 3.2. Điều kiện đang được kiểm tra

| Điều kiện | Cách đánh giá |
|---|---|
| Xác định đúng chương trình | Hồ sơ sinh viên phải ghép đúng với chương trình được đánh giá. |
| Hoàn thành cấu trúc chương trình | Đủ môn bắt buộc và đáp ứng yêu cầu các nhóm tự chọn. |
| Tổng tín chỉ | Đối chiếu tín chỉ được tính vào chương trình với mức yêu cầu. |
| Tín chỉ bắt buộc | Đối chiếu mức yêu cầu, đồng thời vẫn kiểm tra từng môn bắt buộc. |
| Tín chỉ tự chọn | Đủ mức yêu cầu chung và đúng yêu cầu từng nhóm. |
| GPA tích lũy hệ 4 | So sánh số liệu Trường cung cấp với ngưỡng của chương trình. |
| Giáo dục thể chất | Dùng kết quả học phần hoặc thông tin công nhận có căn cứ, theo quy tắc áp dụng. |
| Giáo dục quốc phòng và an ninh | Dùng kết quả học phần hoặc thông tin công nhận có căn cứ, theo quy tắc áp dụng. |

**Phiên bản hiện tại không dùng điểm rèn luyện trong Dự kiến tốt nghiệp.** Dữ liệu rèn luyện vẫn có ở Hồ sơ sinh viên nhưng không quyết định kết quả chức năng này.

Không nên mô tả rằng phiên bản hiện tại đã đánh giá đầy đủ ngoại ngữ, kỷ luật hoặc tình trạng pháp lý: một số trường thông tin có trong cấu trúc dữ liệu, nhưng chưa được đưa thành các bước kiểm tra chính trong phần đánh giá đang mô tả. Có cột lưu dữ liệu không đồng nghĩa đã có chức năng đánh giá hoàn chỉnh.

### 3.3. Cách tính phần học tập còn thiếu

1. Lấy đúng danh mục chương trình và quy tắc của khóa/chương trình được chọn.
2. Giới hạn kết quả học tập, công nhận theo mốc đánh giá.
3. Ghép từng kết quả vào môn phù hợp; không cộng lặp một môn qua nhiều lần học.
4. Liệt kê môn bắt buộc chưa hoàn thành.
5. Tính tín chỉ còn thiếu của từng nhóm tự chọn, sau đó tổng hợp theo yêu cầu chương trình.
6. Tách phần đã đạt, đang học/chờ kết quả và phần vẫn còn thiếu kể cả khi hoàn thành các môn đang học.
7. Kết hợp với GPA và các điều kiện khác đang áp dụng để đưa ra một kết quả tổng hợp.

Công thức giải thích đơn giản cho một nhóm tự chọn:

```text
Tín chỉ được tính cho nhóm = Phần tín chỉ đã đạt, tối đa bằng yêu cầu của nhóm
Tín chỉ nhóm còn thiếu = Yêu cầu của nhóm − Tín chỉ được tính cho nhóm
```

Ví dụ: nhóm A cần 6 TC, sinh viên đạt 9 TC; nhóm B cần 6 TC, sinh viên đạt 3 TC. Nhóm A đã đủ, nhưng nhóm B vẫn thiếu 3 TC. Không dùng 3 TC dư ở nhóm A để tự động xóa yêu cầu của nhóm B.

Tổng số tín chỉ trên bảng điểm của Trường và tín chỉ được dùng để đáp ứng chương trình có thể khác nhau do phạm vi môn, môn điều kiện hoặc giới hạn nhóm lựa chọn. Hệ thống phải giải thích phạm vi này, không sửa số liệu tổng hợp của Trường cho khớp.

### 3.4. Kết quả từng điều kiện

Mỗi điều kiện có một trong bốn kết quả:

| Kết quả chi tiết | Ý nghĩa |
|---|---|
| Đạt | Đã có căn cứ đáp ứng yêu cầu tại mốc xét. |
| Không đạt | Có căn cứ xác định chưa đáp ứng yêu cầu. |
| Đang chờ | Đang học, chờ kết quả hoặc chờ hoàn thành/xác nhận điều kiện. |
| Chưa thể đánh giá | Hệ thống chưa xác định đủ quy tắc hoặc căn cứ áp dụng để kết luận điều kiện này. |

### 3.5. Năm kết quả tổng hợp trên giao diện

| Kết quả | Khi nào xuất hiện? | Người phụ trách cần làm gì? |
|---|---|---|
| **Đủ yêu cầu** | Các điều kiện được đánh giá đều đạt. | Rà soát hồ sơ phục vụ quy trình xét chính thức. |
| **Đang hoàn thiện** | Không có điều kiện không đạt hoặc chưa thể đánh giá, nhưng còn phần học tập đang chờ kết quả. | Theo dõi môn đang học và cập nhật đánh giá sau khi có kết quả. |
| **Chờ bổ sung điều kiện** | Phần học tập không còn vướng kết quả chờ, nhưng còn điều kiện khác đang chờ hoàn thành/xác nhận. | Hướng dẫn bổ sung hoặc xác nhận đúng điều kiện được nêu. |
| **Còn thiếu** | Có ít nhất một điều kiện đã xác định không đạt. | Xem rõ môn, tín chỉ hoặc GPA chưa đáp ứng để lập kế hoạch. |
| **Cần kiểm tra điều kiện** | Chưa có điều kiện xác định không đạt, nhưng có điều kiện chưa thể đánh giá. | Kiểm tra quy tắc, mã học phần, phạm vi hoặc căn cứ công nhận được nêu trong chi tiết. |

Thứ tự tổng hợp trong mã nguồn là: **có điều kiện không đạt → có điều kiện chưa thể đánh giá → chờ phần học tập → chờ điều kiện khác → đủ yêu cầu**. Vì vậy, một sinh viên có cả môn đang chờ điểm và một yêu cầu chắc chắn chưa đáp ứng vẫn có thể nằm ở nhóm “Còn thiếu”. Các vướng mắc khác vẫn cần đọc trong chi tiết.

### 3.6. Ví dụ phân biệt “đang hoàn thiện” và “còn thiếu”

Giả sử các điều kiện khác đều đạt:

- Sinh viên A còn một môn bắt buộc 3 TC, đã đăng ký và đang chờ kết quả. Nếu phần chờ này đủ đáp ứng yêu cầu còn lại thì phần học tập có thể được xác định là đang hoàn thiện, chưa cộng môn đó vào tín chỉ đã đạt.
- Sinh viên B còn hai môn bắt buộc, nhưng chỉ đang học một môn. Môn còn lại chưa có kết quả đạt và không được phần đang học đáp ứng. Khi đó vẫn có căn cứ xác định còn thiếu.
- Sinh viên C đã đủ môn và tín chỉ nhưng GPA dưới mức yêu cầu vẫn chưa đủ yêu cầu. Không dự đoán rằng học cải thiện sau này chắc chắn làm GPA đạt ngưỡng.

## 4. Cảnh báo học tập

Cảnh báo học tập giúp xác định sinh viên cần được hỗ trợ sớm; Dự kiến tốt nghiệp chỉ rõ yêu cầu còn phải hoàn thành.

Một sinh viên chưa đủ tốt nghiệp vì đang học năm hai chưa chắc có nguy cơ học tập. Ngược lại, sinh viên gần đủ chương trình có thể vẫn cần hỗ trợ nếu GPA giảm mạnh hoặc có môn nợ kéo dài.

Không biến toàn bộ sinh viên “Còn thiếu” thành nhóm nguy cơ cao. Cần xét giai đoạn học, mốc đánh giá và nguyên nhân cụ thể.

Xem mô tả riêng tại [Cảnh báo học tập](03-canh-bao-hoc-tap.md).

## 5. Liên kết chức năng

| Chức năng | Câu hỏi trả lời | Thông tin hỗ trợ cho tốt nghiệp |
|---|---|---|
| Tiến độ đào tạo | Đến mốc này đã theo kịp chưa? | Môn đến hạn còn thiếu, tiến độ nhóm, kết quả hoàn thành. |
| Dự kiến tốt nghiệp | Còn phải đáp ứng gì của toàn chương trình? | Danh sách yêu cầu đạt, đang chờ và còn thiếu. |
| Cảnh báo học tập | Ai cần hỗ trợ sớm, vì sao? | Nguyên nhân và mức ưu tiên để cố vấn triển khai hỗ trợ. |

Luồng sử dụng thường gặp: **phát hiện sinh viên chậm tiến độ → xem yêu cầu tốt nghiệp còn thiếu → lập kế hoạch học → ghi nhận hỗ trợ khi cần → đánh giá lại sau khi Trường cập nhật kết quả**.

Ba chức năng cần dùng cùng sinh viên, chương trình và mốc tương ứng. Không so sánh một kết quả lịch sử với một màn hình hiện tại rồi mặc định có sai lệch dữ liệu.

## 6. Trường hợp đặc biệt

| Trường hợp | Xử lý trong đánh giá tốt nghiệp |
|---|---|
| VT | Giữ thông tin vắng thi, dùng kết quả đạt/không đạt do Trường xác định. Không tự đổi VT thành F/0 hoặc tính lại GPA. |
| Đang học lại môn chưa đạt | Chưa cộng thành tín chỉ đã hoàn thành. Phân biệt phần chờ kết quả với phần còn thiếu ngoài các môn đang học. |
| Đang học cải thiện môn đã đạt | Không làm mất kết quả đạt đã có; không cộng thêm một lần tín chỉ. GPA dùng số liệu Trường cung cấp. |
| Chuyển ngành/chuyển trường đến | Áp dụng chương trình đúng và kết quả Trường công nhận, theo thời điểm có căn cứ. Không gộp mọi môn ngành cũ vào ngành mới. |
| Môn cùng tên, khác mã | Không tự thay thế. Cần quan hệ mã hoặc công nhận phù hợp trước khi dùng để đáp ứng chương trình. |
| Học ghép với khóa khác | Giữ mã và kỳ đăng ký thực tế; nếu đang chờ kết quả thì chưa cộng tín chỉ đạt hoặc tự ghép sang môn của chương trình. |
| Chứng chỉ/điều kiện được miễn | Dùng thông tin công nhận có căn cứ. Riêng bằng chứng hiện tại không có thời điểm không được tùy ý đưa ngược vào mọi kỳ lịch sử. |
| Chưa có xác nhận thể chất/quốc phòng | Phân biệt chờ xác nhận với đã có kết quả không đạt; không tự biến thành thiếu điểm rèn luyện hoặc lỗi toàn bộ dữ liệu học tập. |
| Không đăng ký học | Không có nghĩa đã thôi học. Phải xét tình trạng và kết quả thật; yêu cầu chưa hoàn thành vẫn được giữ. |
| Bảo lưu hoặc thôi học/rời lớp | Xét đúng phạm vi sinh viên đang theo dõi và thời gian hiệu lực; giữ hồ sơ lịch sử. |
| Chưa ghép được dữ liệu hoặc quy tắc | Chỉ rõ điều kiện chưa thể kết luận. Không mặc định dữ liệu Trường thiếu và không điền giá trị giả để chuyển sang đủ yêu cầu. |

## 7. Triển khai kỹ thuật

### 7.1. Luồng xử lý

```text
Chọn khóa, chương trình và học kỳ đánh giá
                 ↓
Kiểm tra quyền, phạm vi và điều kiện áp dụng
                 ↓
Lấy kết quả học tập/hoàn thành tại mốc xét
                 ↓
Kiểm tra từng điều kiện → tổng hợp một trạng thái cho mỗi sinh viên
                 ↓
Lưu đợt đánh giá và bằng chứng → hiển thị, lọc, xuất báo cáo theo quyền
```

“API” là địa chỉ để giao diện trao đổi dữ liệu với máy chủ. “Cơ sở dữ liệu” là nơi lưu hồ sơ và kết quả đánh giá. “Module” là nhóm mã phụ trách một việc. “Thuật toán” ở đây là các bước đối chiếu điều kiện có giải thích, không phải mô hình học máy dự đoán xác suất tốt nghiệp.

### 7.2. Mã nguồn chính

| Thành phần | Nơi triển khai |
|---|---|
| Danh sách, bộ lọc và tạo đợt đánh giá | [Trang Dự kiến tốt nghiệp](../../apps/frontend/app/(dashboard)/graduation-forecast/page.tsx). |
| Chi tiết môn, yêu cầu và khuyến nghị | [ForecastDetail.tsx](../../apps/frontend/components/graduation/ForecastDetail.tsx). |
| So khớp môn, tín chỉ, nhóm và phần còn thiếu | [graduation-forecast.ts](../../apps/backend/lib/services/graduation-forecast.ts). |
| Tạo đợt đánh giá, kiểm tra điều kiện, tổng hợp trạng thái | [graduation-evaluations.ts](../../apps/backend/lib/services/graduation-evaluations.ts). |
| Loại điểm rèn luyện khỏi phạm vi đánh giá | [graduation-criteria.ts](../../apps/backend/lib/services/graduation-criteria.ts). |

Các bảng quan trọng trong [schema.prisma](../../apps/backend/prisma/schema.prisma): `GraduationRule` lưu quy tắc; `StudentGraduationRequirement` lưu thông tin điều kiện; `GraduationEvaluation` lưu đợt; `GraduationEvaluationStudent` lưu kết quả sinh viên; `GraduationEvaluationDetail` lưu kết quả từng điều kiện. Các bảng học phần, điểm và hoàn thành chương trình cung cấp dữ liệu đầu vào.

### 7.3. Các địa chỉ trao đổi dữ liệu tiêu biểu

Tiền tố chung: `/api/v1`.

| Địa chỉ | Công dụng |
|---|---|
| `POST /graduation-evaluations/preview` | Kiểm tra phạm vi và mức sẵn sàng trước khi tạo đợt đánh giá. |
| `GET /graduation-evaluations` | Xem danh sách đợt đánh giá. |
| `POST /graduation-evaluations` | Tạo đợt đánh giá theo quyền. |
| `GET /graduation-evaluations/[evaluationId]/students` | Lấy danh sách kết quả sinh viên. |
| `GET /graduation-evaluations/[evaluationId]/students/[studentId]` | Xem chi tiết kết quả một sinh viên. |
| `GET /graduation-evaluations/[evaluationId]/export` | Xuất kết quả theo quyền. |

Kết quả được lưu cùng thông tin học kỳ, quy tắc và bằng chứng để giải thích lần đánh giá đó. Khi có điểm mới, cần kết quả đánh giá phù hợp mới; không coi bản đánh giá cũ tự động đại diện cho dữ liệu mới nhất.

## 8. Câu hỏi phản biện và cách trả lời

| Câu hỏi | Gợi ý trả lời |
|---|---|
| Đủ tổng tín chỉ đã đủ tốt nghiệp chưa? | Chưa chắc. Cần đúng môn bắt buộc, đúng nhóm tự chọn, GPA và các điều kiện đang áp dụng. |
| Vì sao không cộng mọi môn đã qua trên bảng điểm? | Không phải mọi môn đều đáp ứng chương trình hiện tại; còn có giới hạn nhóm và môn điều kiện. Dữ liệu gốc vẫn được giữ. |
| Vì sao môn đang học chưa được tính là đã đạt? | Đăng ký học chưa chứng minh hoàn thành. Hệ thống chỉ ghi nhận phần đang hoàn thiện để người dùng biết còn chờ gì. |
| GPA tương lai sau học cải thiện có được dự đoán không? | Không trong logic đang mô tả. Hệ thống dùng GPA tích lũy đã được Trường cung cấp tại mốc đánh giá. |
| Tại sao vẫn có nhóm cần kiểm tra điều kiện? | Vì chưa xác định đủ căn cứ cho một điều kiện. Hệ thống phải chỉ rõ nguyên nhân thay vì kết luận sai là đạt hoặc không đạt. |
| Có tính điểm rèn luyện không? | Không trong chức năng Dự kiến tốt nghiệp của phiên bản hiện tại. |
| Dữ liệu có trường ngoại ngữ thì đã xét ngoại ngữ chưa? | Chưa thể suy ra như vậy. Cần phân biệt trường lưu trữ và điều kiện thực sự được bộ đánh giá sử dụng. |
| Sinh viên năm hai bị ghi còn thiếu có phải bất thường không? | Không nhất thiết. Khi đối chiếu toàn chương trình, các môn tương lai vẫn chưa hoàn thành; cần đọc kết quả theo giai đoạn học. |
| Đủ yêu cầu trên hệ thống có được cấp bằng ngay không? | Không. Đó là kết quả hỗ trợ rà soát theo phạm vi đã đánh giá; Trường thực hiện quy trình và ban hành quyết định chính thức. |
