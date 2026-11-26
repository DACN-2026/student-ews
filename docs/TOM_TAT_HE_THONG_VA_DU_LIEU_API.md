# SEWS — Chức năng chính, tình huống dữ liệu và cấu trúc API

Đối chiếu mã nguồn và tài liệu APIdog ngày **02/11/2026**. SEWS là hệ thống theo dõi học vụ và cảnh báo sớm sinh viên Khoa Công nghệ Thông tin, Trường Đại học Đà Lạt.

**Nguyên tắc:** Đọc dữ liệu theo đúng tình huống nghiệp vụ của sinh viên. Ô điểm trống, không có đăng ký trong một kỳ hoặc học phần không có năm/kỳ không tự có nghĩa là thiếu dữ liệu. Kết quả học tập, điểm trung bình và quyết định do Trường cung cấp là căn cứ; hệ thống không tự gán điểm 0, tính lại GPA hoặc suy đoán tình trạng thôi học.

## 1. Các chức năng chính

| Chức năng | Nội dung chính |
|---|---|
| Quản lý và tra cứu sinh viên | Xem hồ sơ, lớp, khóa, CTĐT, bảng điểm, rèn luyện, quyết định và miễn giảm học phí. |
| Quản lý chương trình và kế hoạch đào tạo | Quản lý môn học, tín chỉ, môn bắt buộc/tự chọn và kế hoạch theo khóa, năm học, học kỳ. |
| Theo dõi tiến độ đào tạo | Đối chiếu kết quả đã đạt và đăng ký đang học với yêu cầu tại mốc đánh giá; xác định môn còn phải hoàn thành, tiến độ và nhu cầu học lại/học bù. |
| Dự kiến tốt nghiệp | Đánh giá tín chỉ, GPA tích lũy, môn bắt buộc, nhóm tự chọn và các điều kiện đầu ra theo cấu hình; chỉ rõ điều kiện đạt, chưa đạt hoặc đang chờ xác nhận. Đây là dự kiến, không thay quyết định tốt nghiệp của Trường. |
| Cảnh báo học tập | Đánh giá kết quả học tập, nợ tín chỉ, tiến độ, vắng thi, đăng ký và tình trạng học; phân mức nguy cơ để hỗ trợ sớm. Phân biệt cảnh báo do hệ thống tính với quyết định cảnh báo chính thức. |
| Theo dõi hỗ trợ sinh viên | Lập hồ sơ hỗ trợ, phân công người phụ trách, ghi hoạt động tư vấn, bằng chứng, lịch theo dõi và kết quả xử lý. |
| Thống kê và báo cáo | Tổng hợp theo sinh viên, lớp, khóa, CTĐT và học kỳ; xuất Excel/PDF trong phạm vi được cấp quyền. |
| Phân quyền | Quản lý tài khoản, vai trò, quyền và phân công cố vấn; kiểm tra cả quyền thao tác lẫn phạm vi dữ liệu trên máy chủ. |

**Lưu ý phạm vi hiện tại:** Điểm rèn luyện vẫn được lưu và tra cứu, nhưng tiêu chí rèn luyện toàn khóa đang được loại khỏi chức năng dự kiến tốt nghiệp trong mã nguồn hiện hành.

## 2. Các tình huống dữ liệu và cách xử lý

| Tình huống | Dấu hiệu/căn cứ | Cách xử lý |
|---|---|---|
| Chuyển ngành/chuyên ngành | CTĐT áp dụng, quyết định liên quan và kết quả được công nhận. | Đối chiếu theo CTĐT đang áp dụng; giữ kết quả cũ để tra cứu. Môn ngành cũ chỉ đáp ứng yêu cầu ngành mới khi có căn cứ công nhận/ánh xạ hợp lệ. |
| Chuyển trường đến | Quyết định tiếp nhận chuyển trường; kết quả chuyển/miễn. | Xác định mốc tiếp nhận cá nhân; các kỳ trước khi vào Trường không phải kỳ bỏ đăng ký. Công nhận kết quả đúng chương trình và thời điểm có hiệu lực. |
| Chuyển trường đi | Quyết định chuyển đi đã ký và có hiệu lực. | Ngừng theo dõi hiện tại từ mốc hiệu lực, giữ hồ sơ và lịch sử. Không nhầm với quyết định tiếp nhận chuyển trường. |
| Thôi học/buộc thôi học/xóa tên | Loại, tên, nội dung, số và ngày ký quyết định. | Loại khỏi phạm vi theo dõi hiện tại khi quyết định có hiệu lực; không xóa lịch sử điểm hoặc mặc định từ việc không đăng ký môn. |
| Bảo lưu/nghỉ học tạm thời | Quyết định nghỉ, khoảng thời gian áp dụng. | Ghi nhận thời gian tạm nghỉ, không đánh giá như sinh viên đang học bình thường. Không tự kết luận đã trở lại chỉ vì hết khoảng nghỉ dự kiến. |
| Trở lại học | Quyết định tiếp nhận trở lại/tiếp tục học. | Kết thúc trạng thái tạm nghỉ theo mốc hiệu lực; tiếp tục theo dõi và dùng lộ trình được xác nhận. |
| Quyết định bị hủy/thu hồi | Nội dung quyết định và thông tin xác minh. | Không áp dụng hiệu lực của quyết định đã bị thu hồi; vẫn giữ bản ghi nguồn để truy vết. |
| Vắng thi (`VT`) | Ký hiệu trong trường điểm, kết hợp `IsPass` và trạng thái kết quả nguồn. | Giữ thông tin vắng thi; đạt/không đạt căn cứ kết quả Trường. Không đổi `VT` thành F/0, không dùng để tự tính GPA và không tự suy ra hoãn thi. |
| Hoãn thi/thi bù | Cần căn cứ được duyệt và kết quả thay thế của Trường. | Không đồng nhất với `VT` hay `NotScore`. Tám API đang công bố không có cấu trúc phê duyệt hoãn thi riêng; tài liệu này không khẳng định hệ thống đã có quy trình quản lý đơn hoãn thi. |
| Đang học/chờ kết quả | `NotScore` có cờ đánh dấu. | Ghi nhận đăng ký và trạng thái chờ; chưa cộng vào tín chỉ đã đạt, không kết luận trượt chỉ vì chưa có điểm. |
| Có kết quả đạt/không đạt nhưng ô điểm số trống | `IsPass` đã xác định, kết hợp cờ chờ điểm và ký hiệu nguồn. | Sử dụng kết quả nghiệp vụ do Trường xác định. Không bắt buộc phải có điểm số để thừa nhận mọi kết quả và không điền điểm thay thế. |
| Học lại | Cùng yêu cầu học phần có nhiều lượt học. | Giữ từng lượt; kết quả đạt trong phạm vi mốc xét giải quyết nghĩa vụ môn đó. Tín chỉ hoàn thành chỉ tính một lần. |
| Học cải thiện | Đã đạt trước đó và có lượt học tiếp theo. | Giữ trạng thái đã hoàn thành khi lượt cải thiện còn chờ; GPA dùng số liệu Trường cung cấp. |
| Học ghép/học bù với khóa khác | Lớp học phần và kỳ học thực tế khác lộ trình lớp hành chính. | Giữ đăng ký thực tế; không đổi khóa hành chính chỉ vì học cùng khóa khác. Lộ trình tiến độ chỉ đổi khi được xác nhận. |
| Chuyển/miễn, ký hiệu `R`/`M` | `DiemChuyenMien`, `IsPass`, mã môn và quyết định liên quan. | Dùng bằng chứng công nhận theo quy tắc hiện có. `R` được xét theo mốc quyết định tiếp nhận/chuyển ngành; `M` của môn điều kiện có thể xác nhận điều kiện hiện tại theo quy tắc. Không tự gán các bản ghi này vào một kỳ học thông thường. |
| GDTC/GDQP | Kết quả từng học phần điều kiện. | Kiểm tra đủ các phần đã đạt: GDTC theo ba phần, GDQP theo bốn phần và mã tương ứng đã xác nhận. Không cộng các môn điều kiện này vào tổng tín chỉ học thuật 150 của bộ chuẩn đang áp dụng. |
| Sinh hoạt công dân (`SHCD`) | Mã/tên học phần nguồn. | Giữ dữ liệu nguồn; không đưa vào bảng điểm học thuật và tổng tín chỉ học thuật. |
| Môn cùng tên nhưng khác mã | `CurriculumID`/`MaHP` khác nhau. | Giữ mã nguồn; chỉ ghép tương đương khi có ánh xạ đã xác nhận đúng phạm vi CTĐT. Không gộp chỉ theo tên. |
| Không đăng ký môn trong kỳ | Đăng ký thực tế kết hợp tình trạng học và quyết định. | Phân biệt kỳ trước tiếp nhận, kỳ nghỉ được duyệt, đã thôi học và kỳ đang theo học. Không tự tạo điểm/GPA 0 hoặc kết luận thôi học. |
| Chưa có GPA tại kỳ xét | GPA kỳ trống, có thể gắn với kỳ chưa chốt/chưa có kết quả số. | Hiển thị chỉ số đó chưa có giá trị và chưa đánh giá tiêu chí cần GPA; các tiêu chí có căn cứ khác vẫn xử lý. Không coi toàn bộ hồ sơ là lỗi dữ liệu. |
| Học kỳ hè | `HK03` và cấu hình liên kết kỳ chính. | Giữ kỳ hè riêng trong lịch sử; khi xét cảnh báo sử dụng quan hệ kỳ hè–kỳ chính đã cấu hình, không coi hè là một kỳ chính độc lập. |
| Cảnh báo chính thức/cứu xét | Quyết định cảnh báo hoặc chấp thuận cứu xét, kỳ áp dụng. | Đọc đúng nội dung và thời điểm; theo dõi lịch sử chính thức riêng với mức nguy cơ do hệ thống tính. Cứu xét không tự biến kết quả học tập thành đạt. |
| Bản ghi lặp khi đồng bộ | Định danh sinh viên, học phần, kỳ, lớp học phần và nội dung nguồn. | Một môn có nhiều lượt học vẫn là nhiều lượt. Không ghi đè hai môn khác nhau vì cùng trống định danh lớp học phần; khóa lưu đã bao gồm mã học phần. |

## 3. API dữ liệu công bố trên APIdog

Nguồn: [Portal Online DLU Proxy — danh mục API](https://kg8vuz7mh4.apidog.io/llms.txt). APIdog mô tả các cấu trúc JSON, **không công bố sơ đồ bảng vật lý của cơ sở dữ liệu Trường**. Các “bảng dữ liệu API” dưới đây là nhóm bản ghi trả về; mục 4 chỉ ra bảng lưu tương ứng trong SEWS.

### 3.1. Quy ước kết nối và phản hồi

- Máy chủ: `https://quan-ly-dao-tao-api.nguyentronghieu.io.vn`.
- Bảy API nghiệp vụ dùng `POST /api/v1/<tên API>`, body JSON, header `Content-Type: application/json` và `X-API-KEY`.
- `GET /health` kiểm tra kết nối. Không ghi khóa API thực vào tài liệu dùng chung.
- Phản hồi nghiệp vụ gồm `status` (mã trạng thái do nguồn trả), `ok` (thành công hay không), `body` (dữ liệu). `ok=true` và danh sách rỗng là một kết quả cần đọc theo phạm vi truy vấn/nghiệp vụ, không tự kết luận mất dữ liệu.
- Ngày sinh thường là `dd/MM/yyyy`; năm học là `YYYY-YYYY`; học kỳ chuẩn là `HK01`, `HK02`, `HK03`. Ngày trong quyết định được bộ nhập đọc theo chuỗi nguồn.
- Nhiều điểm/tín chỉ/cờ là **chuỗi**. Bộ nhập nhận cờ `x`, `1`, `true`, `yes`; ô điểm trống giữ giá trị rỗng/null, không đổi thành 0. Riêng đọc kết quả `IsPass`, cờ không đánh dấu khác với trường null/không có.
- Các kiểu dưới đây theo schema APIdog. Trường khai báo `null` là trường chưa mô tả kiểu dữ liệu có giá trị; không có nghĩa trường đó vĩnh viễn chỉ nhận null. “Bắt buộc có trường” cũng không đồng nghĩa luôn có nội dung.

| API | Tham số JSON bắt buộc | Dữ liệu trả về/dùng để làm gì |
|---|---|---|
| `GET /health` | Không có body. | Ví dụ phản hồi có `app`, `db`: trạng thái ứng dụng và kết nối CSDL. Schema hiện chưa khai báo chi tiết hai trường. |
| `LayDanhSachSinhVienTheoLop` | `Id`: mã lớp. | `body[]`: danh sách hồ sơ sinh viên. |
| `LayBangDiemSinhVienTheoLop` | `YearStudy`: năm học; `TermId`: học kỳ; `Id`: mã lớp. | `body[]`: điểm trung bình, tín chỉ và rèn luyện tổng hợp theo lớp/kỳ. |
| `LayBangDiemRenLuyenTheoLop` | `YearStudy`: năm học; `TermId`: học kỳ; `Id`: mã lớp. | `body.CheckData`, `body.resultDanhSach[]`: thông tin rèn luyện. |
| `LayDanhSachQuyetDinh` | `p1`: mã sinh viên. | `body[]`: quyết định liên quan sinh viên. |
| `LayDanhSachMienGiamHocPhi` | `p1`: mã sinh viên. | `body[]`: quyết định/đối tượng miễn giảm học phí. |
| `LayBangDiemSinhVien` | `p1`: mã sinh viên; `p2`: mã CTĐT; `p3`, `p4`: hiện hệ thống đều truyền `ALL` để lấy toàn bộ. | `body[]`: bảng điểm phân theo năm và kỳ. APIdog chưa giải thích riêng ý nghĩa/bộ giá trị khác của `p3`, `p4`; không tự gán tên bộ lọc. |
| `LayDanhSachHocPhanTheoCTDT` | `p1`: mã CTĐT. | `body.tbStudyPrograms[]`, `groupSelection`, `groupSelection2`: danh mục học phần và nhóm lựa chọn. |

Các trường bao ngoài/danh sách được đọc như sau:

| Trường | Kiểu | Ý nghĩa |
|---|---|---|
| `status`, `ok`, `body` | số nguyên, boolean, mảng/đối tượng | Trạng thái do nguồn trả, cờ thành công và nội dung phản hồi nghiệp vụ. |
| `app`, `db` | chuỗi trong ví dụ | Trạng thái ứng dụng/CSDL trong [API health](https://kg8vuz7mh4.apidog.io/check-health-42667619e0.md). |
| `CheckData` | boolean | Cờ kiểm tra của phản hồi rèn luyện; nguồn chưa giải nghĩa điều kiện true/false. |
| `resultDanhSach` | mảng | Danh sách bản ghi rèn luyện. |
| `DanhSachDiem` | mảng | Danh sách các kỳ thuộc một nhóm năm trong bảng điểm cá nhân. |
| `DanhSachDiemHK` | mảng | Các lượt học/kết quả thuộc nhóm kỳ. |
| `tbStudyPrograms` | mảng | Các dòng học phần của CTĐT. |
| `groupSelection`, `groupSelection2` | mảng | Hai danh sách nhóm lựa chọn của CTĐT; schema chưa mô tả các trường phần tử. |

APIdog hiện liệt kê 10 lớp: `ITK46A/B`, `ITK47A/B/C`, `ITK48A/B`, `ITK49A/B/C`. Mã chương trình được công bố gồm `CQ22CT`, `CQ23CT`, `CQ24CT`, `CQ25CT`, cùng các nhánh `-PM`, `-MMT` của `CQ22CT` và `CQ23CT`. Danh sách này là phạm vi tài liệu nguồn, không phải giới hạn cố định cho mọi cấu hình nội bộ.

### 3.2. Bảng hồ sơ sinh viên — `body[]`

Nguồn: [API danh sách sinh viên][api-students]. Lưu chính vào `students`.

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `StudentID` | chuỗi | Mã sinh viên, dùng liên kết hồ sơ với điểm, quyết định và rèn luyện. |
| `FirstName` | chuỗi | Phần họ và tên đệm trong dữ liệu nguồn; không dịch máy móc thành “tên”. |
| `LastName` | chuỗi | Phần tên gọi trong dữ liệu nguồn. |
| `StudentName` | chuỗi | Chuỗi hiển thị gồm mã và họ tên, thường dạng `[MSSV] Họ tên`. |
| `StudentNameWithoutID` | chuỗi | Họ tên đầy đủ không kèm mã sinh viên. |
| `BirthDay` | chuỗi | Ngày sinh; dùng thông tin hồ sơ/đối chiếu người học. |
| `BirthPlace` | chuỗi | Nơi sinh. |
| `Gender` | chuỗi | Giới tính theo nguồn. |
| `PermanentResidence` | chuỗi | Địa chỉ thường trú. |
| `ClassStudentID` | chuỗi | Mã lớp hành chính. |
| `StudyProgramID` | chuỗi | Mã CTĐT áp dụng, dùng truy vấn và đối chiếu chương trình. |
| `ClassRoleID` | số nguyên | Mã vai trò trong lớp; giữ mã nguồn, APIdog chưa có bảng giải nghĩa từng giá trị. |
| `IsInClass` | boolean | Cờ thuộc lớp theo danh sách nguồn; tình trạng theo dõi hiện tại còn phải xét quyết định có hiệu lực. |

Schema request còn có trường tùy chọn `01M1BK9ZASXE0CT0T5SHZRQKMC` không được giải thích; request ví dụ và bộ nhập của SEWS không sử dụng trường này.

### 3.3. Bảng điểm tổng hợp theo lớp — `body[]`

Nguồn: [API điểm học tập theo lớp][api-class-grades]. Chủ yếu dùng đối chiếu; bộ nhập chính lấy điểm từ API chi tiết sinh viên.

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `STT` | số nguyên | Số thứ tự hiển thị, không phải khóa sinh viên. |
| `StudentID` | chuỗi | Mã sinh viên. |
| `HoLot` | chuỗi | Họ và tên đệm. |
| `FirstName` | chuỗi | Tên gọi trong endpoint này; cách đặt tên khác endpoint hồ sơ. |
| `BirthDay` | chuỗi | Ngày sinh. |
| `STC` | số nguyên | Chỉ số tín chỉ tổng hợp do nguồn trả; APIdog chưa nêu rõ là đăng ký hay đạt, không tự dùng thay `Dat_HK`. |
| `AverageScore` | số | Điểm trung bình học kỳ hệ 10. |
| `AverageScore4` | số | Điểm trung bình học kỳ hệ 4. |
| `AverageGatherScore` | số | Điểm trung bình tích lũy hệ 10 tại kỳ truy vấn. |
| `AverageGatherScore4` | số | Điểm trung bình tích lũy hệ 4 tại kỳ truy vấn. |
| `Ranks` | chuỗi | Xếp loại học tập do nguồn trả. |
| `BehaviorScore` | số nguyên | Điểm rèn luyện tổng hợp. |
| `BehaviorScoreRank` | chuỗi | Xếp loại rèn luyện. |

### 3.4. Bảng rèn luyện — `body.resultDanhSach[]`

Nguồn: [API điểm rèn luyện][api-conduct]. `body.CheckData` là cờ kiểm tra của nguồn; APIdog chưa giải thích điều kiện true/false, không dùng thay điểm chính thức.

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `Orders` | số nguyên | Thứ tự sinh viên trong danh sách. |
| `StudentID` | chuỗi | Mã sinh viên. |
| `FirstName` | chuỗi | Phần họ/tên đệm theo cách đặt tên của nguồn. |
| `LastName` | chuỗi | Tên gọi theo nguồn. |
| `BirthDay` | chuỗi | Ngày sinh. |
| `ClassStudentID` | chuỗi | Lớp hành chính. |
| `StudentScore` | số nguyên | Điểm sinh viên tự đánh giá. |
| `ClassScore` | số nguyên | Điểm đánh giá cấp lớp. |
| `DepartmentScore` | số nguyên | Điểm đánh giá cấp khoa/đơn vị. |
| `LastScore` | số nguyên | Điểm cuối cùng được nguồn cung cấp; không lấy điểm tự đánh giá để thay thế. |
| `StatusID` | số nguyên | Mã trạng thái xử lý/duyệt; APIdog chưa công bố ý nghĩa từng mã. |
| `UpdateDay` | chuỗi | Thời điểm cập nhật ở nguồn. |
| `UpdateStaff` | chuỗi | Người/cán bộ cập nhật ở nguồn. |

### 3.5. Bảng quyết định — `body[]`

Nguồn: [API quyết định sinh viên][api-decisions]. Dùng xác định các tình huống chuyển trường, nghỉ học, trở lại học, cảnh báo, cứu xét… theo nội dung và mốc hiệu lực.

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `StudentID` | chuỗi | Sinh viên chịu tác động của quyết định. |
| `YearStudy` | chuỗi | Năm học ghi nhận quyết định. |
| `TermID` | chuỗi | Học kỳ ghi nhận; nếu văn bản nêu kỳ áp dụng cụ thể thì cần đọc theo nội dung đó. |
| `DecisionTypeID` | số nguyên | Mã loại quyết định; liên kết danh mục loại quyết định. |
| `DecisionName` | chuỗi | Tên quyết định/loại quyết định từ nguồn. |
| `DecisionNumber` | chuỗi | Số văn bản, dùng nhận diện và tra cứu. |
| `DecisionAlias` | chuỗi | Tên/ký hiệu rút gọn của quyết định. |
| `SignDate` | chuỗi | Ngày ký; dùng kiểm tra thời điểm quyết định cùng kỳ/nội dung áp dụng. |
| `SignStaff` | chuỗi | Người ký quyết định. |
| `Reason` | chuỗi | Lý do ban hành. |
| `FullText` | chuỗi | Nội dung chi tiết; có thể chứa khoảng nghỉ, kỳ cảnh báo hoặc thông tin thu hồi. |
| `UpdateDate` | chuỗi | Ngày cập nhật ở nguồn. |
| `UpdateStaff` | null trong schema | Thông tin người cập nhật khi nguồn có cung cấp. |

### 3.6. Bảng miễn giảm học phí — `body[]`

Nguồn: [API miễn giảm học phí][api-fees]. Đây là chính sách miễn giảm, không phải bảng công nợ hoặc số tiền đã thanh toán.

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `StudentID` | chuỗi | Mã sinh viên hưởng chính sách. |
| `YearStudy` | chuỗi | Năm học áp dụng. |
| `TermID` | chuỗi | Học kỳ áp dụng. |
| `FeeObjectID` | số nguyên | Định danh bản ghi đối tượng miễn giảm ở nguồn. |
| `FeeObjectDicID` | chuỗi | Mã loại/diện miễn giảm. |
| `FeeObjectDicName` | chuỗi | Tên diện chính sách. |
| `Coefficient` | chuỗi | Mức/hệ số miễn giảm do nguồn trả; SEWS giữ chuỗi gốc và giá trị phần trăm đã chuẩn hóa. |
| `DecisionNumber` | chuỗi | Số quyết định làm căn cứ hưởng chính sách. |

### 3.7. Bảng điểm chi tiết sinh viên

Nguồn: [API bảng điểm chi tiết][api-student-grades]. Cấu trúc: `body[] → NamHoc + DanhSachDiem[] → HocKy + DanhSachDiemHK[]`. Mỗi phần tử `DanhSachDiemHK` là một lượt học/kết quả; các chỉ số tổng hợp kỳ có thể lặp lại trên nhiều dòng nên không cộng chúng theo số môn.

**Định danh, học phần và kỳ học:**

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `StudentID` | chuỗi | Mã sinh viên. |
| `StudyProgramID` | chuỗi | CTĐT của bản ghi, dùng giữ đúng phạm vi chương trình. |
| `CurriculumID` | chuỗi | Mã học phần; là thành phần khóa phân biệt môn, kể cả khi mã lớp học phần trống. |
| `CurriculumName` | chuỗi | Tên học phần nguồn. |
| `CurriculumNamePrint` | chuỗi | Tên học phần phục vụ hiển thị/in. |
| `EnglishCurriculumName` | chuỗi | Tên học phần bằng tiếng Anh. |
| `CurriculumGroupID` | chuỗi | Mã nhóm học phần nguồn. Không tự xem đây là đầy đủ cấu hình nhóm tự chọn. |
| `Credits` | chuỗi | Số tín chỉ của lượt học. |
| `StudyUnitID` | chuỗi | Mã đơn vị/lớp học phần ở nguồn. |
| `ScheduleStudyUnitID` | chuỗi | Định danh lịch/lớp học phần chi tiết; hỗ trợ phân biệt lượt học. |
| `YearStudy` | chuỗi | Năm học thực tế nếu có. |
| `TermID` | chuỗi | Mã kỳ thực tế; ưu tiên kỳ hợp lệ trong cấu trúc năm–kỳ hoặc trường này. |
| `NamHoc` | chuỗi | Trường năm/nhãn năm trong dòng; có thể là chỉ số nội bộ, không mặc định luôn là `YYYY-YYYY`. |
| `HocKy` | chuỗi | Trường kỳ/nhãn kỳ trong dòng; không tự xem mọi giá trị là số kỳ chuẩn. |
| `_TermID` | số nguyên | Chỉ số kỳ nội bộ của nguồn, không tự đổi thành `HK01/HK02/HK03`. |

**Điểm và kết quả học phần:**

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `DiemTK_10` | chuỗi | Điểm tổng kết hệ 10 hoặc ký hiệu đặc biệt như `VT`. |
| `DiemTK_4` | chuỗi | Điểm tổng kết hệ 4 hoặc ký hiệu đặc biệt. |
| `DiemTK_Chu` | chuỗi | Điểm chữ/ký hiệu kết quả từ nguồn. |
| `IsPass` | chuỗi | Cờ đạt do Trường xác định; dùng cùng trạng thái chờ và ký hiệu để đọc kết quả nghiệp vụ. |
| `IsGather` | chuỗi | Cờ tích lũy do nguồn cung cấp; giữ riêng với cờ đạt. |
| `NotScore` | chuỗi | Cờ chưa có điểm/đang chờ kết quả; không phải cờ hoãn thi. |
| `NotComputeAverageScore` | boolean | Kết quả không đưa vào tính điểm trung bình của nguồn. |
| `DiemChuyenMien` | chuỗi | Ký hiệu chuyển/miễn; quy tắc hiện tại xử lý `R`/`M` cùng bằng chứng đạt và công nhận. |
| `Note` | chuỗi | Ghi chú học phần/kết quả. |
| `NotPrint` | boolean | Cờ không in theo nguồn, không đồng nghĩa không công nhận kết quả. |
| `MD5` | null trong schema | Trường dấu vân tay bản ghi nguồn; SEWS có cột lưu nếu nguồn trả giá trị. |

**Chỉ số tổng hợp học kỳ và tích lũy:**

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `Dat_HK` | chuỗi | Số tín chỉ đạt của kỳ do nguồn cung cấp. |
| `TB_HK_10` | chuỗi | Điểm trung bình học kỳ hệ 10; lưu vào tổng hợp kỳ. |
| `TB_HK_4` | chuỗi | GPA học kỳ hệ 4; dùng tiêu chí cảnh báo cần GPA kỳ. |
| `TB_HK` | chuỗi | Giá trị tổng hợp học kỳ khác của nguồn; chưa mô tả thang đo, SEWS giữ trong payload. |
| `TongTC_DK_HK` | chuỗi | Tổng tín chỉ đăng ký kỳ theo nguồn. Bộ nhập hiện tổng hợp riêng tín chỉ đăng ký học thuật từ các lượt học, loại môn điều kiện. |
| `Dat_TL_HK` | chuỗi | Tín chỉ tích lũy đến kỳ. |
| `TB_TL_HK_10` | chuỗi | Điểm trung bình tích lũy hệ 10 đến kỳ. |
| `TB_TL_HK_4` | chuỗi | GPA tích lũy hệ 4 đến kỳ. |
| `TB_TL_HK` | chuỗi | Giá trị tích lũy đến kỳ khác; chưa có mô tả thang đo, không dùng thay trường hệ 4/hệ 10. |
| `TB_TL_TN` | chuỗi | Trường tổng hợp liên quan tích lũy tốt nghiệp theo tên nguồn; chưa có giải nghĩa chính thức, chưa dùng làm căn cứ độc lập. |
| `T_TC_TL_TN` | chuỗi | Trường tổng tín chỉ tích lũy tốt nghiệp theo tên nguồn; chưa có mô tả cách tính, giữ để đối chiếu. |
| `ToanKhoa` | chuỗi | Chỉ số toàn khóa do nguồn đặt tên; chưa xác định công thức/đơn vị, không thay tổng tín chỉ yêu cầu. |
| `TenXepLoai` | chuỗi | Tên xếp loại từ nguồn; bộ nhập lưu vào tổng hợp kỳ. |
| `DiemRenLuyenHK` | null trong schema | Điểm rèn luyện của kỳ khi có; dữ liệu rèn luyện chi tiết còn lấy từ API riêng. |

**Thông tin hồ sơ, chương trình, tốt nghiệp và trường phụ:** Các trường chưa dùng riêng vẫn được giữ trong `source_payload` để tra cứu, không tự gán ý nghĩa nghiệp vụ mới.

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `StudentName` | chuỗi | Họ tên sinh viên trong bảng điểm. |
| `StudentName_Eng` | chuỗi | Tên sinh viên theo định dạng tiếng Anh của nguồn. |
| `BirthDay` | chuỗi | Ngày sinh. |
| `GenderVN` | chuỗi | Giới tính bằng tiếng Việt. |
| `BirthPlace` | null trong schema | Nơi sinh khi có. |
| `BirthPlace_Eng` | chuỗi | Nơi sinh theo định dạng tiếng Anh. |
| `MobilePhone` | chuỗi | Số điện thoại liên hệ có trong bảng điểm; hiện giữ trong payload, chưa có cột điện thoại riêng ở bảng `students`. |
| `ClassStudentID` | chuỗi | Mã lớp hành chính. |
| `ClassStudentName` | chuỗi | Tên lớp hành chính. |
| `EnglishClassStudentName` | null trong schema | Tên lớp bằng tiếng Anh. |
| `StudyTypeName` | chuỗi | Tên hình thức đào tạo. |
| `OlogyID` | null trong schema | Mã ngành theo tên trường nguồn. |
| `OlogyName` | null trong schema | Tên ngành. |
| `OlogyEngName` | null trong schema | Tên ngành bằng tiếng Anh. |
| `ChuyenNganh` | null trong schema | Thông tin chuyên ngành. |
| `GraduateLevelID` | null trong schema | Mã trình độ đào tạo/văn bằng. |
| `GraduateLevelName` | null trong schema | Tên trình độ đào tạo/văn bằng. |
| `EnglishGraduateLevelName` | null trong schema | Tên trình độ bằng tiếng Anh. |
| `NgonNguDaoTao` | null trong schema | Ngôn ngữ đào tạo. |
| `ThoiGianDaoTao` | null trong schema | Thông tin thời gian đào tạo, chưa có mô tả đơn vị. |
| `CourseTime` | null trong schema | Trường thời gian khóa học của nguồn; chưa có mô tả định dạng/đơn vị. |
| `AttendedDate` | null trong schema | Thông tin ngày theo học/nhập học theo tên nguồn; chưa dùng xác lập mốc tiếp nhận thay quyết định. |
| `QuyetDinhTotNghiep` | chuỗi | Thông tin quyết định tốt nghiệp khi có. |
| `NgayKyQuyetDinh` | chuỗi | Ngày ký quyết định được trả cùng dữ liệu bảng điểm. |
| `SoVaoSo` | null trong schema | Số vào sổ văn bằng khi có. |
| `SoHieuBang` | null trong schema | Số hiệu văn bằng khi có. |
| `TenXepLoai1` | null trong schema | Trường xếp loại bổ sung; APIdog chưa giải thích phạm vi. |
| `Eng_TenXepLoai1` | null trong schema | Trường xếp loại bổ sung bằng tiếng Anh. |
| `ListOfProfessorID` | chuỗi | Danh sách mã giảng viên liên quan học phần. |
| `ListOfProfessorName` | chuỗi | Danh sách tên giảng viên. |
| `SurveyClassID` | chuỗi | Mã lớp khảo sát theo nguồn. |
| `SurveyData` | chuỗi | Nội dung/trạng thái khảo sát theo nguồn; chưa có cấu trúc giải nghĩa. |
| `KTESurvey` | số nguyên | Mã/cờ khảo sát của nguồn; chưa có bảng giá trị, không dùng tính kết quả học tập. |
| `DGKS` | số nguyên | Trường nội bộ nguồn chưa được APIdog giải thích; giữ nguyên để truy vết. |

### 3.8. Bảng học phần trong CTĐT — `body.tbStudyPrograms[]`

Nguồn: [API chi tiết CTĐT][api-curriculum]. Hai trường cùng cấp `groupSelection`, `groupSelection2` là mảng nhóm lựa chọn; schema hiện chưa mô tả cấu trúc phần tử. Không tự suy ra hạn mức nhóm từ mảng rỗng.

| Trường | Kiểu | Ý nghĩa/cách dùng |
|---|---|---|
| `MaCTDT` | chuỗi | Mã CTĐT, liên kết danh mục chương trình. |
| `TenCTDT` | chuỗi | Tên chương trình. |
| `MaHP` | chuỗi | Mã học phần trong chương trình; đối chiếu với `CurriculumID` ở bảng điểm. |
| `TenHP` | chuỗi | Tên học phần. |
| `STC` | số nguyên | Số tín chỉ học phần. |
| `LT` | số nguyên | Khối lượng lý thuyết; SEWS lưu vào trường giờ lý thuyết. |
| `TH` | số nguyên | Khối lượng thực hành; SEWS lưu vào trường giờ thực hành. |
| `TS` | số nguyên | Trường khối lượng tổng theo tên nguồn; APIdog chưa nêu cách tính/đơn vị, không dùng thay `STC`. |
| `HocKy` | chuỗi | Kỳ dự kiến trong lộ trình CTĐT; khác với kỳ đăng ký thực tế của một sinh viên. |
| `BatBuoc` | chuỗi | Phân loại bắt buộc/tự chọn. |
| `YearStudy` | chuỗi | Năm học gắn với dòng chương trình/kế hoạch nguồn. |
| `TermID` | chuỗi | Mã kỳ gắn với dòng nguồn. |
| `Khoa` | chuỗi | Mã/tên khoa quản lý theo nguồn. |
| `BoMon` | chuỗi | Bộ môn quản lý. |
| `TrinhDoDaoTao` | chuỗi | Trình độ đào tạo. |
| `HinhThucDaoTao` | chuỗi | Hình thức đào tạo. |
| `ChuyenNganhDaoTao` | chuỗi | Ngành/chuyên ngành đào tạo của chương trình. |
| `HPHocTruoc` | chuỗi | Thông tin học phần cần học trước khi được nguồn cung cấp. |
| `HPTienQuyet` | chuỗi | Thông tin học phần tiên quyết khi được nguồn cung cấp. |
| `TCHocPhan` | null trong schema | Trường bổ sung chưa được giải thích; không dùng thay số tín chỉ `STC`. |
| `GhiChu` | chuỗi | Ghi chú học phần/chương trình. |

**Cấu hình nghiệp vụ nội bộ:** Các ngưỡng như tổng 150 TC, 104 TC bắt buộc, 46 TC tự chọn và hạn mức từng nhóm thuộc bộ chuẩn đang áp dụng trong SEWS; không phải các trường trả về của API này. Chỉ cộng danh mục mọi môn tự chọn sẽ không suy ra được số tín chỉ tự chọn phải hoàn thành.

## 4. Các bảng lưu chính trong SEWS và quan hệ với API

Tên bảng dưới đây là bảng của **SEWS**, đối chiếu từ [schema.prisma](../apps/backend/prisma/schema.prisma). Đây là bản đồ các bảng chính phục vụ phần dữ liệu ở trên, không phải toàn bộ từ điển CSDL nội bộ. Tên trường dùng tên thuộc tính Prisma; cột SQL tương ứng được khai báo bằng `@map` trong schema.

| Bảng | Trường chính và mục đích |
|---|---|
| `students` | `id`: UUID nội bộ; `sStudentId`: MSSV nguồn; `sFullName`, `sFirstName`, `sLastName`, `sBirthDate`, `sGender`, `sBirthPlace`, `sPermanentResidence`: hồ sơ; `sClassStudentId`: lớp; `sStudyProgramId`: CTĐT; `sClassRoleId`: vai trò lớp; `sIsInClass`: cờ nguồn. `leftClassDecisionId`, `leftClassFromYear`, `leftClassFromTerm`, `leftClassEffectiveAt`: quyết định và mốc rời lớp suy ra. `progressCohortCode`, `progressCohortFromYear`: lộ trình tiến độ đã xác nhận. |
| `classes`, `cohorts` | `classId`, `className`: mã/tên lớp; `cohortId`: khóa của lớp. `sCohortCode`, `sCohortName`: mã/tên khóa. |
| `training_programs`, `courses` | `sProgramCode`, `sProgramName`: mã/tên CTĐT; `sDegreeLevel`, `sMajor`, `sStudyType`: trình độ/ngành/hình thức. `sCourseCode`, `sCourseName`: mã/tên môn. |
| `training_program_courses` | `trainingProgramId`, `courseId`: quan hệ chương trình–môn; `sSemesterNo`: kỳ dự kiến; `sCredits`: TC; `sRequirementType`: bắt buộc/tự chọn; `sTheoryHours`, `sPracticeHours`: lý thuyết/thực hành; `sYearStudy`, `sTermId`, `academicTermId`: phạm vi kỳ; `sDepartmentCode`, `sFacultyCode`, `sNote`: đơn vị và ghi chú. |
| `academic_years`, `academic_terms` | `sYearCode`: năm học; `academicYearId`: liên kết năm; `sTermCode`, `sTermName`, `sTermOrder`: mã/tên/thứ tự kỳ; `sIsSummer`: kỳ hè; `isCurrent`: kỳ/năm hiện hành; `gradesFinalizedAt`: mốc chốt điểm kỳ. |
| `student_course_offerings` | `studentId`, `academicYearId`, `academicTermId`, `courseId`: liên kết sinh viên–kỳ–môn; `sProgramCode`: CTĐT của lượt; `sCurriculumId`: mã môn nguồn; `sStudyUnitId`, `sScheduleStudyUnitId`: định danh lớp học phần; `sCredits`: TC; `sourcePayload`: nguyên bản nguồn. Một sinh viên có nhiều lượt học. |
| `student_course_grades` | `offeringId`: liên kết một lượt học; `score10`, `score4`, `letterCode`, `specialCode`: điểm số/chữ/ký hiệu; `isPass`, `isGather`, `notScore`, `notComputeAverageScore`: các cờ nguồn; `note`: ghi chú; `scoreStatus`: phân loại lưu trữ `pending/graded/special/unknown`, chưa phải kết luận đạt/không đạt cuối cùng. |
| `student_term_summaries` | `studentId`, `sProgramCode`, `academicTermId`: khóa tổng hợp sinh viên–CTĐT–kỳ; `creditsEarned`, `registeredCredits`: TC đạt/đăng ký; `gpa10`, `gpa4`: GPA kỳ; `cumulativeCredits`, `cumulativeGpa10`, `cumulativeGpa4`: tích lũy; `conductScore`, `classificationName`: rèn luyện/xếp loại. |
| `student_cumulative_summaries` | `studentId`, `sProgramCode`: phạm vi tích lũy; `cumulativeCredits`, `cumulativeRegisteredCredits`, `cumulativeGpa10`, `cumulativeGpa4`: chỉ số; `sourceTermSummaryId`, `sourceAcademicYearId`, `sourceAcademicTermId`: kỳ nguồn làm căn cứ; `refreshedAt`: thời điểm cập nhật. |
| `unscoped_grade_records` | `studentId`, `sStudentId`, `sCourseCode`, `sCourseName`, `sCredits`: kết quả chưa gắn vào kỳ thông thường; `reason`: lý do phân loại; `sourcePayload`: bản ghi gốc. Có thể chứa chuyển/miễn; tên bảng không có nghĩa dữ liệu nguồn bị thiếu. |
| `student_conduct_records` | `studentId`, `academicYearId`, `academicTermId`, `sClassStudentId`: sinh viên/lớp/kỳ; `studentScore`, `classScore`, `departmentScore`, `lastScore`: các cấp điểm; `statusId`: mã trạng thái; `sourceUpdateDay`, `sourceUpdateStaff`: thông tin cập nhật. |
| `decision_types`, `student_decisions` | `decisionTypeId`, `decisionName`: danh mục loại. `studentId`, `academicYearId`, `academicTermId`: phạm vi quyết định; `sDecisionNumber`, `sDecisionAlias`, `sDecisionName`: số/ký hiệu/tên; `sSignDate`, `sSignStaff`: ký; `sReason`, `sFullText`: lý do/nội dung; `isAcademicWarning`: phân loại cảnh báo nội bộ. |
| `student_study_suspensions` | `studentId`, `decisionId`: sinh viên và quyết định nghỉ; `fromYear`, `fromTerm`, `effectiveAt`: mốc nghỉ; `returnDecisionId`, `returnYear`, `returnTerm`, `returnEffectiveAt`: mốc trở lại; `isRevoked`: đã thu hồi; `fromCalendarActive`, `returnCalendarActive`: mốc đã có hiệu lực theo lịch hệ thống. |
| `fee_policy_types`, `student_fee_policies` | `feeObjectDicId`, `feeObjectDicName`: danh mục chính sách. `studentId`, `academicYearId`, `academicTermId`: người hưởng/kỳ; `sFeeObjectId`: mã bản ghi nguồn; `sCoefficient`: chuỗi hệ số gốc; `coefficientPercent`: phần trăm chuẩn hóa; `sDecisionNumber`: quyết định. |
| `grade_import_batches`, `grade_import_errors` | `sourceHash`, `idempotencyKey`: nhận diện đợt nhập; `status`, `totalRows`, `importedRows`: kết quả nhập; `rowNumber`, `message`, `payload`: vị trí, lý do và dòng cần xử lý. Đây là nhật ký nhập nội bộ, không phải bảng nghiệp vụ của APIdog. |

Các bảng nghiệp vụ do SEWS tạo thêm gồm `training_progress_*` (kế hoạch/kết quả tiến độ), `graduation_rules`, `student_graduation_requirements`, `graduation_evaluation*` (cấu hình/đợt dự kiến tốt nghiệp), `academic_warning_*` (chính sách/đợt/kết quả cảnh báo), `warning_actions`, `warning_action_events` (hồ sơ và lịch sử hỗ trợ), cùng nhóm tài khoản–phân quyền. Chúng không phải các bảng do API nguồn trả trực tiếp.

`sourcePayload`/cột SQL `source_payload` giữ JSON gốc ở các bảng có khai báo trường này. `createdAt`, `updatedAt` là thời điểm SEWS tạo/cập nhật; `deletedAt` ở các bảng hỗ trợ là dấu xóa mềm. Không dùng các mốc nội bộ này thay ngày ký hay thời điểm cập nhật của nguồn.

## 5. Căn cứ đọc và sử dụng tài liệu

- Cấu trúc trường: tám trang APIdog dẫn ở mục 3; những trường chưa được nguồn giải thích đã được ghi rõ, không trình bày như quy tắc chính thức.
- Tiếp nhận/chuẩn hóa: [import-apidog-data.cjs](../apps/backend/scripts/import-apidog-data.cjs), [grades.ts](../apps/backend/lib/services/grades.ts).
- Đạt, chờ kết quả, VT, mã môn, GDTC/GDQP: [academic-course-rules.ts](../apps/backend/lib/academic-course-rules.ts).
- Chuyển/miễn và mốc công nhận: [source-credit-recognition.ts](../apps/backend/lib/services/source-credit-recognition.ts).
- Quyết định, nghỉ/trở lại, thôi học: [academic-standing-rules.ts](../apps/backend/lib/services/academic-standing-rules.ts).
- Phạm vi tốt nghiệp hiện hành: [graduation-criteria.ts](../apps/backend/lib/services/graduation-criteria.ts).

Tài liệu này mô tả hợp đồng API đã công bố và cách xử lý trong mã nguồn, không phải báo cáo kiểm kê dữ liệu đang chạy ngày 02/11/2026.

[api-students]: https://kg8vuz7mh4.apidog.io/l%E1%BA%A5y-danh-s%C3%A1ch-sinh-vi%C3%AAn-theo-m%C3%A3-l%E1%BB%9Bp-42667620e0.md
[api-class-grades]: https://kg8vuz7mh4.apidog.io/l%E1%BA%A5y-danh-s%C3%A1ch-%C4%91i%E1%BB%83m-h%E1%BB%8Dc-t%E1%BA%ADp-theo-l%E1%BB%9Bp-42667621e0.md
[api-conduct]: https://kg8vuz7mh4.apidog.io/l%E1%BA%A5y-danh-s%C3%A1ch-%C4%91i%E1%BB%83m-r%C3%A8n-luy%E1%BB%87n-theo-l%E1%BB%9Bp-42667622e0.md
[api-decisions]: https://kg8vuz7mh4.apidog.io/l%E1%BA%A5y-danh-s%C3%A1ch-quy%E1%BA%BFt-%C4%91%E1%BB%8Bnh-c%E1%BB%A7a-sinh-vi%C3%AAn-42667623e0.md
[api-fees]: https://kg8vuz7mh4.apidog.io/l%E1%BA%A5y-danh-s%C3%A1ch-quy%E1%BA%BFt-%C4%91%E1%BB%8Bnh-mi%E1%BB%85n-gi%E1%BA%A3m-h%E1%BB%8Dc-ph%C3%AD-c%E1%BB%A7a-sinh-vi%C3%AAn-42667624e0.md
[api-student-grades]: https://kg8vuz7mh4.apidog.io/l%E1%BA%A5y-b%E1%BA%A3ng-%C4%91i%E1%BB%83m-chi-ti%E1%BA%BFt-c%E1%BB%A7a-sinh-vi%C3%AAn-42667625e0.md
[api-curriculum]: https://kg8vuz7mh4.apidog.io/l%E1%BA%A5y-chi-ti%E1%BA%BFt-ch%C6%B0%C6%A1ng-tr%C3%ACnh-%C4%91%C3%A0o-t%E1%BA%A1o-42667626e0.md
