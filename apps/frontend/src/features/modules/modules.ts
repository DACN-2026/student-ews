export const academicModules = [
  {
    "path": "/hoc-phan",
    "title": "Học phần",
    "group": "Đào tạo",
    "description": "Quản lý học phần làm dữ liệu dùng chung cho khung, CTĐT, đăng ký và kết quả.",
    "features": [
      "Tra cứu mã, tên, tín chỉ và nguồn học phần",
      "Giữ riêng các mã khác nhau; không suy tương đương từ tên hay hậu tố",
      "Theo dõi tín chỉ mâu thuẫn và tình trạng xác minh"
    ],
    "columns": [
      "Mã học phần",
      "Tên học phần",
      "Tín chỉ",
      "Nguồn",
      "Tình trạng xác minh"
    ],
    "scope": "Đã triển khai · Quản lý phiên bản và đối soát nguồn"
  },
  {
    "path": "/khung-chuong-trinh",
    "title": "Khung chương trình",
    "group": "Đào tạo",
    "description": "Quản lý cấu trúc và yêu cầu đào tạo chuẩn theo ngành, trình độ và phiên bản.",
    "features": [
      "Khối kiến thức, học phần bắt buộc và nhóm tự chọn cùng định mức",
      "Yêu cầu không tính tín chỉ, phiên bản và căn cứ nguồn",
      "Giữ riêng mã và tín chỉ chưa xác minh; không tự suy tương đương"
    ],
    "columns": [
      "Mã khung",
      "Tên khung",
      "Ngành",
      "Phiên bản",
      "Tổng tín chỉ",
      "Trạng thái"
    ],
    "scope": "Đã triển khai · Quản lý phiên bản và đối soát nguồn"
  },
  {
    "path": "/chuong-trinh-thuc-te",
    "title": "CTĐT áp dụng",
    "group": "Đào tạo",
    "description": "Quản lý phiên bản chương trình áp dụng và gán cho sinh viên theo căn cứ khóa, ngành, chuyên ngành.",
    "features": [
      "Phiên bản, phạm vi áp dụng, kế thừa và khác biệt so với khung",
      "Liên kết chương trình với từng sinh viên và giữ lịch sử thay đổi",
      "Hiển thị nguồn và phần chưa xác minh; không tự công nhận học phần thay thế"
    ],
    "columns": [
      "Mã chương trình",
      "Tên chương trình",
      "Khóa",
      "Ngành",
      "Khung tham chiếu",
      "Trạng thái"
    ],
    "scope": "Đã triển khai · Quản lý phiên bản và đối soát nguồn"
  },
  {
    "path": "/ke-hoach-dang-ky",
    "title": "Kế hoạch học kỳ",
    "group": "Đào tạo",
    "description": "Quản lý yêu cầu học phần và nhóm tự chọn theo thứ tự kỳ của CTĐT; tách biệt với năm học, học kỳ thực tế.",
    "features": [
      "Phân bổ yêu cầu bắt buộc và nhóm tự chọn theo kỳ kế hoạch",
      "Theo dõi căn cứ và phần chưa xác minh của kế hoạch",
      "Phục vụ đối chiếu tiến độ; không tự trở thành điều kiện tốt nghiệp"
    ],
    "columns": [
      "CTĐT áp dụng",
      "Thứ tự kỳ",
      "Học phần / nhóm tự chọn",
      "Yêu cầu tín chỉ",
      "Nguồn",
      "Tình trạng xác minh"
    ],
    "scope": "Đã triển khai · Quản lý phiên bản và đối soát nguồn"
  },
  {
    "path": "/sinh-vien",
    "title": "Sinh viên",
    "group": "Sinh viên",
    "description": "Quản lý hồ sơ và tình trạng học tập của sinh viên trong suốt quá trình đào tạo.",
    "features": [
      "Một hồ sơ theo mã sinh viên; lọc lớp, khóa, chuyên ngành và trạng thái",
      "Liên kết lớp và CTĐT có căn cứ, giữ nguồn và lịch sử thay đổi",
      "Hồ sơ 360 ở giai đoạn sau: đăng ký, kết quả, rèn luyện và yêu cầu còn thiếu qua các kỳ"
    ],
    "columns": [
      "Mã sinh viên",
      "Họ tên",
      "Khóa",
      "Lớp",
      "Chương trình",
      "Tình trạng"
    ],
    "scope": "Giai đoạn 1: hồ sơ gốc · V1 sau: hồ sơ 360"
  },
  {
    "path": "/quyet-dinh-sinh-vien",
    "title": "Quyết định sinh viên",
    "group": "Sinh viên",
    "description": "Lưu và tra cứu quyết định theo từng sinh viên từ dữ liệu JSON của Trường.",
    "features": ["Nhập JSON có xem trước và xác nhận", "Tra cứu quyết định và lịch sử nhập theo sinh viên"],
    "columns": ["MSSV", "Họ tên", "Số quyết định", "Loại quyết định", "Ngày ký"],
    "scope": "Đã triển khai · Nhập JSON và tra cứu"
  },
  {
    "path": "/mien-giam-hoc-phi",
    "title": "Miễn giảm học phí",
    "group": "Sinh viên",
    "description": "Lưu và tra cứu kết quả miễn giảm học phí theo sinh viên, diện và kỳ từ JSON của Trường.",
    "features": ["Nhập JSON S8 có xem trước và xác nhận", "Tra cứu kết quả và lịch sử thay đổi theo sinh viên"],
    "columns": ["MSSV", "Họ tên", "Diện miễn giảm", "Mức miễn giảm", "Năm học", "Học kỳ", "Số quyết định"],
    "scope": "Đã triển khai · Nhập JSON và tra cứu"
  },
  {
    "path": "/dang-ky-hoc-phan",
    "title": "Đăng ký học phần",
    "group": "Đăng ký & kết quả",
    "description": "Nhập và tra cứu đăng ký theo kỳ thực tế từ bảng điểm chi tiết; đối chiếu với kế hoạch học kỳ; không đăng ký thay sinh viên.",
    "features": [
      "Nhập JSON theo từng sinh viên, có xem trước và xác nhận",
      "Danh sách theo sinh viên và học kỳ; trang chi tiết từng sinh viên gồm môn đã có và chưa có điểm",
      "Đối chiếu kế hoạch học kỳ theo sinh viên/kỳ; danh sách có thể không gồm môn đã hủy đăng ký"
    ],
    "columns": [
      "Mã sinh viên",
      "Họ tên",
      "Năm học",
      "Học kỳ",
      "Chưa có điểm",
      "Đối chiếu"
    ],
    "scope": "Nhập JSON S10 · Tra cứu · Đối chiếu kế hoạch"
  },
  {
    "path": "/diem-so",
    "title": "Điểm học phần",
    "group": "Đăng ký & kết quả",
    "description": "Nhập và tra cứu điểm tổng kết từng lượt học và tổng hợp học kỳ theo nguồn từ bảng điểm chi tiết; v1 không sửa điểm chính thức.",
    "features": [
      "Nhập JSON theo từng sinh viên sau khi đã nhập đăng ký học phần, có xem trước và xác nhận",
      "Danh sách TB học kỳ, TB tích lũy, tín chỉ đạt và xếp loại theo sinh viên/kỳ; trang chi tiết điểm từng học phần và lượt học",
      "Phân biệt chờ điểm, vắng thi (VT), không đạt và điểm thiếu; giữ giá trị nguồn, không tính lại GPA"
    ],
    "columns": [
      "Mã sinh viên",
      "Họ tên",
      "Học phần",
      "Học kỳ",
      "Điểm tổng kết",
      "Kết quả"
    ],
    "scope": "Nhập JSON S10 · Tra cứu điểm và tổng hợp học kỳ"
  },
  {
    "path": "/ren-luyen",
    "title": "Điểm rèn luyện",
    "group": "Đăng ký & kết quả",
    "description": "Tra cứu điểm rèn luyện riêng theo sinh viên và kỳ thực tế.",
    "features": [
      "Nhập điểm rèn luyện S9 có xem trước và xác nhận",
      "Tra cứu theo lớp, sinh viên và kỳ",
      "Giữ giá trị nguồn; thiếu điểm rèn luyện không được xem là điểm thấp"
    ],
    "columns": [
      "Mã sinh viên",
      "Họ tên",
      "Năm học",
      "Học kỳ",
      "Điểm rèn luyện",
      "Nguồn"
    ],
    "scope": "Nhập JSON S9 · Tra cứu · Lịch sử"
  },
  {
    "path": "/tien-do-dang-ky",
    "title": "Tiến độ đăng ký",
    "group": "Theo dõi & báo cáo",
    "description": "GVCN kiểm tra nhanh kết quả đăng ký học phần của cả lớp trong một học kỳ so với kế hoạch học kỳ; tính khi xem, không lưu.",
    "features": [
      "Sinh viên còn học chưa đăng ký học phần trong kỳ",
      "Thiếu học phần bắt buộc hoặc nhóm tự chọn theo kế hoạch; môn đã đạt ở kỳ trước không tính là thiếu",
      "Nợ học phần bắt buộc chưa đăng ký lại; môn ngoài kế hoạch chỉ hiển thị để tham khảo"
    ],
    "columns": ["MSSV", "Họ tên", "CTĐT", "TC đăng ký / kế hoạch", "Còn thiếu", "Nợ chưa đăng ký lại", "Trạng thái"],
    "scope": "Đã triển khai · Theo lớp và học kỳ"
  },
  {
    "path": "/doi-chieu-tien-do",
    "title": "Kiểm tra hoàn thành khung CTĐT",
    "group": "Theo dõi & báo cáo",
    "description": "Chạy kiểm tra theo học kỳ đã chốt điểm: đối chiếu học phần sinh viên đã học với khung CDIO qua ánh xạ CTĐT áp dụng đã duyệt và lưu kết quả theo sinh viên × học kỳ.",
    "features": [
      "CTĐT chuyên ngành đối chiếu phần chung và chuyên ngành của khung; CTĐT chung đối chiếu phần chung",
      "% hoàn thành khung (TC tính vào khung / TC tốt nghiệp), TC phần chung và phần chuyên ngành; lịch sử theo học kỳ",
      "Báo cáo theo khung đọc kết quả đã lưu"
    ],
    "columns": [
      "MSSV",
      "CTĐT",
      "Phạm vi đối chiếu",
      "Kỳ thứ",
      "TC tính vào khung / tốt nghiệp",
      "Phần chung",
      "Phần chuyên ngành",
      "Trạng thái"
    ],
    "scope": "Đã triển khai · Theo học kỳ đã chốt, toàn Khoa, khóa hoặc lớp"
  },
  {
    "path": "/canh-bao-hoc-tap",
    "title": "Cảnh báo học tập",
    "group": "Theo dõi & báo cáo",
    "description": "Sàng lọc sinh viên có nguy cơ bị cảnh báo kết quả học tập theo bộ tiêu chí có trọng số; kết quả là đề xuất để cán bộ xem xét.",
    "features": [
      "Quản lý bộ tiêu chí: ngưỡng, trọng số và bộ mặc định",
      "Chạy đợt đánh giá theo học kỳ, lưu căn cứ từng tiêu chí và điểm rủi ro",
      "Cán bộ xác nhận hoặc bỏ qua đề xuất, đối chiếu quyết định cảnh báo học vụ"
    ],
    "columns": [
      "MSSV",
      "Họ tên",
      "Lớp",
      "Tiêu chí vi phạm",
      "Điểm rủi ro",
      "Xem xét"
    ],
    "scope": "Đã triển khai · Bộ tiêu chí và đợt đánh giá"
  },
  {
    "path": "/canh-bao-ren-luyen",
    "title": "Cảnh báo rèn luyện",
    "group": "Theo dõi & báo cáo",
    "description": "Sàng lọc sinh viên theo điểm rèn luyện đã nhập, xếp mức theo bộ tiêu chí; kết quả để cán bộ xem xét, không sửa điểm.",
    "features": [
      "Xếp mức theo điểm học kỳ, năm học, toàn khóa và số kỳ yếu, kém liên tiếp",
      "Lọc theo mức, tiêu chí, lớp; xem căn cứ từng tiêu chí",
      "Cán bộ xác nhận hoặc bỏ qua kèm ghi chú"
    ],
    "columns": [
      "MSSV",
      "Họ tên",
      "Lớp",
      "Mức",
      "Tiêu chí theo mức",
      "Xem xét"
    ],
    "scope": "Đã triển khai · Bộ tiêu chí và đợt đánh giá"
  },
  {
    "path": "/bo-tieu-chi-canh-bao",
    "title": "Bộ tiêu chí cảnh báo",
    "group": "Theo dõi & báo cáo",
    "description": "Quản lý các bộ tiêu chí dùng để đánh giá cảnh báo học tập và rèn luyện: ngưỡng, trọng số và bộ mặc định.",
    "features": [
      "Bật/tắt tiêu chí, cấu hình ngưỡng và trọng số 1–10",
      "Nhân bản bộ tiêu chí, đặt bộ mặc định cho các đợt đánh giá",
      "Đợt đánh giá đã chạy giữ nguyên cấu hình lúc chạy"
    ],
    "columns": [
      "Mã",
      "Tên",
      "Tiêu chí bật",
      "Tổng trọng số",
      "Mặc định"
    ],
    "scope": "Đã triển khai · Quản lý bộ tiêu chí"
  },
  {
    "path": "/bao-cao",
    "title": "Báo cáo thống kê",
    "group": "Theo dõi & báo cáo",
    "description": "Tổng hợp thông tin đào tạo và sinh viên theo năm học, học kỳ, khóa và ngành.",
    "features": [
      "Lọc kỳ, khóa, lớp và chuyên ngành; mỗi chỉ số đếm sinh viên phân biệt và mở danh sách kèm chi tiết",
      "Xếp loại theo TB tích lũy, rèn luyện theo ngưỡng quy chế, kết quả đăng ký, học phần nhiều sinh viên chưa đạt và cảnh báo học tập",
      "Theo khung CTĐT: tiến độ, khối kiến thức, học phần bắt buộc, nhóm tự chọn và vấn đề ánh xạ; dữ liệu thiếu, phân rã theo lớp"
    ],
    "columns": [
      "Tên báo cáo",
      "Phạm vi dữ liệu",
      "Kỳ báo cáo",
      "Lần cập nhật",
      "Trạng thái"
    ],
    "scope": "Đã triển khai · Theo kỳ, khóa, lớp, chuyên ngành"
  },
  {
    "path": "/he-thong/nguoi-dung",
    "title": "Quản lý người dùng",
    "group": "Hệ thống",
    "description": "Quản lý tài khoản và phân công GVCN theo lớp, năm học (F08, SPEC 13); chỉ Quản trị hệ thống truy cập.",
    "features": [
      "Tài khoản cục bộ: tạo với mật khẩu tạm, gán vai trò, khóa / mở, đặt lại mật khẩu, lịch sử thay đổi",
      "Phân công GVCN theo lớp và năm học; GVCN chỉ xem dữ liệu sinh viên của lớp được phân công"
    ],
    "columns": [
      "Tên đăng nhập",
      "Họ tên",
      "Vai trò",
      "Trạng thái",
      "Đăng nhập gần nhất"
    ],
    "scope": "Đã triển khai · Tài khoản, phân công GVCN"
  },
  {
    "path": "/he-thong/phan-quyen",
    "title": "Phân quyền",
    "group": "Hệ thống",
    "description": "Ma trận vai trò và quyền (F08, SPEC 13); chỉ Quản trị hệ thống truy cập.",
    "features": [
      "Năm vai trò cố định: Quản trị, Ban chủ nhiệm Khoa, Chuyên viên, Trợ lý CTSV, GVCN",
      "Quyền ghi và phạm vi xem dữ liệu sinh viên của từng vai trò; nhiều vai trò được hợp quyền"
    ],
    "columns": [
      "Quyền",
      "Vai trò"
    ],
    "scope": "Đã triển khai · Xem ma trận vai trò và quyền"
  },
  {
    "path": "/he-thong/nhat-ky",
    "title": "Nhật ký hệ thống",
    "group": "Hệ thống",
    "description": "Nhật ký truy cập và lịch sử thay đổi dữ liệu toàn hệ thống (F08, SPEC 13); chỉ Quản trị hệ thống truy cập.",
    "features": [
      "Truy cập: đăng nhập, đăng nhập thất bại, đăng xuất, đổi và đặt lại mật khẩu",
      "Thay đổi dữ liệu: người thực hiện, đối tượng, thao tác, dữ liệu trước và sau; lọc theo tài khoản, thời gian, mã yêu cầu"
    ],
    "columns": [
      "Thời điểm",
      "Tài khoản",
      "Sự kiện / thao tác",
      "Đối tượng",
      "Mã yêu cầu"
    ],
    "scope": "Đã triển khai · Truy cập và thay đổi dữ liệu"
  }
];

export type AcademicModule = (typeof academicModules)[number];
