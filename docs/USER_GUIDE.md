# Hướng dẫn sử dụng SEWS

## 1. Đăng nhập và phạm vi dữ liệu

Đăng nhập tại `/login`. Dữ liệu hiển thị phụ thuộc role và phạm vi được phân:

- Ban chủ nhiệm/quản trị có thể xem toàn hệ thống hoặc toàn khoa.
- Cố vấn học tập chỉ xem các lớp đã được phân công. Ban chủ nhiệm Khoa và quản trị viên có thêm tab **Danh sách lớp** trong **Cảnh báo học tập** (cố vấn không thấy tab này): bảng các lớp, chọn một lớp để mở danh sách sinh viên của lớp, và nút **Phân công cố vấn**: chọn tài khoản cho từng lớp, thay đổi được lưu ngay. Mỗi tài khoản phụ trách một lớp trong một học kỳ; đổi cố vấn thì cố vấn cũ không còn xem được lớp. Lớp mới mỗi năm học cần được chọn lại. Tài khoản cố vấn mới do quản trị viên tạo ở trang Phân quyền.
- Nút **Đánh dấu đã liên hệ** chỉ hiện với cố vấn của lớp và quản trị viên; Ban chủ nhiệm Khoa chỉ xem.

Mở hồ sơ của sinh viên nằm ngoài phạm vi thì màn hình ghi **Không tìm thấy hồ sơ sinh viên**.

Trên điện thoại, các bảng chính hiện mỗi dòng thành một thẻ, mỗi số liệu đứng cạnh tên cột, không cần kéo ngang.

### Danh sách sinh viên

Trang **Sinh viên** liệt kê mỗi sinh viên một dòng: họ tên, mã, ngày sinh (lớp trưởng được ghi chú); lớp; trạng thái. Tài khoản được xem cảnh báo có thêm **Mức cảnh báo** và **GPA tích lũy**, lấy theo học kỳ ghi ở đầu cột. Tìm theo MSSV hoặc họ tên, hoặc lọc theo lớp, giới tính, mức cảnh báo và trạng thái trong lớp (**Đang trong lớp**, **Đang nghỉ tạm thời**, **Đã rời lớp**).

Sinh viên có quyết định **thôi học, buộc thôi học hoặc chuyển đi** đã ký và có hiệu lực mang nhãn **Đã rời lớp**. Hệ thống ngừng đưa sinh viên vào theo dõi, cảnh báo, thống kê vận hành, tiến độ và danh sách cần liên hệ từ kỳ rời lớp trở đi. Không đánh dấu đã liên hệ mới được cho sinh viên đã rời lớp. Hồ sơ, bảng điểm, quyết định, kết quả đánh giá và lần đã liên hệ trước đây được giữ để tra cứu. Tiến độ cá nhân khi mở hiện tại dùng mốc lịch sử trước kỳ rời lớp, không tiếp tục dự báo ở các kỳ sau.

Quyết định **tiếp nhận chuyển trường đến** không được hiểu là rời lớp; nghỉ tạm thời/bảo lưu được xử lý theo hiệu lực nghỉ và không mang tag rời lớp. Quyết định rời lớp có kỳ hiệu lực trong tương lai chưa làm sinh viên rời lớp ngay hôm nay. Mốc và tag được đối chiếu từ quyết định, kể cả khi danh sách lớp nguồn vẫn ghi đang trong lớp; cờ nguồn và dữ liệu lịch sử được giữ nguyên. Khi quyết định bị hủy/xóa hoặc có quyết định tiếp nhận trở lại đã hiệu lực, cần đồng bộ lại trạng thái theo quyết định hiện có.

Sinh viên có quyết định **nghỉ học tạm thời / bảo lưu** đã ký, có hiệu lực mang nhãn **Đang nghỉ học tạm thời** và vẫn thuộc lớp. Từ kỳ bắt đầu nghỉ, hệ thống đóng băng hồ sơ: dừng phân mức cảnh báo, tính tiến độ cho các kỳ nghỉ; loại khỏi thống kê vận hành và danh sách cần liên hệ. Không đánh dấu đã liên hệ mới được; lần đã liên hệ trước đó vẫn xem được. Tiến độ cá nhân chỉ trình bày dữ liệu đến kỳ chính trước khi nghỉ, không gán các kỳ nghỉ thành chưa đăng ký hoặc chậm tiến độ. Bảng điểm, quyết định và cảnh báo trước khi nghỉ vẫn được tra cứu, ghi rõ là lịch sử.

Hết thời hạn nghỉ ghi trong văn bản không tự mở lại hồ sơ. Việc theo dõi khôi phục khi có quyết định tiếp nhận học lại hợp lệ và đến kỳ hiệu lực; quyết định học lại cho kỳ tương lai chưa mở lại hôm nay. Thay đổi quyết định và lịch học được đồng bộ tự động. Đây là quy tắc theo dõi của hệ thống; không tự kết luận thời gian nghỉ được trừ khỏi hạn đào tạo tối đa.

## 2. Tổng quan, tiến độ đào tạo và cảnh báo

Tại **Tổng quan**, chọn kỳ, chương trình đào tạo và lớp. Chỉ số chưa có dữ liệu hiện dấu “—”, không suy diễn thành 0%.

Quản trị viên và cố vấn học tập thấy khối **Cần liên hệ** ở đầu trang: số sinh viên chưa liên hệ, tính theo hiện tại chứ không theo bộ lọc bên dưới. Bấm số đó để mở tab **Danh sách sinh viên** của **Cảnh báo học tập**, đã lọc người chưa liên hệ.

Ô chọn kỳ ở Tổng quan, Tiến độ đào tạo và Cảnh báo học tập ghi ngay ở mục đầu kỳ đang hiện, ví dụ "Mới nhất · Học kỳ 2 · 2025–2026". Mỗi trang có kỳ mới nhất riêng: Tổng quan và Cảnh báo lấy kỳ đã có số liệu. Tiến độ đào tạo ghi "Mới nhất · trước Học kỳ 1 · 2026–2027": yêu cầu tính đến trước kỳ đang học, kết quả lấy theo dữ liệu đến hôm nay, nên số có thể khác thẻ Tiến độ ở Tổng quan. Bấm thẻ đó để mở trang Tiến độ đúng kỳ thẻ đang đếm. Đang tải hoặc tải lỗi thì ô chọn chỉ ghi "Mới nhất".

Tab **Tra cứu tiến độ** của **Tiến độ đào tạo** có danh sách với các cột: **Trạng thái**, **Nợ HP bắt buộc** (số môn và số tín chỉ bắt buộc chưa đạt đến mốc), **Thiếu TC tự chọn** (tín chỉ tự chọn còn thiếu ở các khối của những học kỳ đã qua) và **Đã đạt / kế hoạch** (tín chỉ đã đạt so với kế hoạch học kỳ). Mốc đánh giá chung ghi một lần phía trên bảng; sinh viên khác mốc đó, hoặc học theo lịch của khóa khác (học chậm), được ghi ngay dưới tên. Cột Trạng thái chỉ ghi tên trạng thái; riêng "Chưa thể kết luận" kèm lý do. Chọn trạng thái **Chậm tiến độ** thì người nợ nhiều nhất xếp đầu; ở danh sách "Tất cả", thứ tự giữ theo mã sinh viên để các trang không đổi chỗ. Bấm vào một dòng để xem chi tiết. Tab **Môn đang kẹt** cho mọi khóa, lớp và chương trình, đếm sinh viên còn phải học, trong hai bảng chuyển qua lại bằng hai nút. Bảng **Học phần bắt buộc** (mở sẵn): mỗi học phần một dòng cùng số **Sinh viên cần học**, gồm người đã học mà rớt hoặc vắng thi, chưa đạt, và người chưa từng đăng ký môn của các học kỳ đã qua; môn đang học hoặc chờ điểm không được đếm, môn của học kỳ chưa tới mà chưa đăng ký cũng không. Bảng **Thiếu tín chỉ tự chọn** có mỗi dòng là một khối tự chọn của những học kỳ đã qua cùng số **Sinh viên thiếu**; các khóa và chuyên ngành dùng chung một khối được gộp một dòng, riêng khối kiến thức chuyên ngành tách theo chuyên ngành. Sinh viên đang học hoặc chờ điểm đủ số tín chỉ còn thiếu thì không được đếm. Mở một khối sẽ thấy bảng **Môn trong khối** với số **Sinh viên cần học lại** của từng môn (đã rớt hoặc vắng thi môn đó mà khối vẫn thiếu; môn không có trong chương trình của một nhóm được ghi rõ), và dòng **Chưa rớt môn nào trong khối** gồm những người chỉ cần đăng ký thêm cho đủ tín chỉ. Một sinh viên rớt hai môn có mặt ở cả hai môn. Bấm vào một dòng để xem danh sách sinh viên cùng lý do (Rớt môn, Vắng thi, Chưa đăng ký học, Thiếu TC). Vì không đếm môn đang chờ điểm, số này có thể nhỏ hơn cột **Nợ HP bắt buộc** của danh sách tiến độ. Chi tiết của sinh viên có thiếu tự chọn ghi rõ khối nào còn thiếu (mức tối thiểu, đã đạt, học kỳ cần học đủ); tín chỉ dư ở khối khác không bù cho khối thiếu, nên sinh viên có thể Chậm tiến độ dù đã học vượt kế hoạch.

Đầu chi tiết tiến độ có mục **Toàn chương trình đào tạo**: tín chỉ đã đạt so với tổng tín chỉ chương trình yêu cầu, GPA tích lũy (hệ 4) theo tổng kết của học kỳ ghi bên dưới, Giáo dục thể chất và Giáo dục quốc phòng (đã đạt, được công nhận hoặc miễn, đang chờ điểm, còn thiếu học phần). Sinh viên **Đúng tiến độ** nghĩa là không nợ yêu cầu nào của các học kỳ đã qua, chưa có nghĩa đã đủ điều kiện tốt nghiệp. Hệ thống không xét tốt nghiệp: công nhận tốt nghiệp, gồm chuẩn ngoại ngữ, kỷ luật và pháp lý, do Trường thực hiện.

Trang **Cảnh báo học tập** có các tab **Tổng quan**, **Danh sách lớp** (chỉ Ban chủ nhiệm Khoa và quản trị viên) và **Danh sách sinh viên**. Cố vấn học tập mở trang là vào ngay **Danh sách sinh viên**. Ở tab Tổng quan, chọn học kỳ hè thì trang báo học kỳ hè không xét cảnh báo; chọn học kỳ chưa có kết quả đánh giá thì các số ghi **Chưa đánh giá**.

- **Danh sách sinh viên** là một danh sách duy nhất, mỗi sinh viên một dòng: những sinh viên cần liên hệ sau khi có điểm của học kỳ ghi ở đầu danh sách, và những em chỉ có việc cần theo dõi ở học kỳ đang học. Người chưa liên hệ đứng trước, rồi đến diện cần xét thôi học, mức và số lý do; ô **Cần liên hệ trước** đổi được sang xếp theo lớp, tên. Dưới mức, dòng nào gấp thì ghi thêm một ý: xét thôi học, chưa đăng ký học phần hoặc hết hạn nghỉ. Bấm vào một dòng để xem mức, số điện thoại, nhật ký theo dõi và mọi lý do. Trong khung đó, mỗi lý do ghi sẵn con số và ngưỡng; bấm vào là thấy dữ liệu để đối chiếu: học phần còn nợ, bảng điểm học kỳ, tiến độ, môn vắng thi hoặc các học kỳ trong chuỗi cảnh báo. Nhắn hoặc gọi xong thì bấm **Đánh dấu đã liên hệ** (có **Hoàn tác**). Cố vấn của lớp và quản trị viên đánh dấu được; Ban chủ nhiệm Khoa chỉ xem.
- **Danh sách lớp** đếm sinh viên cần liên hệ của từng lớp; bấm tên cột để sắp xếp, bấm lớp để xem sinh viên của lớp, **← Danh sách lớp** để quay lại. **Phân công cố vấn** lưu ngay khi chọn; thay hoặc bỏ người đang phụ trách thì hỏi lại.
- Mục **Kỳ này** trong khung chi tiết (và ghi chú dưới mức ở danh sách) là việc cần xác minh ở học kỳ đang học, khi chưa có điểm cuối kỳ (chưa đăng ký học phần, nghỉ hết hạn, rèn luyện yếu…); không phải quyết định cảnh báo học vụ. Ô **Mọi việc kỳ này** lọc theo từng loại; sinh viên chỉ có ghi chú nhẹ (mức **Lưu ý**) chỉ vào danh sách khi lọc đúng loại đó. Em ghi **Chỉ có việc kỳ này** không có cảnh báo từ điểm nên chưa đánh dấu đã liên hệ được, và không nằm trong bộ lọc **Chưa liên hệ**.
- Khi kết quả của học kỳ gần nhất còn tính theo quy tắc cũ, đầu trang báo rõ. Người có quyền cấu hình cảnh báo bấm **Tính lại ở Cấu hình cảnh báo**, rồi bấm **Tính lại** (cần quyền tính cảnh báo).
- Hồ sơ sinh viên mở từ danh sách trên có nút **Quay lại Cảnh báo học tập**.

Các mức **Chưa ghi nhận nguy cơ** (trang Sinh viên ghi là **Bình thường**), **Cần chú ý** và **Nguy cơ cao** là phân mức theo dõi nội bộ. Mỗi lý do ghi ngưỡng đã so và căn cứ của ngưỡng đó. Mức Chưa ghi nhận nguy cơ chỉ phản ánh những tiêu chí đã đánh giá được; không bảo đảm mọi nguồn dữ liệu đều đầy đủ. Hệ thống không thay thế quyết định chính thức của trường.

Sinh viên đang được theo dõi, thuộc khóa/CTĐT cấu hình nhưng thiếu bảng tổng hợp đúng chương trình trong kỳ xét được xếp **Nguy cơ cao** để ưu tiên xác minh, kể cả khi chưa ghi nhận đăng ký. Đây là ưu tiên liên hệ và xử lý hồ sơ, không gán GPA bằng 0 hoặc tự kết luận vi phạm học vụ. Nếu có quyết định nghỉ hợp lệ bao phủ kỳ đó hoặc đã thôi học/chuyển khỏi chương trình, hệ thống loại khỏi phân tích theo hiệu lực quyết định. Quyết định khác, nguyện vọng học chậm, quyết định hết hiệu lực hoặc kỳ trước thời điểm nhập học không được suy diễn thành không đăng ký trái quy định.

Mốc buộc thôi học theo Thông báo 1270/TB-ĐHĐL (06/08/2025) được áp dụng từ học kỳ II 2024–2025 trở đi cho mọi khóa chính quy: cảnh báo học tập từ 2 học kỳ liên tiếp, hoặc 2 học kỳ chính liền nhau không đăng ký học phần. Kỳ xét sớm hơn và hình thức đào tạo khác đối chiếu QĐ600 Điều 18 khoản 2(a), quá 2 lần liên tiếp (từ 3). Hệ thống chỉ ghi **cần xét thôi học** khi riêng các quyết định cảnh báo của Trường đã đạt mốc; nếu phải tính cả kết quả chưa có quyết định thì ghi **dự kiến** hoặc **có thể bị xét thôi học**. Cả hai đều chưa phải quyết định thôi học. Hệ thống không tự ra quyết định buộc thôi học.

Phần xét cứu xét của TB1270 vẫn chỉ dành cho đợt HKII 2024–2025, K45–K48 chính quy. Mức nội bộ từ 2 kỳ ưu tiên hỗ trợ, không thay quyết định xử lý học vụ.

## 3. Hồ sơ sinh viên

Từ danh sách sinh viên, mở một hồ sơ. Đầu hồ sơ ghi GPA tích lũy, tín chỉ, điểm rèn luyện và tiến độ. Bên dưới là các tab (chỉ hiện tab mà tài khoản có quyền xem):

- **Tổng quan:** tóm tắt cảnh báo, biểu đồ GPA, thông tin cá nhân, chương trình và kết quả gần nhất;
- **Rèn luyện:** điểm tự đánh giá, của lớp, của khoa, điểm công nhận và xếp loại từng học kỳ;
- **Bảng điểm:** điểm học phần theo từng học kỳ đã học, học kỳ mới nhất ở trên;
- **Quyết định:** danh sách quyết định và toàn văn;
- **Cảnh báo học tập:** mức, lý do và việc liên hệ;
- **Chính sách học phí:** chỉ hiện khi sinh viên có chính sách miễn giảm.

Tab **Tổng quan** mở đầu bằng khối tóm tắt **Cảnh báo học tập**: mức, việc không thể chờ (ví dụ diện xét thôi học), số lý do cảnh báo và số việc của kỳ đang học, tình trạng liên hệ. Xem chi tiết, lấy số điện thoại và đánh dấu đã liên hệ chỉ làm ở tab Cảnh báo học tập, qua nút **Xem chi tiết và liên hệ** (nút ghi **Xem chi tiết** khi không liên hệ được).

Tab **Cảnh báo học tập** của hồ sơ đọc từ trên xuống: mức, số điện thoại và ngay bên cạnh là nút **Đánh dấu đã liên hệ**; **Nhật ký theo dõi**; **Lý do cảnh báo**, mỗi dòng chỉ ghi tên, số liệu và ngưỡng; các quy tắc cùng dựa trên một bảng được gộp một dòng (tỷ lệ tín chỉ không đạt, GPA kỳ và vắng thi thành **Kết quả học kỳ**); GPA học kỳ giảm đứng dòng riêng vì so sánh hai kỳ. Bấm vào dòng để đối chiếu: nguyên nhân (môn nào, nợ gì), các bảng học phần có điểm hệ 10, hệ 4 và điểm chữ (môn không đạt tách riêng môn đạt; tự chọn còn thiếu liệt kê từng môn trong nhóm: đã trượt, đã đạt, chưa học) hoặc bảng GPA từng học kỳ, dấu kiểm với số liệu kỳ xét; **Căn cứ và cách tính** chứa phần giải thích; **Kỳ này**; cuối tab là **Lịch sử đánh giá theo học kỳ**, **Quyết định học vụ** và **Phần chưa đánh giá được**, đóng sẵn. Số điện thoại chỉ hiện với quản trị viên và cố vấn của lớp.

Chi tiết tiến độ (mở từ **Tiến độ đào tạo**) chỉ hiện đến học kỳ sinh viên đang học theo lộ trình của chính sinh viên, kể cả người học chậm so với khóa. Học kỳ sau đó chỉ xuất hiện khi sinh viên đã học trước, và chỉ liệt kê các môn đó.

Kết quả **cảnh báo học tập** chỉ xét học kỳ chính trước đã có kết quả; kỳ đang học không được đưa vào phân mức này. Chi tiết hiển thị rõ học kỳ của kết quả đã lưu. Việc của kỳ đang học hiện riêng ở mục **Kỳ này** và không đổi kết quả đã lưu.

Quyết định nguồn vẫn được dùng ở backend để xác định phạm vi theo kỳ: nghỉ hợp lệ thì đóng băng, học lại hợp lệ thì khôi phục, thôi học/chuyển đi thì ngừng theo dõi. Xem văn bản tại tab **Quyết định** trong hồ sơ sinh viên. Hệ thống ưu tiên kỳ hiệu lực nêu rõ trong nội dung trước kỳ ghi nhận nguồn; khi chưa rõ cần đối chiếu văn bản. Bản ghi đã xóa/hủy không được dùng. Khi dữ liệu nguồn thay đổi, bấm **Cập nhật dữ liệu** ở **Cấu hình** để tính lại cảnh báo bị ảnh hưởng; lịch sử cũ vẫn giữ.

Khi đối chiếu dữ liệu của kỳ đã xét, cần rà soát thiếu bảng điểm, GPA chưa được nguồn cung cấp, lệch kỳ giữa bảng điểm lớp/cá nhân hoặc lịch sử học phần chưa đủ kết quả. Các vấn đề nguồn cần xác minh không tự thay thế quyết định học vụ.

Điểm trống được giữ là chưa rõ kết quả, khác với điểm 0, VT và cờ chờ điểm. Học phần SHCD 0 tín chỉ không đủ để xác nhận đã đăng ký học thuật. GDTC/GDQP chưa rõ kết quả vẫn cần xử lý điều kiện tương ứng, nhưng không làm thiếu đánh giá nợ và tiến độ học thuật. Kết quả học thuật cũ chưa rõ vẫn làm tiêu chí liên quan chưa đầy đủ, trừ khi đã có bằng chứng đạt học phần đó trước kỳ xét.

Lý do chính đáng và quyết định nghỉ được chấp thuận, có hiệu lực trong kỳ, là căn cứ giải thích việc không đăng ký; mong muốn nghỉ chưa được phê duyệt không đủ. TB1270 còn có hạn chế cứu xét với trường hợp không đăng ký và cứu xét nhiều lần nhưng không cải thiện. Hệ thống không bảo đảm mọi trường hợp đều được cứu xét hay không bị buộc thôi học; cần xử lý kịp thời với đơn vị có thẩm quyền.

## 4. Liên hệ sinh viên, vắng thi và môn chờ điểm

Sau khi nhắn hoặc gọi sinh viên, bấm **Đánh dấu đã liên hệ** ở tab **Danh sách sinh viên** của **Cảnh báo học tập** (trên dòng hoặc trong khung chi tiết), hoặc ở tab **Cảnh báo học tập** của hồ sơ. Hệ thống ghi **Đã liên hệ** kèm ngày và tên người đánh dấu; bấm **Hoàn tác** nếu đánh dấu nhầm. Dấu này tính cho học kỳ đang xét: có kết quả học kỳ mới thì liên hệ và đánh dấu lại. Đã liên hệ không có nghĩa sinh viên hết nguy cơ.

Muốn lưu lại đã trao đổi gì, mở khung chi tiết ở **Danh sách sinh viên** hoặc tab **Cảnh báo học tập** của hồ sơ, ở mục **Nhật ký theo dõi** (ngay dưới nút đánh dấu) bấm **+ Thêm ghi chú**, chọn hình thức và ngày, nhập nội dung (kết quả không bắt buộc) rồi bấm **Lưu ghi chú**. Mỗi lần ghi hiện ngày, hình thức, nội dung và người ghi; không sửa hay xoá được. Chỉ cố vấn của lớp và quản trị viên ghi được, người được xem cảnh báo thì đọc được. Ghi nhật ký không tự đánh dấu đã liên hệ. Đang gõ dở mà đóng khung hoặc rời trang thì hệ thống hỏi lại; bấm **Đóng** trong ô ghi chú thì chữ đã gõ vẫn còn, mở lại bằng **Viết tiếp ghi chú**.

Học phần **VT** (vắng thi) được theo dõi riêng bằng số học phần, số tín chỉ và danh sách môn của kỳ xét, kể cả học phần điều kiện. Cố vấn học tập cần xác minh lý do vắng thi, phê duyệt hoãn thi và kết quả bổ sung. Môn VT mà Trường đã ghi đạt hoặc không đạt được tính theo kết quả đó. Môn VT chưa có kết quả không bị tự quy thành tín chỉ F hay GPA 0; khi đó tỷ lệ tín chỉ không đạt và tổng tín chỉ nợ có thể chưa kết luận được. Đây là tín hiệu hỗ trợ, không phải quyết định cảnh báo học vụ.

Học phần **đang học / chờ điểm** không tự phát sinh nợ F và không tự xóa nợ đã xác định. Kết quả đạt trước mốc xét vẫn được giữ khi học cải thiện; học lại chỉ giải quyết nợ khi có kết quả đạt hoặc thay thế hợp lệ. Chi tiết cảnh báo hiển thị riêng các môn chờ điểm và kết quả đã biết. Điểm trống không có cờ chờ điểm vẫn là kết quả chưa rõ cần đối chiếu. Sinh viên chưa ghi nhận đăng ký kỳ trước tiếp tục chưa có dữ liệu để đánh giá GPA và tỷ lệ tín chỉ không đạt.

## 5. Quản trị và vận hành

- Quản trị viên phân role, permission và lớp cố vấn tại **Phân quyền**.
- Không ai tự khóa được tài khoản đang đăng nhập hoặc tự gỡ vai trò quản trị của chính mình.
- Khóa tài khoản hoặc đặt mật khẩu mới sẽ đăng xuất các phiên của tài khoản đó; người tự đổi mật khẩu vẫn giữ phiên đang dùng.
- Cập nhật dữ liệu từ nguồn của Trường tại **Cấu hình**, tab **Dữ liệu từ nguồn**: **Kiểm tra thay đổi** chỉ liệt kê khác biệt, không ghi; **Cập nhật dữ liệu** ghi dữ liệu rồi tính lại tiến độ và cảnh báo bị ảnh hưởng, thường mất vài phút. Nếu nguồn trả thiếu so với hệ thống, chưa ghi gì cho đến khi bạn xem và bấm **Xác nhận cập nhật**. Nếu tính lại chưa xong, bấm **Chạy lại tính toán**.
- Thay đổi tài khoản, vai trò, quyền, phân công cố vấn, cấu hình cảnh báo và các lượt cập nhật dữ liệu đều được hệ thống ghi lại.
- Cảnh báo của một học kỳ chính được tính khi cập nhật dữ liệu, sau khi học kỳ đó đã có điểm và Trường đã có đăng ký học phần của học kỳ chính tiếp theo. Không có thao tác chốt điểm hay tạo đợt đánh giá bằng tay.

Tại **Cấu hình**, tab **Cấu hình cảnh báo**, tài khoản có quyền `academic_warning.policy.manage` có thể điều chỉnh ngưỡng hỗ trợ sớm và bật riêng các tiêu chí GPA thấp, GPA học kỳ giảm, tỷ lệ tín chỉ không đạt, học phần không đạt nhiều lần và rèn luyện thấp/suy giảm. GPA là điểm trung bình học tập, TC là tín chỉ. Các tiêu chí này mặc định tắt; ngưỡng mặc định là nợ 13 / 19 TC và khoảng GPA tích lũy 0,2. Từ phiên bản quy tắc 29, việc thiếu tín chỉ so với lộ trình (chậm tiến độ) và GPA tích lũy giảm không còn quyết định mức cảnh báo; hai thông tin này xem ở **Tiến độ đào tạo**.

GPA học kỳ và GPA tích lũy lấy theo tổng kết của Trường cho đúng học kỳ và chương trình đào tạo; không lấy GPA học kỳ thay GPA tích lũy. So sánh suy giảm dùng hai kỳ chính liền nhau, không thay kỳ thiếu bằng kỳ hè hoặc kỳ xa hơn. GPA trống được báo rõ nguyên nhân; không suy ra GPA bằng 0 từ VT.

Tiến độ xét các học kỳ đến mốc đánh giá. Lượt học cải thiện giữ kết quả đạt, lượt học lại giữ kết quả không đạt đã xác định; chưa cộng tín chỉ của lượt chờ điểm. Mục **Tiến độ: học lại, cải thiện và chờ điểm** (trong **Phần chưa đánh giá được**) chỉ phân biệt cải thiện/học lại khi có kết quả trước đó làm bằng chứng. Nếu mới biết đang chờ điểm, tiến độ được đánh giá theo tín chỉ đã công nhận, kèm ghi chú chờ kết quả. Lượt chờ điểm ở kỳ ngoài mốc không làm treo tiến độ kỳ đã xét. Hồ sơ hiện kết quả của học kỳ mới nhất; tính lại kỳ cũ không thay kết quả kỳ mới.

Trong **Phần chưa đánh giá được**, mục **Thông tin cần xác minh trước khi kết luận** hiển thị các tiêu chí đang chờ xác minh VT hoặc phạm vi CTĐT. Đây là dữ liệu đã ghi nhận nhưng chưa thể kết luận cuối cùng. **Chỉ tiêu chưa hoàn tất đối chiếu** hiển thị phần chưa tính được, chẳng hạn không đăng ký học phần, chưa có GPA hoặc thiếu kết quả kỳ trước. GPA và tỷ lệ tín chỉ không đạt dùng chung cho hai ngưỡng được liệt kê một lần; GPA suy giảm vẫn riêng. Các tiêu chí này giữ trạng thái chưa được kết luận trong kết quả đã lưu. GDQP, GDTC được theo dõi như học phần điều kiện và không làm thiếu dữ liệu nợ tín chỉ học thuật hoặc tỷ lệ tín chỉ không đạt chỉ vì có kết quả F, VT hay đang chờ điểm.

Ở đầu trang, **Quy chế đào tạo trình độ đại học** giải thích tài liệu đối chiếu của Trường Đại học Đà Lạt, ban hành theo Quyết định 600/QĐ-ĐHĐL. Chọn **Xem Điều 18** để mở đúng trang liên quan trong tab mới hoặc **Tải quy chế PDF** để lưu nguyên bản. Bảng bên cạnh hiển thị các ngưỡng học vụ chỉ để đối chiếu. Các mức hỗ trợ sớm được cấu hình riêng và không tự ban hành quyết định học vụ.

Ví dụ phân mức nợ tín chỉ và khoảng GPA cập nhật ngay theo giá trị đang nhập. Tỷ lệ tín chỉ không đạt nhập theo phần trăm, ví dụ nhập 30 cho 30%. Lỗi hiện dưới từng ô; ngưỡng Nguy cơ cao phải lớn hơn ngưỡng Cần chú ý. **Hủy thay đổi** khôi phục cấu hình vừa tải hoặc vừa lưu. Nút **Lưu cấu hình** chỉ bật khi có thay đổi hợp lệ.

Theo dõi rèn luyện chỉ dùng nguồn điểm đã được xác nhận là công nhận. Người dùng không phải nhập mã trạng thái kỹ thuật. Khi chưa xác minh được nguồn, giao diện hiển thị **Chưa thể bật tiêu chí rèn luyện** và không cho bật hai tiêu chí này; các ngưỡng học tập vẫn cấu hình và lưu được. Sau khi nguồn được xác nhận và ánh xạ công nhận được cập nhật, người dùng chỉ cần chọn tiêu chí và đặt ngưỡng điểm. So sánh xu hướng cần dữ liệu của hai kỳ chính liền nhau; thiếu dữ liệu thì tiêu chí không được đánh giá. **Lưu cấu hình** tạo phiên bản chính sách mới và tính lại cảnh báo của học kỳ chính đã chốt điểm gần nhất; kết quả các học kỳ trước không đổi. Nếu tính lại chưa xong, bấm **Thử lại**.

## 6. Xử lý sự cố thường gặp

- **Không thấy nút Đánh dấu đã liên hệ:** chỉ cố vấn của lớp và quản trị viên đánh dấu được. Sinh viên đã rời lớp, đang nghỉ học tạm thời hoặc chỉ có việc của kỳ này cũng không đánh dấu được.
- **Chưa đủ dữ liệu:** kiểm tra tổng hợp GPA của kỳ; không được coi trạng thái này là an toàn.

Học phần có trong danh mục CTĐT chung nhưng chưa xác nhận thuộc chuyên ngành được hiển thị tại mục **Học phần chờ xác nhận được tính vào chương trình đào tạo** (trong **Phần chưa đánh giá được** của tab Cảnh báo học tập), kèm mã môn, tên môn, tín chỉ, kỳ học, danh mục nguồn và trạng thái điểm. Cố vấn học tập đối chiếu môn được phép học, thay thế hoặc CTĐT cá nhân; môn chờ điểm chưa tạo nợ F. Cấu trúc dữ liệu và thuật giải nâng cao không được ghép với môn cơ bản.

Các lượt Toán rời rạc kỳ hè K47 mang mã `TN1008D` được nhóm với `20TN1202` để tính một nghĩa vụ 4 TC. Bảng điểm giữ từng lượt học; VT vẫn cần xác minh. Kết quả học lại đạt chỉ giải quyết nợ tại mốc xét sau kết quả đó, không sửa ngược cảnh báo của kỳ trước.
