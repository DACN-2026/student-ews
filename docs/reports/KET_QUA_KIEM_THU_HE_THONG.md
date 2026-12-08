# Kết quả kiểm thử hệ thống SEWS — PHẦN 1

**Thực hiện:** 02–03/11/2026, múi giờ `Asia/Bangkok` (UTC+07). Thời gian ISO trong tệp JSON dùng UTC, cần cộng 7 giờ khi đối chiếu biên bản. **Phạm vi:** chuẩn bị mục 3, AT01 và QT01 của [kế hoạch](../KE_HOACH_KIEM_THU_HE_THONG.md). Chưa chuyển sang phần 2.

**Kết luận:** môi trường kỹ thuật đã chạy được trên PostgreSQL riêng, có dữ liệu D01–D12 và tài khoản kiểm thử, đã kiểm chứng khôi phục. **AT01: BLOCKED; QT01: BLOCKED sau sửa lỗi kỹ thuật.** Chưa đủ điều kiện nghiệm thu P0 hoặc kết luận đúng nghiệp vụ cho phần 2. Các kiểm tra kỹ thuật đạt bên dưới không được quy đổi thành PASS cho toàn bộ ca nghiệm thu.

## 1. Phiên bản, môi trường và bảo toàn dữ liệu

| Thành phần | Ghi nhận |
|---|---|
| Mã nguồn gốc | `b62d37ce61f886f6dd846087669b8ad0df5fdc7c`, commit ngày 18/10/2026, 01:12:13 +07. Bản kiểm thử gồm thay đổi chưa commit của phần 1; xem dấu vân tay tệp trong [checks.json](evidence/part1/checks.json). |
| Kiến trúc | npm monorepo: frontend Next.js App Router/BFF chuyển tiếp `/api/v1`; backend Next.js Route Handlers; Prisma/PostgreSQL; xác thực cookie, RBAC và phạm vi dữ liệu phía máy chủ. `legacy/vite` là mã cũ, không dùng để chạy phần này. |
| Công cụ | Windows x64; Node `22.18.0`; npm `11.5.2`; Next.js `16.3.4`; React `19.2.8`; Prisma theo lockfile; PostgreSQL `18.3`; Postman CLI `1.75.0`. Phiên bản package thực tế trong `checks.json`. Không nâng dependency/CLI. |
| Môi trường có sẵn | `.env`/`.env.local` backend trỏ `127.0.0.1:5432/cntt-portal`. **Không dùng kết nối này để đọc/ghi dữ liệu nghiệp vụ**, không chạy seed/import/migration vào đó. Không sửa các tệp môi trường có sẵn. |
| CSDL thử | Cụm mới tại `.codex-qa/system-test/pgdata`; chỉ lắng nghe `127.0.0.1:55432`; CSDL `sews_system_test`; xác thực SCRAM, thông tin xác thực ngẫu nhiên riêng. `TimeZone` và `log_timezone`: `Asia/Bangkok`. Không sao chép hồ sơ vận hành. |
| Schema | Áp dụng thành công toàn bộ **22 migration** từ repository; cuối cùng `20261011051000_suspension_calendar_activation`. SHA-256 schema trong `checks.json`. Không dùng `db push` để bỏ qua migration. |
| Ứng dụng thử | Frontend `http://127.0.0.1:3100`, backend `http://127.0.0.1:3101`; chỉ bind loopback. `BACKEND_URL` và `ALLOWED_ORIGINS` trỏ hai cổng này; `SUMMER_TERM_CODES=HK03`. `DATABASE_URL`, `JWT_SECRET` được launcher truyền riêng, không ghi giá trị vào bằng chứng. |
| Cách chạy | Sao chép mã sang `.codex-qa/system-test/runtime`, loại `.env*`, `.next*`, `node_modules`, `*.tsbuildinfo`; dùng dependency đã cài qua junction. Build dùng **bản sao khác** tại `build-runtime`. Không dùng build/cache của ứng dụng vận hành. |
| Bundler | Dùng `next dev --webpack` và `next build --webpack` trên bản sao. Turbopack không chấp nhận junction `node_modules` nằm ngoài filesystem root của bản sao. Đây là cấu hình môi trường thử; chưa kết luận `npm run build` mặc định/Turbopack đã đạt. |

Đã đọc `AGENTS.md` gốc, backend, frontend và hai tài liệu người dùng yêu cầu. Trước sửa mã đã đọc hướng dẫn Next.js đi kèm package: `01-app/02-guides/environment-variables.md`, `01-app/01-getting-started/15-route-handlers.md`, phần CLI `next.md`. Áp dụng hướng dẫn `postman:api-engineer`, `postman:api-testing`; đọc PDF theo skill `pdf`. Không có API nguồn bên ngoài được ứng dụng gọi trong các phép tính này; dữ liệu nguồn dùng fixture tổng hợp, không cần mô phỏng dịch vụ để thay thế bằng chứng backend thật.

Git lúc bắt đầu có: sửa `docs/reports/academic-debt-missing-data-analysis-2026-10-11.md`; chưa theo dõi `docs/KE_HOACH_KIEM_THU_HE_THONG.md`, `docs/TOM_TAT_HE_THONG_VA_DU_LIEU_API.md`, `docs/chuc-nang-chinh/`. Giữ nguyên các thay đổi này; không reset/clean/stash, không commit/push. Tệp `next-env.d.ts` được typegen phát sinh thay đổi đã được trả lại nội dung trước kiểm thử vì ban đầu không có chỉnh sửa của người dùng ở tệp đó.

## 2. Danh sách đủ 41 ca và trạng thái

Trạng thái ban đầu của **tất cả 41 ca: Chưa chạy**. Cột cuối chỉ phản ánh phạm vi phần 1. Chạy bộ test có sẵn hoặc smoke không đồng nghĩa đã thực hiện đủ ca NV/BI/CN qua API, giao diện và căn cứ độc lập.

| Mã | Nội dung | Ban đầu | Sau phần 1 |
|---|---|---|---|
| AT01 | Thông tin xác thực API | Chưa chạy | BLOCKED |
| QT01 | Chính sách cảnh báo đúng kỳ | Chưa chạy | BLOCKED |
| NV01 | GPA học kỳ trống | Chưa chạy | Chưa chạy |
| NV02 | Trượt A rồi học lại đạt | Chưa chạy | Chưa chạy |
| NV03 | Chuyển ngành có công nhận | Chưa chạy | Chưa chạy |
| NV04 | Bảo lưu hợp lệ | Chưa chạy | Chưa chạy |
| NV05 | Tiếp nhận chuyển trường | Chưa chạy | Chưa chạy |
| NV06 | VT chưa có kết quả cuối | Chưa chạy | Chưa chạy |
| NV07 | 60 TC thuộc khóa cũ | Chưa chạy | Chưa chạy |
| NV08 | Hai kỳ liên tiếp bị cảnh báo | Chưa chạy | Chưa chạy |
| NV09 | 150 TC, ngoại ngữ chưa xác minh | Chưa chạy | Chưa chạy |
| NV10 | Thôi học đã bị thu hồi | Chưa chạy | Chưa chạy |
| NV11 | Học lại đạt trong hè | Chưa chạy | Chưa chạy |
| NV12 | Cố vấn xem ngoài phạm vi | Chưa chạy | Chưa chạy |
| BI01 | Biên 35/70/105 TC | Chưa chạy | Chưa chạy |
| BI02 | Biên GPA theo trình độ | Chưa chạy | Chưa chạy |
| BI03 | Biên GPA kỳ đầu/kỳ tiếp theo | Chưa chạy | Chưa chạy |
| BI04 | Biên nợ 23/24/25 TC | Chưa chạy | Chưa chạy |
| BI05 | Biên không đạt 50%, mẫu số 0 | Chưa chạy | Chưa chạy |
| BI06 | Biên tổng TC và cấu trúc CTĐT | Chưa chạy | Chưa chạy |
| BI07 | Biên hiệu lực quyết định | Chưa chạy | Chưa chạy |
| CN01 | Phiên đăng nhập | Chưa chạy | Chưa chạy |
| CN02 | Quyền và phân công | Chưa chạy | Chưa chạy |
| CN03 | Hồ sơ và danh sách | Chưa chạy | Chưa chạy |
| CN04 | Tiếp nhận API | Chưa chạy | Chưa chạy |
| CN05 | Định danh và nhập lặp | Chưa chạy | Chưa chạy |
| CN06 | Chương trình và kế hoạch | Chưa chạy | Chưa chạy |
| CN07 | Mã tương đương | Chưa chạy | Chưa chạy |
| CN08 | GDTC/GDQP/SHCD | Chưa chạy | Chưa chạy |
| CN09 | Phạm vi tốt nghiệp | Chưa chạy | Chưa chạy |
| CN10 | Quyết định rời học | Chưa chạy | Chưa chạy |
| CN11 | Rèn luyện và miễn giảm | Chưa chạy | Chưa chạy |
| CN12 | Vòng đời hỗ trợ | Chưa chạy | Chưa chạy |
| CN13 | Quá hạn và xử lý đồng thời | Chưa chạy | Chưa chạy |
| CN14 | Chạy lại và hồ sơ hỗ trợ | Chưa chạy | Chưa chạy |
| CN15 | Đối chiếu báo cáo | Chưa chạy | Chưa chạy |
| CN16 | Lịch sử và phiên bản | Chưa chạy | Chưa chạy |
| CN17 | Tệp xuất | Chưa chạy | Chưa chạy |
| CN18 | Bộ lọc và tải giao diện | Chưa chạy | Chưa chạy |
| CN19 | Lỗi API kỹ thuật | Chưa chạy | Chưa chạy |
| CN20 | Thời gian phản hồi | Chưa chạy | Chưa chạy |

Tổng sau phần 1: **0 PASS, 0 FAIL còn mở ở cấp ca, 2 BLOCKED, 39 Chưa chạy, 0 Không áp dụng**. Lỗi QT01 đã tái hiện trước sửa được giữ riêng, không xóa lịch sử thất bại.

## 3. Dữ liệu, tài khoản và căn cứ mong đợi

Fixture `part1-v2`: **22 sinh viên tổng hợp**, 2 lớp `TEST-A`/`TEST-B`, 2 khóa `TEST-K44`/`TEST-K45`, 2 CTĐT `TEST-X`/`TEST-Y`, 9 kế hoạch khóa phiên bản 1 với 63 dòng môn theo kỳ. Hai CTĐT tổng hợp có 50 môn bắt buộc × 3 TC = 150 TC; có thêm `TEST-A-OTHER` cùng tên nhưng khác mã với `TEST-A`. Đây là chuẩn thử, chưa phải CTĐT đã được trường phê duyệt.

| Tài khoản | Vai trò/phạm vi thực tế | Trạng thái đăng nhập đã thử |
|---|---|---|
| `TEST-admin` | Một vai trò, `system`, đủ quyền quản trị thử | 200 |
| `TEST-faculty` | Một vai trò, `faculty`, hồ sơ cán bộ thuộc `TEST-IT` | 200 |
| `TEST-advisor-A` | Một vai trò, `assigned_classes`; chỉ lớp `TEST-A`, phân công ở 4 kỳ | 200 |
| `TEST-advisor-B` | Một vai trò, `assigned_classes`; chỉ lớp `TEST-B`, phân công ở 4 kỳ | 200 |
| `TEST-viewer` | Một vai trò, `all_students`, chỉ quyền `.read` | 200 |
| `TEST-unassigned` | Một vai trò, `assigned_classes`, không có phân công | 200 |
| `TEST-inactive` | Một vai trò, không có phân công, `isActive=false` | 401 |

Không tài khoản cố vấn nào có vai trò bổ sung mở rộng phạm vi. Các lần đăng nhập trên chỉ xác nhận môi trường/tài khoản, chưa bao phủ CN01/CN02/NV12. Mật khẩu ngẫu nhiên và khóa phiên thử chỉ ở `.codex-qa/system-test/private.json` bị Git bỏ qua. Harness đọc trực tiếp trong bộ nhớ; không có mật khẩu/token trong manifest/báo cáo. Cần đăng nhập giao diện thì đọc tệp riêng trên máy, không gửi nội dung vào hội thoại hay tài liệu chia sẻ.

Lịch thử: HK01/2025–2026 (01/09/2025–15/01/2026), HK02 (16/01–15/06/2026), HK03 (16/06–15/08/2026), HK01/2026–2027 hiện tại (01/09/2026–15/01/2027). Các kỳ cũ có mốc khóa điểm. Quan hệ hè được khai báo rõ: HK03 nằm giữa HK02/2025–2026 và HK01/2026–2027. **Chưa có xác nhận từ trường về lịch này và việc dữ liệu nguồn đã gộp hè vào GPA/tín chỉ kỳ chính**; giữ `sourceMergeStatus=UNVERIFIED`.

| Dữ liệu | Hồ sơ/biến thể đã tạo | Mong đợi độc lập dùng để chuẩn bị |
|---|---|---|
| D01 | `TEST-D01`: GPA kỳ null, đăng ký và lượt TEST-A không đạt | Không thay null bằng 0; tiêu chí không cần GPA vẫn có thể xét. |
| D02 | `TEST-D02`, `TEST-D02-PENDING`: trượt 3 TC HK01; học lại đạt hoặc chờ ở HK02 | Nợ A còn 3 trước khi đạt; sau đạt chỉ công nhận 3 TC một lần; chờ chưa giải quyết nợ. |
| D03 | `TEST-D03`: hiện thuộc Y, payload thể hiện chương trình X, quyết định chuyển ngành/công nhận A ở HK02; mã cùng tên A-OTHER không có công nhận | Công nhận A theo mốc; không tự tương đương do cùng tên. Còn chờ học vụ duyệt ánh xạ và phạm vi CTĐT theo thời gian. |
| D04 | `TEST-D04`, `TEST-D04-RETURN`: nghỉ HK02, không có đăng ký, GPA null; biến thể trở lại HK01/2026–2027 | Không gán bỏ đăng ký trong kỳ nghỉ; chỉ trở lại theo quyết định. |
| D05 | `TEST-D05`: tiếp nhận chuyển trường HK02, kết quả R và quyết định; không tạo tổng hợp kỳ trước tiếp nhận | Không tính các kỳ trước tiếp nhận thành bỏ đăng ký; giữ căn cứ công nhận 3 TC. |
| D06 | `TEST-D06-UNKNOWN/PASS/FAIL`: ba payload VT, lần lượt không có IsPass, đánh dấu đạt, không đánh dấu đạt rõ ràng | Giữ VT, không có điểm số thay thế. `isPass=false` mặc định DB không được dùng thay payload không xác định. Lưu `scoreStatus=special` đúng constraint, không biến VT thành ô điểm thiếu. |
| D07 | `TEST-D07`: khóa hành chính cũ, 20 môn đạt × 3 TC; tổng hợp nguồn tổng hợp 60 TC, GPA 1,5 | 60 TC nằm trong khoảng năm 2 theo bảng QĐ600; GPA 1,5 ở giữa 1,4/1,8. Chưa xác nhận QĐ600 áp dụng cho khóa cũ, không dùng mã nguồn để tự xác nhận phạm vi. GPA giữ theo payload, không tự tính lại. |
| D08 | `TEST-D08`, `-SUMMER`, `-REPRIEVE`, `-LATE` | Hai quyết định kỳ chính; biến thể SUMMER có cảnh báo HK02 và HK01 năm sau với HK03 xen giữa; cứu xét riêng; ngày ký muộn riêng kỳ áp dụng. Chuỗi dẫn tới xử lý học vụ còn chờ làm rõ QĐ600/TB1270. |
| D09 | `TEST-D09`, `-PASS`, `-FAIL`: mỗi hồ sơ đủ 50 môn đạt/150 TC; điều kiện khác có bằng chứng tổng hợp, ngoại ngữ NOT_AVAILABLE/PASSED/NOT_PASSED | Ba trạng thái khác nhau; đủ tổng TC chưa đủ mọi điều kiện. Chưa có xác nhận chuẩn CTĐT/ngoại ngữ dùng để nghiệm thu. |
| D10 | `TEST-D10`: quyết định thôi học và quyết định thu hồi nêu đúng số, hai mốc kỳ khác nhau | Giữ lịch sử trước thu hồi; không tiếp tục áp dụng sau mốc thu hồi. |
| D11 | `TEST-D11`: TEST-A trượt HK02, học lại đạt HK03, payload từng lượt riêng | Nghĩa vụ chỉ được giải quyết từ mốc kết quả đạt; không sửa ngược lịch sử. Gộp hè còn chờ xác nhận. |
| D12 | `TEST-D12` lớp B: hồ sơ, điểm, kết quả cảnh báo từ các đợt QT01 và hồ sơ hỗ trợ giao cố vấn B | Dữ liệu sẵn để phần sau thử truy cập trực tiếp bằng cố vấn A; chưa thực hiện NV12. |

Có thêm `TEST-QT01` lớp B, GPA 0,9 ở hai kỳ, phục vụ kiểm tra snapshot. [Manifest](evidence/part1/fixture-manifest.json) chứa UUID, kỳ, phạm vi và kết quả mong đợi; [environment.json](evidence/part1/environment.json) chứa kiểm tra cấu trúc dữ liệu và tài khoản. Payload là **SYNTHETIC**, không được xem là phép đối chiếu ba lớp nguồn thật → SEWS → giao diện. Chưa chuẩn bị dữ liệu 125 hồ sơ, bộ đo hiệu năng hay toàn bộ biến thể của 39 ca chưa chạy.

## 4. AT01 — BLOCKED

Đã đọc công khai bằng HTTP GET ẩn danh `llms.txt` và 8 trang API APIdog, kiểm tra 543 tệp text Git theo dõi, tệp chưa theo dõi không bị ignore, 40 commit reachable/1.281 blob lịch sử liên quan. Có kiểm tra literal header, giá trị example trong OpenAPI YAML không có dấu nháy, rồi đối chiếu chính xác các giá trị ứng viên với Git, bundle, log và báo cáo. Kết quả chi tiết, HTTP status, SHA-256 trang, vị trí dòng, phạm vi và giới hạn ở [at01.json](evidence/part1/at01.json).

**AT01-01, mức P0:** có **2 giá trị ứng viên dạng khóa, mỗi giá trị 55 ký tự, tại 7 ví dụ header `X-API-KEY` công khai**:

| Dấu vân tay SHA-256 | Vị trí công khai |
|---|---|
| `24bca82a82bbd6538381b1d594e920fc8d5c5e520132692ac747cd7da610991a` | 6 trang: danh sách sinh viên dòng 34; điểm học tập lớp dòng 34; rèn luyện lớp dòng 34; quyết định dòng 30; miễn giảm dòng 25; bảng điểm chi tiết dòng 23. URL đầy đủ trong bằng chứng. |
| `b20273e8041e98fc66a62afede048b5f5a9dfde2b930323a8a0c6bca5bea16f6` | Trang chi tiết CTĐT, dòng 44. |

Không tìm thấy giá trị ứng viên trong phạm vi Git/lịch sử, bundle, log và tệp báo cáo đã kiểm tra; các payload HTML/JS/API giao diện được kiểm tra bằng HTTP không chứa các giá trị đó. Không suy kết quả này thành bằng chứng tuyệt đối về mọi bundle/giao diện/log từ xa hay tệp nén/binary. `.env` chứa bí mật cục bộ bị ignore; frontend chỉ có cấu hình backend, không có biến nguồn API công khai được cấu hình trong tệp đã đọc.

**Chặn:** chưa có chủ sở hữu xác nhận đây là khóa thật hay mẫu, còn hiệu lực hay không và được phép công khai hay không. Không dùng khóa phát hiện được để dò khả năng truy cập; không tự thu hồi/đổi khóa; không liên hệ hay gửi thông tin cho đơn vị khác. Chủ dịch vụ/đơn vị quản lý APIdog cần xác nhận trạng thái, xử lý nếu có lộ khóa thật, cung cấp bằng chứng. Chỉ khi có ủy quyền và môi trường phù hợp mới thực hiện yêu cầu đọc để kiểm chứng khóa cũ/thay thế như kế hoạch. Vì vậy **không PASS AT01**.

## 5. QT01 — BLOCKED sau sửa lỗi

### 5.1. Căn cứ ngoài mã nguồn đã đọc

PDF là bản scan; đã render và đọc trực tiếp trang, không suy từ tên tệp hoặc mã nguồn.

| Nguồn độc lập | Nội dung kiểm chứng và giới hạn |
|---|---|
| QĐ600/QĐ-ĐHĐL ngày 31/08/2021, [PDF](../Quyet-dinh-so-600-QD-DHDL-ve-viec-ban-hanh-Quy-che-dao-tao-trinh-do-dai-hoc-cua-Truong-Dai-hoc-Da-Lat-VER1.pdf), trang PDF 1, 22, 25–26, 31–32 | Quyết định Điều 2: hiệu lực năm học 2021–2022. Quy chế Điều 25: khóa tuyển sinh K45 trở đi; khóa đã tuyển sinh tiếp tục quy định hiện hành bảo đảm quyền lợi. Điều 15.7: <35, 35–<70, 70–<105, ≥105 TC; Điều 15.8: gộp hè vào kỳ chính trước để xét trình độ. Điều 18: không đạt **>50%**, nợ **>24 TC**, GPA kỳ **<0,8** kỳ đầu/**<1,0** các kỳ tiếp; GPA tích lũy **<1,2/1,4/1,6/1,8** theo trình độ. Điều 18.2.a ghi cảnh báo **quá 2 lần liên tiếp**. |
| SHA-256 QĐ600 | `6e1932e7a8463e7f64785894f97a27c6783d50d0833f7b1632e343e2906bd3d3`; khớp checksum trong snapshot chính sách kiểm thử. |
| TB1270/TB-ĐHĐL ngày 06/08/2025, [PDF](<../1270_TB-DHDL Thong bao xu ly hoc vu hoc ky II_2024-2025.pdf>), trang PDF 1 | Riêng kỳ II/2024–2025, sinh viên chính quy khóa 45–48. Có các ngưỡng trên; bổ sung trường hợp không đăng ký không có lý do chính đáng. Mục 2.2 ghi cảnh báo **02 học kỳ liên tiếp trở lên**, cứu xét, không đăng ký 02 kỳ, thời gian tối đa. Không tự áp dụng thông báo của một kỳ cho mọi kỳ/khóa. |
| SHA-256 TB1270 | `6a63ed99ba5e97e2c28791793c6511b1dc3f6e970767ef323bb073646ad62b01`. |

Các ngưỡng số trong snapshot thử khớp nội dung QĐ600 đã đọc. Tuy nhiên chưa có bảng do người phụ trách học vụ xác nhận về văn bản thay thế/sửa đổi, chính sách khóa trước K45, phạm vi CTĐT, kỳ bắt đầu/kết thúc, cách xét cứu xét và sự khác biệt chuỗi cảnh báo giữa hai văn bản. Chưa có mốc đổi chính sách thật được xác nhận để kết luận QT01 nghiệp vụ PASS. Ngày ký văn bản, năm bắt đầu hiệu lực, kỳ xét và thời điểm chạy đã ghi riêng.

### 5.2. Những hành vi đã thực thi trên API và CSDL riêng

Tài khoản `TEST-admin`, hồ sơ `TEST-QT01` và cùng phạm vi lớp B ở hai kỳ HK01/HK02 năm 2025–2026. Tạo hai cấu hình tổng hợp `TEST-QT01-v1/v2` (phiên bản DB thực tế **2 và 3**, do migration đã có phiên bản nền). Chỉ đổi biên cảnh báo nội bộ 0,2 → 0,4, không giả danh một văn bản trường mới. Các cấu hình QĐ600 là `draft`, profile chạy chủ động `QD600_PARTIAL_REGULATORY`, `OFFICIAL`; nhãn OFFICIAL của run không phải quyết định học vụ do trường ban hành.

| Kiểm tra | Thực tế | Kết luận cục bộ |
|---|---|---|
| Tạo R1/R2 ở hai kỳ với policyId cụ thể | HTTP 201, completed; đợt có UUID riêng, ghi kỳ/phạm vi/policyId/version/schema/engine/definition hash | Đạt kỹ thuật, chưa xác nhận tính hợp lệ của chuyển chính sách thật |
| Mở lại R1 sau cấu hình mới | GET 200; SHA-256 snapshot trước/sau giống nhau; toàn bộ kết quả sinh viên giữ nguyên | Đạt kỹ thuật API/DB |
| Sửa policy đã dùng trong đợt completed | PATCH 422 `POLICY_VERSION_IMMUTABLE` | Đạt kỹ thuật |
| Chạy khóa không có trong danh sách áp dụng | 422 `REGULATORY_POLICY_NOT_APPLICABLE`; không fallback sang legacy | Đạt kỹ thuật |
| Chạy cấu hình ghi hiệu lực 2099–2100 cho 2025–2026 | Trước sửa: 201, completed. Sau sửa: 422 `REGULATORY_POLICY_NOT_YET_EFFECTIVE`; số run trước/sau không đổi | Lỗi QT01-01 đã sửa, kiểm thử lại đạt |

[qt01.json](evidence/part1/qt01.json) chứa định danh hiện có, hash và snapshot chính sách. [policy-runtime.json](evidence/part1/policy-runtime.json) được đọc từ CSDL thử: snapshot đợt schema **6**, bộ tính thực tế `academic-warning-qd600-article18-and-progress-v24`; schema chính sách **1**, engine metadata chính sách `academic-warning-qd600-article18-pending-v1`. Không đồng nhất hai loại phiên bản này. Tệp cũng lưu phạm vi, capability/coverage và hash 9 kế hoạch phiên bản 1; các kế hoạch thử không có nhóm tự chọn. Profile QĐ600 kiểm soát có thể chạy khi nguồn đợt progress/completion chưa có, nên không dùng nó để xác nhận đầy đủ tiến độ hay tốt nghiệp. [qt01-before-fix.json](evidence/part1/qt01-before-fix.json) giữ lỗi trước sửa; [qt01-initial-fixture-gap.json](evidence/part1/qt01-initial-fixture-gap.json) giữ lần đầu bị chặn vì fixture chưa có quan hệ khóa–CTĐT qua kế hoạch. Các UUID của hai bằng chứng cũ thuộc lần khởi tạo trước, không còn trong CSDL sau reset; bằng chứng không bị thay bằng kết quả thành công mới.

**Sửa QT01-01:** `academic-warning-policy.ts` kiểm tra định dạng năm học và so năm bắt đầu hiệu lực với **năm học của kỳ xét**, không so đồng hồ hiện tại. `academic-warnings.ts` gọi chốt trước tạo run; năm không xác định/không hợp lệ trả 422 thay vì áp dụng ngầm. Bổ sung 2 test hồi quy: trước/tại/sau năm hiệu lực; năm thiếu/sai định dạng. Không sửa ngưỡng của trường, không tự phê duyệt phạm vi, không sửa kết quả lịch sử vận hành. Kiểm thử hợp đồng chính sách 14/14 đạt; full suite, kiểu và build được chạy lại.

**Chặn QT01-02:** Phòng QLĐT/đầu mối học vụ khoa cần xác nhận ma trận chính sách gồm điều khoản, phiên bản, khóa/CTĐT, kỳ hiệu lực, toán tử, kỳ hè và cứu xét. Mô hình hiện tại mới có `effectiveFromAcademicYear` và danh sách UUID khóa; phép thử năm hiệu lực không chứng minh khả năng chọn chính sách đúng ranh giới **học kỳ** hoặc toàn bộ phạm vi CTĐT. Chưa chạy kiểm tra trực quan giao diện lịch sử/xuất báo cáo. Nguy cơ nội bộ vẫn phải phân biệt quyết định chính thức. Tổng trạng thái **BLOCKED**, không PASS.

## 6. Kiểm chứng môi trường và sự cố chuẩn bị

| Kiểm tra đã chạy | Kết quả/phạm vi |
|---|---|
| Migration và nhận diện DB | 22 migration áp dụng, đúng database/port/data_directory; kiểm tra múi giờ Bangkok. |
| Kiểm tra fixture/tài khoản | 22 sinh viên, 7 tài khoản, đúng một vai trò/tài khoản, phân công A/B ở 4 kỳ; đăng nhập 6 active = 200, inactive = 401; dữ liệu và các biến thể tồn tại. |
| Chạy seed lại | No-op trên fixture đã hoàn tất; không tăng số bản ghi. |
| Khôi phục thật | `pg_dump -Fc`, thêm `TEST-RESTORE-PROBE`, `pg_restore --clean --if-exists`; **56 bảng** có số dòng/hash trước–sau khớp, bản ghi probe không còn. Dump riêng chứa thông tin xác thực thử dạng lưu DB, chỉ giữ trong thư mục bị ignore. |
| Hồi quy tự động | Backend **416 test: 415 đạt, 1 skip**; frontend **58/58 đạt**. Tổng **474 = 473 đạt + 1 skip**, không fail. Skip: thiếu đặc tả SWE OpenAPI ngoài repository; không coi skip là PASS. |
| Typecheck | Cả hai workspace đạt sau sửa. Lỗi kiểu ở script fixture trong vòng chuẩn bị đã được sửa, kiểm tra lại đạt. |
| Lint | Exit 0; backend 2 cảnh báo, frontend 14 cảnh báo tại các vị trí có sẵn, không có lỗi. |
| Build | Cả hai ứng dụng đạt với Webpack trong `build-runtime` riêng. Chưa xác nhận production deployment hoặc build mặc định Turbopack. |
| HTTP smoke | Có tài khoản thử, health trực tiếp/BFF, trang login, guard, cookie/refresh thiếu token, origin, dashboard, phân trang, rèn luyện và completion-run. Nhánh export **SKIP** theo phạm vi phần 1. Kết quả cuối trong `checks.json`. |
| Postman thật | GET `http://127.0.0.1:3101/api/v1/healthz`; 2 assertion: HTTP 200 và `database=connected`, exit 0. Không có collection hiện hữu; dùng request nhỏ, không khởi tạo/publish workspace không cần thiết. Đã thử `postman status` cuối luồng: CLI 1.75.0 trả `unknown command 'status'`, exit 1; không thể dùng lệnh này xác nhận thiết lập. Không tự nâng CLI; bằng chứng health là request thực, không phải workspace/collection đã đồng bộ. |

Sự cố môi trường đã xử lý: Turbopack không chấp nhận junction của bản sao → dùng Webpack. Build từng dùng chung bản sao dev làm React Client Manifest không khớp, smoke `/renew` trả 500 → tách `build-runtime`, khởi động lại **chỉ hai cây tiến trình do launcher tạo**, kiểm thử lại. Giữ [bằng chứng smoke trước sửa](evidence/part1/smoke-before-runtime-isolation-fix.txt); kết quả cuối và log đường dẫn cục bộ trong `checks.json`. Các lỗi fixture ban đầu (quyền đã được migration tạo; VT special; trạng thái ngoại ngữ `NOT_PASSED`) được sửa theo schema và khởi tạo lại CSDL thử; transaction lỗi rollback, không sửa dữ liệu vận hành.

## 7. Hướng dẫn dùng tiếp, chạy lại và khôi phục

Chạy tại `D:\Student Monitoring System`. Không dùng các lệnh seed/import mặc định của dự án cho bộ thử này vì chúng có thể đọc `.env` vận hành. Launcher không nhận URL đích từ người chạy; thao tác reset/restore/migrate kiểm tra database, port và `data_directory` đúng cụm riêng.

```powershell
# Máy hiện tại: cụm DB và hai ứng dụng thử đã chạy.
node scripts/system-test-env.cjs check
node scripts/system-test-env.cjs smoke

# Sau sửa mã, cập nhật bản sao đang được Next dev theo dõi.
node scripts/system-test-env.cjs sync

# Khôi phục baseline đã kiểm chứng, bỏ thay đổi phát sinh của nhóm ca thử.
# Baseline có fixture v2 và các đợt QT01 hợp lệ, chưa có ghi của phần 2.
node scripts/system-test-env.cjs restore
node scripts/system-test-env.cjs check

# Khởi tạo trên máy/lần chạy mới: cần PostgreSQL bin và npm dependencies đã cài.
# TEST_PG_BIN có thể trỏ thư mục bin PostgreSQL; mặc định PostgreSQL/18/bin.
node scripts/system-test-env.cjs init
node scripts/system-test-env.cjs start-db
node scripts/system-test-env.cjs migrate
node scripts/system-test-env.cjs seed
node scripts/system-test-env.cjs start
node scripts/system-test-env.cjs qt01
node scripts/system-test-env.cjs verify

# Lặp lại từ CSDL trắng: CHỈ database thử cố định sẽ bị xóa/tạo lại.
node scripts/system-test-env.cjs reset
node scripts/system-test-env.cjs migrate
node scripts/system-test-env.cjs seed
node scripts/system-test-env.cjs qt01
node scripts/system-test-env.cjs verify

# Kiểm tra P0 và build lại khi cần.
node scripts/system-test-at01.cjs
node scripts/system-test-env.cjs build

# Dừng ứng dụng do launcher tạo; dừng DB thử riêng nếu không dùng nữa.
node scripts/system-test-env.cjs stop
node scripts/system-test-env.cjs stop-db
```

`start` từ chối khởi chạy trùng khi 3100/3101 đã có tiến trình; dùng `sync`/`smoke` khi môi trường hiện tại còn chạy. `stop` dùng danh sách PID do launcher ghi; không dùng tệp PID cũ sau khi máy khởi động lại hoặc đã thay tiến trình. Sau khi đã dừng, `start-db` rồi `start` để tiếp tục. `reset` tạo UUID mới: luôn đọc lại manifest, không hardcode UUID của lần trước. `qt01` tạo thêm policy/run thử mỗi lần; reset/restore khi cần baseline. `verify` kiểm tra fixture, đăng nhập, tạo snapshot mới và thực hiện ghi/khôi phục thử, nên chạy sau reset+QT01; **không dùng để ghi đè baseline sau khi đã tạo dữ liệu cần giữ ở phần sau**. `snapshot` chỉ dùng khi chủ ý đổi baseline.

Tệp riêng cần giữ cục bộ: `private.json`, `baseline.dump`, `pgdata`, cache và log dưới `.codex-qa/system-test`. Không đưa các tệp đó vào Git hoặc gửi kèm báo cáo. Dùng manifest chia sẻ thay thông tin xác thực. Harness tự đọc mật khẩu trong bộ nhớ khi chạy smoke/QT01/verify. Sau restore, đăng nhập lại nếu phiên trình duyệt đã bị khôi phục về mốc cũ.

## 8. Mức sẵn sàng cho phần 2 và việc còn chặn

**Sẵn sàng kỹ thuật có điều kiện:** có thể dùng môi trường thử để tiếp tục ghi nhận hành vi của D01–D12; dữ liệu giả, tài khoản, API thật, snapshot và đường khôi phục đã tồn tại. Chưa thực hiện các ca của phần 2 và chưa nghiệm thu dữ liệu nguồn thật.

**Chưa sẵn sàng kết luận PASS nghiệp vụ/nghiệm thu:** (1) chủ khóa API xác nhận/giải quyết hai giá trị công khai; (2) học vụ xác nhận bảng chính sách, khác biệt QĐ600/TB1270, khóa cũ và ranh giới kỳ/CTĐT; (3) xác nhận quan hệ hè–kỳ chính và ý nghĩa gộp kết quả nguồn; (4) phê duyệt CTĐT/ánh xạ và điều kiện tốt nghiệp cho hồ sơ mẫu. Đây là thiếu căn cứ phê duyệt, không phải kết luận dữ liệu API bị thiếu. Giữ các ca phụ thuộc ở BLOCKED khi chưa có căn cứ; tiếp tục việc độc lập trong phạm vi được giao ở phần sau.


## 9. PHẦN 2 — Dữ liệu, CTĐT và tiến độ đào tạo

**Thực hiện ngày 03/11/2026, Asia/Bangkok.** Chỉ xét NV02, NV03, NV11, CN03, CN04, CN05, CN06, CN07, CN11. Nội dung phần 1 ở trên và toàn bộ 9 tệp bằng chứng phần 1 được giữ nguyên. Không chuyển sang phần khác.

**Kết quả:** 17 phép kiểm tra tự động qua API/CSDL đạt, 0 phép còn lỗi sau sửa; đã tái hiện và sửa **6 lỗi hành vi**. Bộ test hiện có sau bổ sung hồi quy: **474 đạt, 1 skip**, không fail. Tuy nhiên **cả 9 ca nghiệm thu vẫn BLOCKED**, vì chưa thực hiện được bước quan sát giao diện thực tế bắt buộc; NV03/NV11/CN04/CN07/CN11 còn các giới hạn nguồn hoặc xác nhận học vụ nêu dưới đây. Không chuyển kết quả kỹ thuật thành PASS toàn ca.

### 9.1. Môi trường, kết quả mong đợi và giới hạn bằng chứng

Đã đọc lại AGENTS.md gốc/backend/frontend, hai tài liệu kế hoạch/tóm tắt API và báo cáo phần 1. Mã nền vẫn `b62d37ce61f886f6dd846087669b8ad0df5fdc7c`, cộng thay đổi chưa commit của phần 1/2; SHA-256 của 12 tệp phần 2 tại [checks.json](evidence/part2/checks.json). Không đổi schema, dependency hay cấu hình `.env` có sẵn. Đã đọc hướng dẫn Route Handlers của Next.js cài trong `node_modules/next/dist/docs` trước sửa mã.

Trước harness ghi, kiểm tra lại `current_database()`, cổng, `data_directory`: đúng `sews_system_test`, `127.0.0.1:55432`, thư mục `.codex-qa/system-test/pgdata`. API 3101, BFF/frontend 3100; múi giờ Bangkok. Giữ `baseline.dump` phần 1, tạo bản chụp riêng `part2/entry.dump`; mọi lần chạy lại harness đều khôi phục **CSDL thử** từ bản này. Có một sự cố unit test dùng nhầm kết nối kế thừa, được công khai ở mục 9.5, không được lược bỏ khỏi kết luận an toàn môi trường.

[expected.json](evidence/part2/expected.json) được ghi trước chạy ca; [expanded-expected.json](evidence/part2/expanded-expected.json) ghi mong đợi mở rộng trước vòng tương ứng. Căn cứ là yêu cầu người dùng, hợp đồng trường dữ liệu và CTĐT tổng hợp đã định trước; không lấy kết quả tính của ứng dụng làm oracle. Các assertion bảo toàn GPA, tín chỉ, khóa định danh, mốc kỳ và snapshot có trong harness để chạy lại.

Bổ sung lớp/khóa `TEST-P2-A`/`TEST-P2`, chương trình X yêu cầu A+B, chương trình Y yêu cầu A+Y, mỗi môn 3 TC; A và B có cùng tên nhưng mã riêng. Tạo 125 hồ sơ danh sách có tên tiếng Việt, 11 hồ sơ tình huống, 1 hồ sơ CRUD được xóa mềm, 1 hồ sơ thử tạo đồng thời. Cuối đợt có **160 sinh viên tổng cộng, 159 active; 138 bản ghi thuộc TEST-P2, gồm 1 xóa mềm**. Giữ 7 tài khoản phần 1; kiểm tra quản lý dùng `TEST-admin`, thử từ chối ghi bằng `TEST-viewer`. Không tạo thêm quyền/vai trò.

Chuỗi bằng chứng đã thực hiện:

- Điểm/CTĐT: payload tổng hợp có dạng nguồn → HTTP import thật → PostgreSQL → API SEWS. Giữ cả trường mở rộng chưa dùng trong `sourcePayload` của lượt học/điểm; so sánh nội dung JSON, không đòi thứ tự khóa JSONB giống chuỗi byte gốc.
- Công nhận R và rèn luyện: đối tượng nguồn tổng hợp → **hàm mapper thật `supplementMonitoringData`** với Prisma trỏ CSDL thử → dữ liệu lưu → API. Không thay mapper bằng stub; không gọi dịch vụ bên ngoài. Quyết định chuyển ngành tổng hợp được tạo làm căn cứ có mốc HK02 và ngày ký riêng.
- Miễn giảm: request theo hợp đồng **API nhập nội bộ** → CSDL → API danh sách. Không khẳng định đã kiểm chứng toàn bộ luồng fetch/mapping `Coefficient` từ API Trường.
- Nguồn thật: chưa gọi do trạng thái khóa ở AT01 chưa được chủ quản xác nhận; chưa kiểm chứng timeout/HTTP/schema nguồn qua transport thật. Rỗng/null và tình huống nghiệp vụ không bị tự quy thành thiếu dữ liệu nguồn.
- Giao diện: **chưa quan sát được**. In-app browser báo `The browser access host is unavailable`. Khi chọn Chrome qua Computer Use, công cụ dừng vì không xác định chắc chắn URL để áp dụng chính sách. Đã dừng thao tác giao diện, không dùng công nghệ khác để vượt cơ chế này và không lấy HTML/HTTP làm bằng chứng giao diện. Đây là chặn công cụ, không phải kết luận giao diện bị lỗi.

### 9.2. Kết quả theo từng mã ca

| Ca | Mong đợi độc lập chính | Trước sửa / nguyên nhân | Sau sửa, bằng chứng API/CSDL | Trạng thái toàn ca / việc còn thiếu |
|---|---|---|---|---|
| **NV02** | A=3 TC: trước đạt còn nghĩa vụ; sau học lại đạt chỉ 1 yêu cầu/3 TC. Học lại chờ chưa giải quyết nợ; cải thiện chờ không mất lần đạt. | Các bất biến này đạt ngay tại tầng API/CSDL; không phát hiện lỗi tính cần sửa trong ca này. | Hai đợt HK01/HK02: A false→true; dòng A duy nhất 3 TC; biến thể học lại chờ vẫn false; cải thiện chờ vẫn true. API `view=best` giữ lần đạt, `view=attempts` giữ 2 lượt; lọc HK01 của học lại vẫn không đạt. GPA nguồn 1,37 được giữ, dù điểm từng môn khác. | **BLOCKED: UI**. Chưa kiểm tra trực quan bảng điểm, tiến độ và phần nghĩa vụ trên màn hình. |
| **NV03** | Chuyển X→Y ở HK02; chỉ A có R hợp lệ theo mục tiêu Y và mốc quyết định; không công nhận B vì trùng tên; kết quả X trước đó không đổi. | Kiểm tra logic với hồ sơ tổng hợp đạt; chưa có phê duyệt trường về CTĐT/ánh xạ áp dụng. | Mapper thật lưu nguyên payload R; đánh giá Y ở HK01 chưa công nhận A, HK02 công nhận A; môn Y vẫn chưa hoàn thành. R1 của X giữ hash sau chuyển chương trình. Điểm X và payload chuyển/miễn vẫn tồn tại. | **BLOCKED: UI + xác nhận CTĐT/ánh xạ/phạm vi theo thời gian**. Không suy từ fixture thành quy định thật. |
| **NV11** | Kết quả đạt HK03 chỉ giải quyết nghĩa vụ từ mốc hè; không sửa kết luận HK02; không nhân đôi TC hoặc tự gộp GPA. | Các bất biến cutoff/lịch sử đạt ở API/CSDL. Quan hệ gộp nguồn hè–kỳ chính vẫn chưa được trường xác nhận từ phần 1. | HK02 A chưa đạt; HK03 A đạt; mở lại R1 hash không đổi; chạy lại xét HK02 sau khi đã nhập hè vẫn A false. API giữ lượt HK03 riêng và liên kết kỳ chính trước/sau. | **BLOCKED: UI + xác nhận phạm vi gộp hè**. Chỉ kết luận được cutoff và lịch sử tổng hợp đã thử, không PASS việc gộp kết quả nguồn thật. |
| **CN03** | 125 hồ sơ: tìm mã/tên có dấu, lọc giao nhau, 5 trang ×25 không trùng/mất; hồ sơ cuối mở được; quản lý và từ chối ghi đúng. | Tạo trùng MSSV trả 201 vì service chưa kiểm tra uniqueness và DB không có ràng buộc mã này. | Sau sửa: 5 trang/125 UUID riêng, tên có dấu và lọc đúng, mở L125=200; tạo/sửa/xóa mềm đúng; trùng=409; viewer ghi=403 không đổi dữ liệu. Hai tạo đồng thời cùng mã trả 201+409 và đúng 1 bản ghi; đổi sang mã đã có=409; ngày lịch không tồn tại=400 không ghi. | **BLOCKED: UI**. Chưa thao tác thực tế tìm/lọc/phân trang/form quản lý trên màn hình. |
| **CN04** | Giữ payload, chuỗi số/cờ/ngày theo hợp đồng; GPA do nguồn cung cấp; không lấp điểm trống. | `IsPass/IsGather='yes'` lưu false dù mapper nguồn và tài liệu cho phép yes. Hai lỗi chuẩn bị fixture riêng: dùng `BatBuoc=x`, thiếu YearStudy/TermID; endpoint đã từ chối 422 đúng hợp đồng, đã sửa fixture. | Sau sửa yes cùng x/1/true đều true; JSON mở rộng và trường gốc giữ trong offering/grade; pending giữ score null; GPA DB/API=1,37. Ngày dd/MM/yyyy hợp lệ được mapper đọc đúng; DOB profile và ngày cập nhật nguồn được giữ theo trường tương ứng. CTĐT import dùng chuỗi TC/giờ và phạm vi năm/kỳ rõ. | **BLOCKED: UI + đối chiếu nguồn thật**. Chưa đối chiếu toàn bộ hồ sơ/điểm/rèn luyện/quyết định/miễn giảm/CTĐT với dịch vụ nguồn hoặc kiểm thử transport lỗi. |
| **CN05** | Hai mã môn khác nhau không mất do StudyUnitID/ScheduleStudyUnitID đều trống; nhập lặp không tăng; xung đột phải rõ và không ghi đè. | Cùng batch đã trả 422 đúng; xung đột CTĐT với một lượt đã lưu bị wrapper `GradeRowImportError` che ApiError và trả 500. | Nhập cùng idempotency key và nhập lại không key vẫn 2 lượt A/B; payload khác dùng cùng key=409; cùng định danh khác payload trong batch=422; cùng lượt khác CTĐT sau sửa=422 `AMBIGUOUS_GRADE_ATTEMPT`, DB vẫn giữ program X/2 lượt. Nhật ký batch lỗi vẫn được ghi trước khi trả lỗi gốc. | **BLOCKED: UI**. Chưa kiểm tra trực quan lịch sử lượt học và thông báo lỗi/nhập trên giao diện. |
| **CN06** | Kế hoạch riêng X/Y đúng danh mục/TC; bản khóa không sửa ngầm; phiên bản mới rõ và kết quả cũ giữ nguyên. | Khóa kế hoạch thiếu môn bắt buộc trả 500 thay vì ApiError 422. Harness đầu có kỳ vọng khóa thành công sai với kế hoạch thiếu B; đã sửa theo oracle X=A+B, không làm yếu ràng buộc. | Bản locked sửa=422; tạo v2 rõ; bỏ B rồi khóa=422 `PLAN_INVALID`; bổ sung lại đủ A+B, đổi cờ mốc cuối và khóa/activate thành công. Y vẫn có 2 môn riêng; hash kết quả cũ giữ nguyên. | **BLOCKED: UI**. Chưa kiểm tra form chỉnh sửa, trạng thái khóa/phiên bản trên màn hình. |
| **CN07** | Mã độc lập dù cùng tên; chỉ công nhận/tương đương có căn cứ theo CTĐT và thời điểm. | A/B cùng tên đã được giữ riêng. Chưa có danh sách alias học thuật được đầu mối học vụ xác nhận để dùng làm oracle nghiệm thu. | A không đạt và B đạt vẫn là 2 kết quả; B không tự giải quyết A. Phép thử công nhận R của NV03 không làm đạt môn Y và không áp dụng sớm ở HK01. | **BLOCKED: UI + alias/ánh xạ đã phê duyệt**. Chưa kiểm chứng đủ biến thể alias, cùng tên khác TC và công nhận chéo phạm vi bằng căn cứ thật. |
| **CN11** | Tách điểm tự chấm/lớp/khoa/cuối; không lấy tự chấm làm cuối; đúng kỳ, đối tượng, quyết định và % miễn giảm. | Importer dùng `COALESCE(last_score, student_score)` làm tổng hợp=90 khi điểm cuối trống/pending. Import miễn giảm ghi FK kỳ hiện tại dù chuỗi đầu vào là HK02/2025–2026. | Sau sửa: self90/class80/department70/final trống → API recognized null, summary null; đã công nhận LastScore72 → recognized/summary72. Nếu summary nguồn đã là55, record rèn luyện pending không xóa/ghi đè55. Miễn giảm HK02 gắn đúng FK HK02, API trả50%; cùng quyết định ở HK01/HK02 là2 dòng, nhập lặp trong kỳ không tăng; kỳ không tồn tại không ghi; request nội bộ lưu payload. | **BLOCKED: UI + đầy đủ nguồn thật/đường nhập miễn giảm nguồn**. Không diễn giải % thành số tiền đã thanh toán; chưa quan sát nhãn/hiển thị thực tế. |

Bằng chứng chính: [before.json](evidence/part2/before.json), [after-final.json](evidence/part2/after-final.json) (còn lỗi wrapper khi mở rộng kiểm tra), [completed.json](evidence/part2/completed.json) (kết quả cuối, định danh hiện có). Tệp cuối có **89 bản request/response được ghi**, cộng 2 yêu cầu tạo đồng thời được ghi tổng hợp qua status và đếm DB; 17 phép kiểm tra đạt. Các tệp `after.json`, `after-expanded.json`, `final.json`, fixture nguồn và lỗi chuẩn bị cũng giữ lại; không xóa bằng chứng lỗi ban đầu. UUID của những vòng trước có thể không còn sau khi restore entry để chạy lại.

### 9.3. Lỗi, nguyên nhân và tệp sửa

| Mã lỗi | Nguyên nhân / sửa | Kiểm thử lại |
|---|---|---|
| P2-01 | `lib/services/students.ts`: thêm khóa giao dịch theo MSSV, kiểm tra trùng khi tạo/đổi mã; đường import dùng cùng khóa và phát hiện hồ sơ thay đổi giữa lúc đọc/ghi. Không thêm migration hoặc tự dọn dữ liệu có sẵn. | 409 tuần tự/đổi mã; 201+409 đồng thời, đếm đúng1; quyền viewer và CRUD không đổi. Thêm test unit tạo/đổi sang mã trùng không gọi ghi. |
| P2-02 | `lib/services/grades.ts`: nhận marker yes theo hợp đồng giống x/1/true. | Nhập 4 encoding qua API; IsPass/IsGather lưu đúng; payload vẫn giữ chuỗi gốc. |
| P2-03 | `app/api/v1/training-progress/plans/[id]/lock/route.ts`: chuyển lỗi kiểm định có mã qua `apiErrorResponse` thay 500 chung. | Khóa thiếu B=422 PLAN_INVALID; đủ danh mục mới lock/activate; kết quả trước đó giữ hash. |
| P2-04 | `lib/services/fee-policies.ts`: giải quyết năm/kỳ từng dòng thay dùng FK của kỳ hiện tại; dedup và khóa giao dịch tính cả kỳ; lưu request nội bộ vào sourcePayload; kỳ không xác định báo lỗi dòng, không ghi. | Đúng FK HK01/HK02, 50%, nhập lặp, cùng quyết định khác kỳ, kỳ sai không ghi. Không thay đổi quy ước coefficient của API nguồn chưa được kiểm chứng. |
| P2-05 | `scripts/import-apidog-data.cjs`: cả replace/supplement chỉ cập nhật tổng hợp từ last_score đã công nhận (`status_id=1`, last_score khác null). Không fallback sang tự chấm; pending không ghi đè tổng hợp nguồn đã có. Export hàm supplement để gọi mapper thật trên DB thử. | Pending/null, approved72, bảo toàn summary nguồn55, JSON nguồn và API chi tiết. Đường supplement được thực thi; đường replace có cùng sửa SQL nhưng chưa chạy toàn bộ quy trình replace/fetch nguồn thật. |
| P2-06 | `lib/services/grades.ts`: sau rollback/lưu lỗi batch, giữ ApiError gốc nếu bị bọc trong lỗi dòng. | Xung đột CTĐT của lượt đã tồn tại trả422, giữ dữ liệu X; cùng key khác payload409; xung đột trong batch422. |

Các test `system-integrity.test.ts`, `backend.test.ts`, `lazy-loading.test.ts`, `graduation-without-conduct.test.ts` được bổ sung/cập nhật mock để không còn phụ thuộc vào CSDL máy cho các record không thuộc fixture. **Giữ nguyên các assertion nghiệp vụ hiện có**, không giảm ngưỡng hoặc bỏ ca để đạt. `scripts/run-tests.cjs` buộc backend unit dùng địa chỉ DB không có server ở `127.0.0.1:1` và signing secret riêng: quên mock sẽ thất bại, không rơi vào DB vận hành. Integration harness có launcher riêng, chỉ nhận cụm 55432 đã kiểm tra vật lý.

### 9.4. Kết quả kiểm chứng cuối và trạng thái chung

| Tầng | Kết quả | Giới hạn |
|---|---|---|
| API/CSDL thật, fixture tổng hợp | 17/17 phép đạt; chạy qua backend thật, có kiểm tra số dòng, payload, lỗi và hash lịch sử | Không phải dữ liệu/ủy quyền/quy định đã được trường nghiệm thu |
| Bộ test tự động | Backend417:416 đạt,1 skip; frontend58/58. Tổng475:474 đạt,1 skip,0 fail | Skip do thiếu đặc tả SWE bên ngoài. Các test còn dùng mock logic theo fixture; không thay UI/API thật bằng kết quả unit |
| Postman | Request trang5 danh sách TEST-P2-L: 3 assertion đạt (200,total125,25 dòng), exit0; [postman.json](evidence/part2/postman.json) | Cookie/env/response đầy đủ chỉ ở thư mục riêng bị ignore; không publish workspace. `postman status` vẫn không được CLI1.75 hỗ trợ, exit1 |
| Typecheck | Hai workspace đạt sau sửa lỗi nullable trong script kiểm thử | Không phải chứng nhận nghiệp vụ |
| Lint | Exit0, không lỗi;2 cảnh báo backend,14 frontend có sẵn | Không sửa ngoài phạm vi chỉ để xóa warning |
| Build | Backend/frontend Webpack đạt trong build-runtime riêng | Không xác nhận build mặc định Turbopack hoặc triển khai production |
| Smoke sau build | Có xác thực: health/BFF/dashboard/guard/cookie/origin/danh sách/rèn luyện/completion endpoint đạt; export SKIP | Không phải quan sát giao diện thực tế |
| Khôi phục | Chụp completed.dump; thêm TEST-P2-RESTORE-PROBE rồi restore; số dòng/hash **56 bảng khớp**, probe=0 | Chỉ CSDL thử |
| Bảo toàn phần1 | 9 tệp bằng chứng không đổi; snapshot R1 phần1 giữ nguyên hash | Xem [environment.json](evidence/part2/environment.json) |

Trạng thái ca đến hết phần2: **0 PASS toàn ca, 0 FAIL hành vi còn mở đã tái hiện trong phạm vi thực thi, 11 BLOCKED, 30 Chưa chạy**. Gồm AT01/QT01 giữ BLOCKED từ phần1 và 9 ca phần2 BLOCKED như bảng trên. Điều này không khẳng định phần chưa thực thi không có lỗi. Chưa chạy các ca ở phần khác.

### 9.5. Sự cố an toàn kiểm thử và hoàn tác

Trong vòng unit đầu sau khi thêm transaction chống trùng, test cũ mock `prisma.student.create` nhưng không mock delegate bên trong transaction. Tiến trình kế thừa DATABASE_URL của máy trỏ `127.0.0.1:5432/cntt-portal`, nên test đã tạo nhầm **một hồ sơ giả SV**, UUID `1800533f-3332-4306-912f-8cf21dc2e4e5`, lúc `2026-11-02T17:29:01.123Z` (=00:29:01.123 ngày03/11 +07). Đây là **sai sót thực thi**, không được mô tả là “chưa từng ghi vào CSDL vận hành”.

Đã dừng luồng test đó, xác minh chính xác UUID/mã/tên/ngày sinh/thời điểm tạo và không có sửa tiếp; kiểm tra **15 bảng có cột student_id** thấy0 bản ghi tham chiếu. Trong transaction có điều kiện đối chiếu chính xác, chỉ xóa **bản ghi giả do test vừa tạo**, không xóa hồ sơ nghiệp vụ có sẵn. Sau hoàn tác UUID còn0 bản ghi. Giữ [bằng chứng đọc xác minh](evidence/part2/safety-incident-readonly.json) và [bằng chứng hoàn tác](evidence/part2/safety-incident-undo.json). Không có bản chụp toàn bộ CSDL vận hành trước lượt unit, nên không suy phép kiểm tra hẹp này thành chứng minh toàn bộ CSDL không đổi.

Đã sửa mock transaction, bổ sung kiểm tra không ghi khi trùng, buộc unit runner không dùng DB/signing secret kế thừa. Chốt này còn phát hiện các phép đọc DB chưa mock ở6 test cũ; đã khai báo rõ dữ liệu fixture của chúng, giữ các assertion và chạy lại toàn bộ đạt. Các harness nhập/chạy đánh giá/khôi phục phần2 dùng CSDL55432 đã guard; không chạy import/migration/sửa nghiệp vụ hay thu hồi khóa dịch vụ trên CSDL vận hành.

### 9.6. Dùng lại môi trường và việc còn lại

Môi trường cuối đang có dữ liệu phần1+phần2 tại 3100/3101/55432. Mật khẩu vẫn ở `.codex-qa/system-test/private.json`; không có bí mật trong báo cáo. Snapshot phần1 `baseline.dump` được giữ riêng; `part2/entry.dump` là trước phần2; `part2/completed.dump` là sau các phép thử cuối đã kiểm chứng khôi phục.

```powershell
# Kiểm tra hiện trạng và smoke; không khởi chạy trùng cổng đang hoạt động.
node scripts/system-test-env.cjs check
node scripts/system-test-env.cjs smoke

# Bộ unit, được cô lập khỏi DATABASE_URL kế thừa.
node scripts/system-test-part2.cjs unit

# Chạy lại phần2 từ entry: xóa thay đổi sau entry CHỈ trong DB thử.
# Dùng nhãn mới để không ghi đè bằng chứng cũ.
node scripts/system-test-part2.cjs restore
node scripts/system-test-env.cjs sync
node scripts/system-test-part2.cjs run rerun-20261103-01

# Quay lại bộ dữ liệu cuối đã được lưu để tiếp tục.
node scripts/system-test-part2.cjs restore-final
```

Không dùng `verify`/`snapshot` của launcher phần1 để ghi đè baseline sau khi đã có dữ liệu phần2. Harness từ chối chạy nếu dataset TEST-P2 còn tồn tại hoặc nhãn bằng chứng đã có. `restore`/`restore-final` không đổi tệp báo cáo hay ID trong bằng chứng cũ; UUID mới của lần chạy mới nằm trong JSON mang nhãn tương ứng. Các dump, môi trường Postman có cookie và log chi tiết nằm trong thư mục bị Git ignore, không chia sẻ như báo cáo.

Việc còn lại trong **phần2**: khôi phục khả năng truy cập trình duyệt/Computer Use để thực hiện quan sát và thao tác UI cho9 ca; đầu mối học vụ xác nhận CTĐT/alias/công nhận và phạm vi hè; chủ nguồn giải quyết AT01 và cung cấp quyền đọc/phạm vi dữ liệu phù hợp để đối chiếu nguồn thật, bao gồm đường lấy/nhập miễn giảm. Chưa PASS nghiệp vụ cho những phần chờ này; không tự chuyển sang phần khác.


## 10. PHẦN 3 — trạng thái tạm dừng ngày 03/11/2026

**Chưa hoàn tất phần 3.** Người dùng dừng Computer Use bằng phím Escape trước khi kiểm tra giao diện mục tiêu. Dừng công việc tại đây; chưa chuyển sang phần khác. Không suy diễn kết quả API thành PASS toàn ca.

### 10.1 Môi trường và bảo toàn

- HEAD: b62d37ce61f886f6dd846087669b8ad0df5fdc7c + thay đổi chưa commit của các phần trước và phần 3. Không reset/clean Git.
- Chỉ ghi vào PostgreSQL 18.3, 127.0.0.1:55432/sews_system_test; xác minh cả data_directory .codex-qa/system-test/pgdata trước mọi lệnh runner. TZ ứng dụng Asia/Bangkok; mốc thời gian bằng chứng JSON dùng UTC. Backend/frontend thử ở 3101/3100; source chạy từ bản staging riêng.
- Đã lưu entry.dump riêng ở .codex-qa/system-test/part3 trước thao tác ghi. Không thay baseline.dump phần 1 hoặc completed.dump phần 2.
- Giữ nguyên 37 tệp bằng chứng phần 1–2; toàn bộ báo cáo trước phần này giữ nguyên byte. Kiểm chứng trong evidence/part3/interrupted.json và entry-preservation.json.
- Chuẩn bị 52 hồ sơ TEST-P3, lớp TEST-P3-A, CTĐT TEST-P3-X với 25 môn bắt buộc 1 TC và kế hoạch khóa/kích hoạt, chính sách draft TEST-P3-QD600-v1/v2, quyết định thử theo loại. Tiếp tục dùng TEST-admin của môi trường thử; thông tin đăng nhập chỉ ở tệp private đã Gitignore. Không gọi API nguồn thật.

### 10.2 Kết quả hiện có theo mã ca

Trạng thái toàn ca hiện tại: **0 PASS, 1 FAIL, 13 BLOCKED**. Các số đạt dưới đây chỉ là kiểm tra con kỹ thuật. 162 request của lượt after-fix-1; 18 kiểm tra con đạt, 1 lỗi, 1 bị chặn. Hai lượt thiết lập ban đầu và trước/sau sửa được lưu riêng, không ghi đè.

| Mã | Trước sửa / phát hiện | Sau sửa / kết quả hiện tại | Trạng thái toàn ca và việc còn lại |
|---|---|---|---|
| NV01 | GPA kỳ null giữ null; tiêu chí tỷ lệ vẫn xét độc lập | GPA NOT_EVALUATED, tỷ lệ 3/3 vi phạm; đã lưu trace theo run | BLOCKED — chưa UI/xuất chi tiết và xác nhận áp dụng chính sách |
| NV04 | Bảo lưu và trở lại qua API phù hợp; kiểm tra tiến độ ban đầu dùng sai kỳ vọng với hồ sơ bị loại | Trước nghỉ được xét; nghỉ qua hạn dự kiến vẫn loại; trở lại không xóa kỳ nghỉ cũ. Cùng HKII, cả warning/completion không tạo kết quả cho người nghỉ (404) | BLOCKED — chưa quan sát UI, chưa đối chiếu đủ chi tiết tiến độ của hồ sơ đang học |
| NV05 | Tiếp nhận bị dời sang kỳ hiện tại do FK ghi nhận và parser không đọc kỳ riêng của tiếp nhận | Trước tiếp nhận loại, kỳ tiếp nhận có đăng ký được xét, không thành chuyển đi | BLOCKED — thiếu UI và xác nhận công nhận/nghĩa vụ thực tế |
| NV06 | Assertion harness đầu tiên tìm sai cột ký hiệu (VT được lưu specialCode, không phải letterCode) | Ba biến thể VT giữ ký hiệu; thiếu IsPass không lấy false DB làm nguồn, tỷ lệ chưa xét; pass/fail nguồn cho 0/1; GPA1.37 giữ nguyên | BLOCKED — chưa UI và truy vết toàn bộ số liệu nợ từng biến thể |
| NV07 | 60 TC theo nhãn khóa cũ chọn ngưỡng năm2 | Đổi nhãn khóa vẫn 1.4, GPA2.5 không vi phạm | BLOCKED — phạm vi QĐ600 thật của K44 chưa được xác nhận; chưa UI |
| NV08 | Cứu xét có kỳ trong nội dung vẫn dùng kỳ ghi nhận; quan hệ kỳ ghi nhận lỗi do create | Hai kỳ chính đếm2; trùng kỳ không cộng; hè không tính; thêm kỳ chính tiếp theo đếm3 và có followup cứu xét; chính sách mới không sửa snapshot/result cũ, không tự sinh thôi học | BLOCKED — chưa xác nhận ma trận chuỗi/cứu xét theo đợt, chưa UI |
| NV10 | Marker thu hồi cùng bản ghi phục hồi hiện tại; văn bản thu hồi riêng chưa có liên kết hiệu lực được xác minh | Thử xác minh văn bản thu hồi riêng bằng quy trình hiện có bị REVOKED_DECISION/422 do parser coi chính văn bản thu hồi là quyết định đã bị hủy. Chưa sửa lỗi này. Marker đơn không chứa ngày thu hồi nên không chứng minh được trạng thái lịch sử trước thu hồi | **FAIL** — cần sửa phân biệt văn bản thu hồi với marker của quyết định bị hủy; xác nhận liên kết và mốc hiệu lực; bổ sung hồi quy và UI |
| BI01 | Ranh giới 34/35/36,69/70/71,104/105/106 và 34.5/69.5/104.5 | 12 giá trị cho ngưỡng tương ứng năm1/2/3/4 đúng oracle | BLOCKED — chưa xác nhận nghiệp vụ phạm vi; chưa UI |
| BI02 | 12 giá trị GPA quanh 1.2/1.4/1.6/1.8 | Chỉ dưới ngưỡng vi phạm; bằng/trên không vi phạm | BLOCKED — chưa xác nhận nghiệp vụ phạm vi; chưa UI |
| BI03 | Kỳ đầu cá nhân chuyển đến không được nhận diện theo quyết định tiếp nhận; hồ sơ còn bị loại nhầm do kỳ ghi nhận | Thêm căn cứ cá nhân đã ký: .79/.80/.81 ở kỳ đầu, .99/1/1.01 ở kỳ sau và chuyển đến .9 dùng .8 đều đúng | BLOCKED — mới API; test hồi quy bổ sung chưa chạy toàn bộ |
| BI04 | Nợ23/24/25 từ 25 môn 1TC, nghĩa vụ được giải quyết theo môn | 23/24 không vượt,25 vượt; API đánh giá COMPLETE | BLOCKED — chưa UI và phê duyệt phạm vi chính sách |
| BI05 | 9/20,10/20,11/20 và summary đăng ký0 được cung cấp rõ | .45/.5 không vượt,.55 vượt;0 đăng ký NOT_EVALUATED/null, không Infinity | BLOCKED — chưa UI và phê duyệt phạm vi chính sách |
| BI07 | Hàm thuần trước/tại/sau hiệu lực và ký muộn | Tại max(ngày ký, đầu kỳ) chuyển true→false; ký tương lai không áp dụng hiện tại; nội dung kỳ khác ghi nhận được thử | BLOCKED — mới tầng hàm/API một phần; chưa đủ UI và lịch sử theo thời điểm toàn luồng |
| CN10 | Tạo quyết định lưu FK kỳ hiện tại dù khai báo kỳ cũ; tiếp nhận và cứu xét có kỳ riêng không được parser dùng | Sửa create/update kỳ ghi nhận và parser; thôi học/buộc thôi học/chuyển đi loại đúng, tiếp nhận/chưa ký không loại | BLOCKED — kiểm chứng toàn bộ sau sửa chưa hoàn tất; chưa UI |

### 10.3 Thay đổi và giới hạn kiểm chứng

Đã đọc AGENTS.md áp dụng và hướng dẫn Route Handlers của Next.js cài trong node_modules trước sửa mã. Sử dụng skill Postman api-engineer/api-testing để tổ chức assertion theo hành vi; bằng chứng lượt này từ harness HTTP trực tiếp vào API thật của môi trường thử, không phải kết quả Postman collection hoặc mock, chưa xác nhận contract traffic của trình duyệt.

Tệp sửa phần 3:

- apps/backend/lib/services/decisions.ts: giải quyết năm/kỳ khai báo thành FK, cập nhật đồng bộ FK/chữ và giữ payload create; từ chối kỳ thiếu/không hợp lệ.
- apps/backend/app/api/v1/students/[id]/decisions/route.ts: trả lỗi nghiệp vụ có mã thay vì luôn500 khi create thất bại.
- apps/backend/lib/services/academic-standing-rules.ts: đọc kỳ trong nội dung tiếp nhận/cứu xét; nhận diện kỳ đầu từ quyết định tiếp nhận cá nhân đã ký, không tự coi thiếu kỳ trước là bằng chứng kỳ đầu.
- apps/backend/lib/services/academic-warnings.ts: dùng căn cứ kỳ đầu cá nhân.
- apps/backend/lib/services/academic-warning-qd600-rules.ts: tăng runtime engine v24→v25 để phân biệt kết quả sau thay đổi, giữ phiên bản policy/snapshot cũ.
- apps/backend/tests/academic-standing.test.ts và decision-recording-period.test.ts: bổ sung hồi quy, **chưa chạy** sau sửa vì phiên dừng.
- scripts/system-test-part3.cjs và apps/backend/scripts/verify-system-test-part3.ts: runner có chặn đích, dữ liệu/oracle và evidence từng lượt.

Chưa chạy unit suite/typecheck/lint/build sau thay đổi phần 3. Không dùng kết quả kiểm tra của phần 2 để tuyên bố mã mới đạt. Giao diện phần 3 chưa quan sát: đã đăng nhập dashboard thử trước đó, nhưng lúc điều hướng trang cảnh báo Computer Use bị người dùng dừng. Không có screenshot mục tiêu để xác nhận hiển thị. Lượt API after-fix-1 đã kết thúc, không còn harness đang ghi dữ liệu.

Bằng chứng: evidence/part3/before-fix.json (11 kiểm tra con đạt/8 thất bại, gồm lỗi harness đã phân loại), after-fix-1.json (18 đạt/1 lỗi/1 chặn), mỗi lượt có *-expected.json được ghi trước khi tạo dữ liệu và *-source-grades.json. *-trace.json chứa sourceSnapshot, kết quả, kỳ, policy ID/version/hash, engine và toán tử theo oracle; chưa thẩm định đủ từng trường của mọi kết luận trên UI. baseline-1.json còn lưu guard GRADES_NOT_FINALIZED/422; không tự chốt điểm kỳ hiện tại để vượt guard.

### 10.4 Tiếp tục đúng môi trường

1. node scripts/system-test-env.cjs check; chỉ dùng runner đã chặn DATABASE_URL. Biến DATABASE_URL kế thừa trong shell có thể trỏ CSDL vận hành; tuyệt đối không chạy script DB trực tiếp bằng biến đó.
2. Trạng thái hiện tại giữ bộ TEST-P3 và IDs trong after-fix-1.json. Chưa có completed.dump phần 3. Có thể kiểm tra read-only hiện trạng trước khi quyết định chạy lại.
3. Khi chạy lại từ đầu: node scripts/system-test-part3.cjs restore khôi phục entry.dump riêng phần 3; sau sửa mã dùng node scripts/system-test-env.cjs sync, rồi node scripts/system-test-part3.cjs run <nhãn-mới>. Lệnh restore chỉ nhắm cụm thử đã xác minh; giữ mọi evidence cũ. Không chạy seed/reset/snapshot của phần1 để thay bằng chứng cũ.
4. Sửa/xác minh lỗi NV10 trước; chạy các test hồi quy mới và full suite qua runner unit, typecheck/lint/build thích hợp. Quan sát UI thực tế khi người dùng cho tiếp tục Computer Use; bổ sung kỳ hiệu lực, quyết định ký muộn và việc giữ lịch sử.
5. QT01 chưa có phê duyệt ma trận phạm vi/đợt; quy tắc hè và khóa cũ còn chặn nghiệm thu. Không lấy mã nguồn hoặc chính sách draft TEST làm xác nhận quy định. Không chuyển phần4 cho đến khi người dùng yêu cầu.


## 11. PHẦN 4 — Dự kiến tốt nghiệp (03/11/2026)

**Đã thực hiện phạm vi có thể kiểm chứng của NV09, BI06, CN08, CN09 và hồi quy liên quan. Chưa nghiệm thu đầy đủ: 0 PASS, 0 FAIL còn tái hiện trong bộ kỹ thuật phần 4, 4 BLOCKED toàn ca.** Lượt cuối `release`: **19/19 kiểm tra con đạt, 112 request, 30 hồ sơ TEST-P4**. Không quy các kiểm tra con thành PASS toàn ca: chưa quan sát được UI thực tế và chưa có phê duyệt quy tắc/CTĐT áp dụng của Trường. Chưa thực hiện phần 5 hoặc 6 theo yêu cầu mới nhất. Trạng thái NV10 còn mở ở phần 3 được giữ nguyên, không tuyên bố đã sửa trong phần 4.

### 11.1 Môi trường, phiên bản và bảo toàn

- HEAD vẫn `b62d37ce61f886f6dd846087669b8ad0df5fdc7c`, cộng thay đổi chưa commit trước đó và phần 4. Đã đọc AGENTS.md gốc/backend/frontend, hai tài liệu kiểm thử và báo cáo; đọc hướng dẫn Next.js cài đặt về Route Handlers và Layouts/Pages trước sửa mã. Áp dụng skill Postman api-engineer/api-testing và computer-use.
- Windows, Node22.18.0, Next16.3.4; PostgreSQL18.3 với22 migration. Frontend/backend thử ở `127.0.0.1:3100/3101`, bản staging riêng, Webpack. TZ ứng dụng/CSDL `Asia/Bangkok`; ISO trong JSON dùng UTC. Bộ tính tốt nghiệp mới: **curriculum-gap-v8**; chính sách fixture `TEST-P4-v1`. Snapshot lưu cutoff, cấu trúc CTĐT, nhóm, quy tắc, nguồn văn bản và phiên bản; chi tiết đầu ra có mã nguồn bằng chứng và thời điểm xác minh.
- Ban đầu dùng cụm thử55432. Sau gián đoạn môi trường, Windows dành riêng TCP55365–55464; log PostgreSQL ghi `Permission denied` khi bind55432. Đã chuyển **chính cụm thử**, cùng `.codex-qa/system-test/pgdata`, sang **127.0.0.1:54832/sews_system_test**; không đổi dải cổng hoặc bảo mật Windows. `port-change.json` ghi nguyên nhân. Launcher/runner mới chỉ chấp nhận hai cổng thử55432/54832, đúng tên DB, marker và đường dẫn vật lý; từ chối đích khác trước ghi.
- Không dùng DATABASE_URL kế thừa hoặc CSDL vận hành5432/cntt-portal. Unit runner vẫn buộc DB về cổng1 để thiếu mock thất bại an toàn. Không sửa `.env` vận hành, schema hoặc dependency. Không commit, push, triển khai.
- `entry.dump` phần4 lưu trước ghi dữ liệu; `release.dump` là trạng thái cuối. Đã thử khôi phục release.dump: **56 bảng, số dòng và hash nội dung khớp hoàn toàn**. Hiện có242 sinh viên, gồm30 TEST-P4. **57 tệp bằng chứng phần1–3 không thay đổi**; báo cáo cũ được giữ nguyên toàn bộ byte làm tiền tố. Bằng chứng: `release-before-restore-environment.json`, `release-after-restore-environment.json`, `entry-preservation.json`. Giữ riêng snapshot/evidence các lượt trước, không ghi đè.

### 11.2 Dữ liệu và oracle độc lập

CTĐT/lớp/khóa thử: `TEST-P4-X`, `TEST-P4-A`, `TEST-P4`. CTĐT giả lập146TC bắt buộc (48 môn3TC và M49=2TC), tối thiểu4TC tự chọn, gồm nhóm A2TC và B2TC; tổng150TC, GPA>=2.0. Đây là hợp đồng fixture để thử thuật toán, **không phải xác nhận quy định của Trường**. Oracle ghi trong `release-expected.json` trước tạo dữ liệu; payload nguồn tổng hợp trong `release-source-grades.json` và `release-source-recognition.json`.

- C149/C150/C151 có tổng học thuật149/150/151; lượt release cũng cung cấp tổng nguồn tương ứng149/150/151. Tín chỉ được phân bổ vào yêu cầu CTĐT bị chặn ở hạn mức150, nên151TC đã đạt có thể hiển thị150TC đáp ứng chương trình; không gọi hai chỉ số khác nghĩa là bằng nhau. Các lượt trước release dùng chỉ số tổng nguồn chung150; giữ bằng chứng cũ và phân biệt với oracle được làm rõ ở release.
- MANDATORY có tổng môn đạt150 nhưng thiếu M49; GROUP có150TC đạt nhưng thiếu toàn bộ nhóm B. Tự chọn dư nhóm A không bù sang B hoặc môn bắt buộc. PENDING và GROUP-PENDING đang chờ2TC bắt buộc/nhóm B.
- LANG-U/P/F/W đều đủ150TC, đủ GDTC/GDQP và các đầu ra khác; ngoại ngữ lần lượt chưa có căn cứ/đạt/không đạt/đang chờ. Dùng trường trạng thái cùng bằng chứng fixture đã xác minh ngày01/10/2025, không tự suy từ điểm hoặc tổng TC.
- GDTC đủ3 phần `TC1001/TC1002/TC2003`; GDQP đủ4 phần `QP2101–QP2104`. Có biến thể thiếu phần, không đạt rõ, chờ kết quả, VT chưa có IsPass, chuyển R, miễn M và kết quả hè về sau. SHCD có8TC giả lập để phát hiện cộng nhầm; mọi tín chỉ môn điều kiện/SHCD không tăng150TC học thuật.
- Học lại, cải thiện đang chờ và R trùng kết quả thông thường của M01 chỉ ghi nhận3TC một lần. GPA nguồn2.7 được giữ nguyên dù điểm từng môn3.0. Bảo lưu/rời học sau mốc không xóa đối tượng của đợt xét trước mốc.
- Dùng TEST-admin sẵn có. Thông tin đăng nhập chỉ ở private.json bị Gitignore; báo cáo/evidence không ghi mật khẩu, token hoặc khóa nguồn.

### 11.3 Kết quả theo mã ca

| Mã | Trước sửa | Sau sửa và bằng chứng kỹ thuật | Trạng thái toàn ca / giới hạn |
|---|---|---|---|
| NV09 | Rule ngoại ngữ active nhưng không có chi tiết đánh giá; có thể kết luận dự kiến đủ điều kiện khi ngoại ngữ chưa xác minh. UI code cũng lọc bỏ nhóm điều kiện này. | LANG-U → NOT_AVAILABLE/MANUAL_REVIEW; LANG-P → PASS/EXPECTED_ELIGIBLE; LANG-F → FAIL/NOT_ELIGIBLE; LANG-W → PENDING/PENDING_REQUIREMENT. Đủ150TC không bỏ qua ngoại ngữ. API backend và frontend BFF trả cùng chi tiết. Snapshot cũ không đổi khi chạy đợt mới. | **BLOCKED**: chưa UI thực tế; chưa xác nhận chuẩn/chứng cứ/hiệu lực ngoại ngữ áp dụng cho từng CTĐT. |
| BI06 | Ranh giới TC, môn bắt buộc và nhóm đã đạt ở lượt đầu. Kiểm tra mở rộng phát hiện hồ sơ năm cuối đang chờ vẫn sinh lý do FAIL. | 149 không đủ;150 đủ tiêu chí TC;151 không cộng vượt hạn mức yêu cầu. Tổng150 vẫn không hoàn thành khi thiếu M49 hoặc nhóm B. Pending bắt buộc/nhóm cho PENDING_GRADE, lý do PENDING thay vì FAIL. Học lại/cải thiện/R không cộng lặp; cutoff cũ giữ kết quả chưa đạt. | **BLOCKED**: chưa UI; hợp đồng150/146/4 và nhóm là fixture, chưa phê duyệt CTĐT thật. |
| CN08 | VT chưa có kết quả bị đánh FAIL; hoàn toàn chưa có bằng chứng bị đổi thành PENDING_CONFIRMATION. | Từng phần đủ/không đủ/chờ/chưa xác định được phân biệt ở cả GDTC và GDQP. R đúng mốc được công nhận; M không có kỳ chỉ dùng ở kỳ hiện tại theo quy tắc đang có, không chèn vào đợt lịch sử. Kết quả hè sửa đợt sau, không sửa snapshot hoặc lần chạy lại cutoff trước. GDTC/GDQP/SHCD không cộng TC học thuật. | **BLOCKED**: chưa UI, còn chờ xác nhận mã tương đương, phạm vi R/M và điều kiện thực tế của Trường. Không tự gọi dữ liệu chưa xác định là thiếu nguồn. |
| CN09 | Điều kiện active ngoại ngữ/kỷ luật/pháp lý hoặc rule chưa triển khai có thể bị bỏ qua; tình trạng hiện tại làm mất hồ sơ trong đợt lịch sử. Bằng chứng đầu ra hiện tại chưa được chặn theo cutoff. | Mọi điều kiện đang bật có detail; rule chưa hỗ trợ → NOT_AVAILABLE. Tắt ngoại ngữ không tự thêm lại. Kỷ luật không đạt chặn, pháp lý chưa xác minh cần rà soát. Rèn luyện toàn khóa và score0 không xuất hiện như điều kiện chặn. Xác minh sau cutoff không áp dụng vào lần chạy lại đợt trước; dữ liệu đã ghi trong đợt cũ không bị sửa. Phạm vi lớp vẫn được giữ khi đọc lịch sử. Không tạo quyết định tốt nghiệp/thôi học chính thức. | **BLOCKED**: chưa UI; chưa có ma trận điều kiện, toán tử, phạm vi và mốc hiệu lực đã được đơn vị học vụ xác nhận. NV10 về thu hồi quyết định riêng vẫn còn mở ở phần3. |

Lượt `before`:9 kiểm tra con đạt/7 thất bại. `after-fix-1` và `completed`:16/16 đạt. Lượt mở rộng `expanded-before-reasons`:18 đạt/1 lỗi về lý do pending năm cuối. Sau sửa, `final` và **`release`:19/19 đạt**. Các tệp JSON giữ request/response, assertion trước/sau và chỉ số request thất bại; không ghi đè khi chạy lại.

### 11.4 Lỗi, nguyên nhân và tệp thay đổi

| Vấn đề | Nguyên nhân / cách sửa | Kiểm chứng sau sửa |
|---|---|---|
| P4-01 — Bỏ qua đầu ra active | graduation-evaluations.ts chỉ tạo detail cho một tập cố định. Bổ sung đánh giá ngoại ngữ/kỷ luật/pháp lý theo rule bật; trạng thái/kiểu so sánh không được hỗ trợ giữ NOT_AVAILABLE; rule mới chưa triển khai không tự PASS. | 4 biến thể ngoại ngữ, kỷ luật/pháp lý, rule chưa hỗ trợ và tắt/bật rule qua API. |
| P4-02 — UI lọc bỏ đầu ra | ForecastDetail.tsx loại ngoại ngữ/kỷ luật/pháp lý khỏi danh sách hiển thị. Chỉ giữ rèn luyện toàn khóa trong tập loại trừ. | Typecheck/build đạt; BFF nhận đủ condition. **Chưa xác nhận hiển thị thực tế**, không tính đọc mã là UI PASS. |
| P4-03 — VT điều kiện bị coi không đạt | assessCertificateRequirements không tách phần còn chưa xác định với phần đã có kết quả không đạt. | Unit và API cho VT nguồn chưa xác định / false / true và pending; không gán điểm. |
| P4-04 — Chưa xác minh bị đổi thành pending | fetchDerivedRequirements đổi NOT_AVAILABLE thành PENDING_CONFIRMATION ngay cả khi không có bằng chứng chờ kết quả. | Giữ NOT_AVAILABLE riêng; pending chỉ khi có trạng thái/căn cứ phù hợp. Cập nhật assertion test cũ theo yêu cầu phân biệt này, không loại bỏ kiểm tra. |
| P4-05 — Bằng chứng đầu ra vượt cutoff | Bản xác minh hiện tại không được đối chiếu thời điểm với kỳ xét. Chỉ nhận khi có verifiedAt hợp lệ trong cutoff; nếu có effectiveAt thì cũng phải hợp lệ và không ở tương lai của mốc xét. | Unit trước/tại/sau mốc; API cập nhật bằng chứng20/06/2026 rồi xét lại HKII kết thúc15/06 và kỳ hè. Bản ghi đơn hiện tại không tái tạo được giá trị cũ thì để chưa xác minh, không bịa lịch sử. |
| P4-06 — Trạng thái hiện tại lọc mất lịch sử | createEvaluation lọc thêm theo hiện tại dù completion đã theo kỳ; danh sách/thống kê lịch sử lại áp trạng thái hiện tại. Tạo theo kỳ xét, giữ tập đối tượng đã lưu khi đọc; tiếp tục áp quyền/phạm vi lớp. | API trước/sau thôi học/bảo lưu; unit xác nhận giữ candidate đã lưu và không mở rộng quyền lớp. Test cũ giả định lọc hiện tại được tách rõ nghiệp vụ vận hành với tốt nghiệp lịch sử, bổ sung assertion đối tượng và tổng lịch sử. |
| P4-07 — Lý do FAIL dù đang chờ | Bộ dựng reasons coi phần còn thiếu ở năm cuối/nhóm tự chọn đều là FAIL, dù criterion là PENDING. | Mã PENDING_REQUIRED_COURSE/PENDING_ELECTIVE_CREDITS, result PENDING và không tính thành backlog đã xác nhận. Ca mở rộng giữ nguyên assertion, sau sửa đạt. |

Tệp nghiệp vụ sửa: `apps/backend/lib/academic-course-rules.ts`, `apps/backend/lib/services/graduation-evaluations.ts`, `apps/frontend/components/graduation/ForecastDetail.tsx`. Tăng calculationVersion lênv8, giữ đọc snapshotv2–v7. Không nâng rule TEST thành chính sách được duyệt.

Test/harness: thêm `apps/backend/tests/graduation-output-evidence.test.ts`, cập nhật `student-display-integrity.test.ts`, `student-monitoring-scope.test.ts`; thêm `apps/backend/scripts/verify-system-test-part4.ts`, `verify-system-test-part4-state.ts`, `scripts/system-test-part4.cjs`. Điều chỉnh `scripts/system-test-env.cjs` để dùng cổng thử được guard sau sự cố Windows. next-env.d.ts sinh tự động được trả về nội dung ban đầu sau typegen; giữ nguyên thay đổi của người dùng và các phần trước.

### 11.5 Các tầng kiểm chứng và chặn còn lại

- **Tự động:** backend420 test:419 đạt,1 skip; frontend58/58 đạt. Tổng478 test: **477 đạt,1 skip,0 fail**. Skip là kiểm tra phụ thuộc tài liệu SWE ngoài checkout, không thay kiểm chứng ca nghiệm thu. Các test hồi quy phần3 mới bổ sung trước đó cũng đã chạy trong suite này; không đồng nghĩa hoàn tất phần3.
- **Chất lượng bản mã cuối:** typecheck0, lint0 (2 cảnh báo backend/14 frontend sẵn có), build backend/frontend Webpack0 trên build-runtime riêng. Smoke đạt xác thực, dashboard, phân trang/proxy, hồ sơ rèn luyện, endpoint completion tốt nghiệp, origin/cookie forwarding; export smoke skip vì ngoài phạm vi phần4. Chưa xác nhận bundler Turbopack mặc định. Chi tiết/hash log trong `checks.json`; log đầy đủ ở thư mục private phần4.
- **API tích hợp:** release112 request, gồm107 tới backend3101 và5 tới BFF3100;19 kiểm tra con đều đạt trên54832. Hồi quy học lại/cải thiện/R, nợ chương trình và kết quả tốt nghiệp tại cùng cutoff; so tiến độ với tín hiệu cảnh báo cho hồ sơ hoàn thành150TC: earned150, thiếu0. Không gọi API Trường thật; nguồn tổng hợp không chứng minh tương đương dữ liệu vận hành.
- **UI thực tế: BLOCKED.** Native Computer Use bị chặn vì không xác định được URL Chrome đủ chắc để áp chính sách; thử mở trực tiếp trang dự kiến tốt nghiệp cũng trả `The browser access host is unavailable`. Không bỏ qua chốt này hoặc dùng công nghệ UI thay thế. Không có screenshot mục tiêu phần4. HTTP BFF, typecheck/build và đọc mã không chứng minh bố cục, nhãn, tương tác hoặc hiển thị đủ bốn trạng thái trên trình duyệt.
- **Nghiệp vụ còn chặn:** cần đầu mối xác nhận CTĐT/ngưỡng150 và nhóm, chuẩn ngoại ngữ/các đầu ra bật, bằng chứng/xác minh có hiệu lực theo kỳ, mã phần GDTC/GDQP/alias và cách dùng R/M. Trường GraduationRule hiện không có khoảng hiệu lực theo kỳ; đã giữ snapshot cũ nhưng chưa chứng minh khả năng tự chọn mọi phiên bản chính sách lịch sử khi cấu hình active thay đổi. Bản xác minh đầu ra hiện là một dòng mỗi sinh viên, không có lịch sử đầy đủ từng trường. Các hạn chế này không được giải quyết bằng suy đoán để PASS.
- AT01/QT01 và lỗi NV10 thu hồi quyết định riêng từ các phần trước chưa được giải quyết tại đây. Không dùng kết quả dự kiến làm quyết định tốt nghiệp chính thức hoặc kết luận đạt toàn bộ hệ thống.

### 11.6 Tiếp tục và chạy lại

Hiện trạng cuối ở cổngDB54832; ứng dụng3100/3101 đang dùng cụm thử này. UUID đợt/hồ sơ mới nhất nằm trong **`evidence/part4/release.json`**. Các lượt cũ có UUID riêng, một số không còn trong DB sau khôi phục entry để chạy lại; bằng chứng của chúng vẫn được giữ.

```powershell
node scripts/system-test-env.cjs check
node scripts/system-test-env.cjs smoke

# Khôi phục bộ cuối đã kiểm chứng, chỉ trong đúng cụm thử.
node scripts/system-test-part4.cjs restore-final release

# Chạy lại toàn bộ phần4: giữ evidence cũ, dùng nhãn mới.
node scripts/system-test-part4.cjs restore
node scripts/system-test-env.cjs sync
node scripts/system-test-part4.cjs run rerun-20261103-01

# Unit và kiểm tra chất lượng qua runner có môi trường riêng.
node scripts/system-test-part4.cjs unit
node scripts/system-test-part4.cjs quality
```

Runner phần1–3 cũ vẫn chặn cổng ngoài55432; **không dùng chúng tại54832** trước khi cập nhật guard tương ứng có xác minh đường dẫn vật lý. Không tự đổi về55432 khi Windows còn dành riêng cổng đó. Không chạy init/reset/seed để tạo lại môi trường hoặc ghi đè baseline phần1. Việc tiếp theo để nghiệm thu phần4 là khôi phục Browser host/Computer Use, thực hiện UI trên các đợt release, xác nhận nghiệp vụ còn chờ và bổ sung bằng chứng; không tự chuyển sang phần khác.



## 12. PHẦN 5 — Đăng nhập, phân quyền và hỗ trợ sinh viên (03/11/2026)

**Đã thực hiện phạm vi có thể kiểm chứng của NV12, CN01, CN02, CN12, CN13, CN14.** Lượt API cuối `release`: **23/23 kiểm tra con đạt, 125 request, 0 lỗi ngoài quyền còn tái hiện trong bộ thử**. Trạng thái toàn ca: **0 PASS, 0 FAIL còn mở trong các lỗi đã tái hiện/sửa của phần5, 6 BLOCKED** vì chưa quan sát UI thực tế; CN01 còn giới hạn/chính sách access token sau logout cần được chốt. Không quy kết quả kỹ thuật thành nghiệm thu đầy đủ, không chuyển sang phần6.

### 12.1 Môi trường và dữ liệu được giữ

- HEAD `b62d37ce61f886f6dd846087669b8ad0df5fdc7c` cộng thay đổi chưa commit các phần trước và phần5. Đã đọc AGENTS.md áp dụng, kế hoạch, tóm tắt API và báo cáo; đọc hướng dẫn Route Handlers của Next.js cài đặt trước sửa mã. Dùng skill Postman api-engineer/api-testing và computer-use; chạy HTTP trực tiếp, không có Postman collection/MCP run hoặc nguồn Trường thật trong lượt này. Postman CLI1.75.0 vẫn không hỗ trợ `postman status`; không dùng lỗi CLI đó để thay kết quả kiểm thử ứng dụng.
- Chỉ dùng PostgreSQL18.3 tại **127.0.0.1:54832/sews_system_test**, data_directory `.codex-qa/system-test/pgdata`,22 migration, TZ `Asia/Bangkok`. Frontend/backend thử3100/3101 chạy từ runtime riêng; build dùng build-runtime và Webpack. ISO trong JSON là UTC. Không dùng CSDL vận hành5432 hoặc DATABASE_URL kế thừa để ghi.
- Lưu `part5/entry.dump` trước ghi. `part5/release.dump` là trạng thái cuối đã kiểm chứng khôi phục: **56 bảng khớp số dòng và hash nội dung**. Hiện248 sinh viên, gồm6 TEST-P5;17 tài khoản, gồm10 TEST-P5 bổ sung. **97 tệp bằng chứng phần1–4 và toàn bộ tiền tố báo cáo cũ được giữ nguyên**; không ghi đè snapshot phần trước. Xem `release-before-restore-environment.json`, `release-after-restore-environment.json`, `entry-preservation.json`.
- Giữ nguyên7 tài khoản TEST-* cũ. Chúng dùng mã vai trò TEST-*; luồng hỗ trợ nhận diện vai trò chuẩn. Vì vậy tạo10 tài khoản TEST-P5 với vai trò chuẩn trong DB thử, không sửa vai trò/người dùng cũ để ép kết quả. Mật khẩu ngẫu nhiên chỉ lưu vào private.json bị Gitignore; không ghi token, cookie, mật khẩu hoặc khóa thật vào evidence. Đã quét giá trị bí mật thực tế trong tệp bằng chứng mà không in giá trị; không phát hiện trùng.
- Tạo lớp A/B **cùng khóa và CTĐT TEST-P5-X**, mỗi lớp2 sinh viên, khoa TEST-IT; lớp C2 sinh viên thuộc TEST-P5-Y/khoa TEST-OTHER. Kế hoạch khóa6TC, điểm nguồn giả lập và draft policy tạo kết quả nguy cơ để thử hỗ trợ. Đây không phải quyết định cảnh báo chính thức và không xác nhận chính sách học vụ. Oracle có trước thực thi tại `release-expected.json`.

### 12.2 Ma trận tài khoản–quyền–phạm vi

Ma trận đầy đủ từng permission/role nằm trong `release-account-matrix.json`; trạng thái thực tế cuối trong `matrix-environment.json`, gồm cả7 tài khoản cũ không sửa. Các probe ngoài quyền dùng A chỉ có **một** vai trò class_advisor, không dùng MULTI để chứng minh từ chối.

| Tài khoản TEST-P5-* | Vai trò/phạm vi thử | Quyền và kỳ/lớp ban đầu | Trạng thái cuối cần biết |
|---|---|---|---|
| ADMIN | admin/system | Toàn bộ quyền thử, toàn bộ lớp | Giữ nguyên |
| FACULTY | faculty_manager/faculty | Đọc/tính cảnh báo/phân công/xuất trong TEST-IT; không C/TEST-OTHER. Không ghi hoạt động thay cố vấn | Giữ nguyên |
| A | class_advisor/assigned_classes | A ở HKII2025–2026; đọc hồ sơ và xử lý hỗ trợ, có quyền xuất được cấp rõ để kiểm tra phạm vi | Phân công đã thu hồi khi thử bàn giao; không còn quyền A |
| B | class_advisor/assigned_classes | B cùng kỳ; quyền chức năng như A | Giữ B |
| VIEWER | TEST-P5-viewer/all_students | Các quyền `.read`, không có quyền tạo/sửa/phân công/xuất | Đọc hỗ trợ được, ghi bị403 |
| UNASSIGNED | class_advisor/assigned_classes | Có quyền chức năng nhưng không có phân công | Không được đọc/ghi hồ sơ lớp |
| REVOKED | class_advisor/assigned_classes | Phân công A ở HKI đã bị thu hồi | Cả trạng thái revoked và biến thể active còn revokedAt đều không cấp quyền sau sửa |
| MULTI | class_advisor + faculty_manager | Hợp quyền TEST-IT và phân công C/HKI; không có admin/system | Dùng để kiểm tra hợp phạm vi, không dùng cho probe trái quyền |
| REPLACEMENT | class_advisor/assigned_classes | Ban đầu chưa phân công | Sau bàn giao nhận A/HKII; phụ trách A1 đã giải quyết |
| INACTIVE | class_advisor | Account isActive=false | Đăng nhập bị401 |

Phạm vi dữ liệu đợt cảnh báo/tiến độ/tốt nghiệp theo kỳ phân công: A/HKII không mở được đợt HKI. Hồ sơ sinh viên/bảng điểm của lớp được quản lý và luồng hỗ trợ có trách nhiệm lớp đang hoạt động để xem lịch sử; không mặc định chỉ số năm/kỳ trên mọi endpoint có cùng ý nghĩa. Việc phân công người nhận hồ sơ hỗ trợ yêu cầu đúng lớp **và** kỳ của hồ sơ. Cần quan sát UI chọn kỳ/bàn giao để hoàn tất CN02, không suy từ việc ẩn nút.

### 12.3 Kết quả từng mã ca

| Ca | Kết quả trước sửa / phát hiện | Sau sửa và bằng chứng | Trạng thái toàn ca |
|---|---|---|---|
| CN01 | Các luồng API cơ bản đạt; phát hiện giới hạn JWT stateless sau logout, không tự coi đã thu hồi access token | Đúng/sai/inactive login; access thiếu/hết hạn/chữ ký sai; header giả không đăng nhập được; JWT thử có claims admin vẫn dùng quyền DB hiện tại. Refresh xoay vòng, replay401, hai request song song chỉ một200/một401. Logout xóa2 cookie và vô hiệu refresh; bỏ cookie thì401. Khóa account có hiệu lực ngay với access/refresh hiện có. | **BLOCKED**: chưa UI đăng nhập/refresh/logout; access token cũ bị sao chép vẫn dùng được tới hết hạn, xem giới hạn bên dưới |
| CN02 | Có revokedAt nhưng status còn active vẫn đọc được hồ sơ200 (**chặn phát hành**). VIEWER có read/all_students lại bị404 ở hỗ trợ | Tất cả7 đường tạo phạm vi cố vấn trong test yêu cầu active và revokedAt=null. Thu hồi phân công/quyền tác động ngay với JWT cũ. Cán bộ khoa, cố vấn A/B, chỉ xem, chưa phân công, inactive, multi-role và bàn giao đều được thử. Viewer đọc đúng phạm vi, ghi403 | **BLOCKED**: API đạt; UI và cách thể hiện vai trò/phân công chưa kiểm chứng |
| NV12 | Probe A→B trực tiếp không lộ dữ liệu. Hai lỗi harness ban đầu: gửi mã lớp vào trường UUID và giả định export điểm trả XLSX | A→B hồ sơ/điểm/dashboard/tiến độ/chi tiết warning/completion/tốt nghiệp/hỗ trợ/evidence trả403/404; lớp A/B cùng cohort nên còn kiểm tra danh sách/tổng và snapshot hạn chế. Ghi ngoài lớp hoặc chỉ xem bị từ chối; hash53 bảng nghiệp vụ không đổi. BFF3100 cũng từ chối B; HTML URL không nhúng tên bảo vệ của B. Grade export đúng hợp đồng JSON; XLSX tốt nghiệp được giải mã và không có B, PDF hồ sơ B bị từ chối | **BLOCKED**: chưa thao tác URL/nút/xuất trên trình duyệt thực tế; HTTP shell không phải UI PASS |
| CN12 | Hệ thống cho phân công tới account còn active nhưng vai trò class_advisor đã ngừng hoạt động, làm đổi case/event | Tạo6 hồ sơ từ kết quả nguy cơ đã lưu. Admin/khoa phân công đúng người; sai lớp, vai trò inactive/deleted hoặc người không được phép bị từ chối. OPEN→RESOLVED409; hoạt động đầu chuyển IN_PROGRESS, ghi bằng chứng tham chiếu/nội dung/kết quả/tác giả; RESOLVED không nhận hoạt động mới trước REOPENED. Lịch sử trước/sau mở lại được giữ | **BLOCKED**: chưa UI tạo/ghi/bàn giao; bằng chứng đã thử là tham chiếu văn bản, không khẳng định có chức năng tải tệp đính kèm |
| CN13 | API không mất hai hoạt động song song trong fixture; không phát hiện lỗi mới ở các bước đã thực thi | Thời điểm+07 lưu đúng UTC; strict `< now`: trước hạn quá hạn, tại hạn chưa quá hạn, RESOLVED không quá hạn. Hai người A/admin gửi đồng thời đều201; giữ đủ2 event, đủ tác giả/nội dung và lịch hẹn tương ứng trong lịch sử. Có cơ chế409 ở các cập nhật có guard; không lấy mock làm bằng chứng đã thấy409 trong race này | **BLOCKED**: chưa UI đồng hồ/lịch và stale screen; race thực tế này không chứng minh mọi thứ tự đồng thời hoặc kiểm soát phiên bản từ client |
| CN14 | R2 cùng kỳ sau khi cố vấn giải quyết tạo case thứ2 cho cùng sinh viên | Cùng kỳ hoặc kỳ cũ giữ hồ sơ đã giải quyết và lịch sử; muốn xử lý tiếp dùng mở lại. Unit riêng vẫn xác nhận kỳ về sau tạo episode mới. API đổi policy thử, chạy R2 rồi mở R1: số episode1, status RESOLVED, người phụ trách/lịch hẹn và hash event cố vấn giữ nguyên | **BLOCKED**: API/unit đạt, chưa UI đối chiếu đợt cũ/mới |

Chi tiết request/response đã che bí mật và hash kiểm chứng trong `release.json`. Các kiểm tra `deny` so sánh **53 bảng nghiệp vụ**, bao gồm users/roles/permissions/phân công/hồ sơ/điểm/đợt đánh giá/case/event. Loại audit_logs và refresh_tokens khỏi phép so sánh nghiệp vụ vì đăng nhập/xuất hợp lệ có thể ghi phiên hoặc audit; không đồng nhất ghi audit với sửa dữ liệu sinh viên. Từng denial được kiểm có beforeHash=afterHash, changedTables rỗng. Xuất tốt nghiệp nhận query classId ngoài phạm vi vẫn có thể trả tệp chứa lớp A được phép vì endpoint không công bố lọc classId đó; đã kiểm không có lớp B, không gọi đó là từ chối HTTP hoặc tệp rỗng.

### 12.4 Lỗi và thay đổi

| Mã | Nguyên nhân và mức ảnh hưởng | Sửa / hồi quy |
|---|---|---|
| P5-01 | data-scope.ts có nhiều truy vấn chỉ kiểm tra status active, bỏ revokedAt. Bản ghi thu hồi còn cờ active cho đọc hồ sơ200. **Lỗi chặn phát hành đã tái hiện** | Thêm revokedAt=null vào mọi truy vấn phạm vi cố vấn còn thiếu. API sau sửa403/404 và DB không đổi; revoked-assignment-scope.test.ts kiểm7 đường scope |
| P5-02 | syncInterventionCasesForRun coi lần chạy lại sau giờ giải quyết là episode mới dù vẫn cùng kỳ | Cùng/kỳ trước không tạo mới sau giải quyết; giữ nguyên case và event cố vấn. intervention-cases.test.ts kiểm lại cùng kỳ và tương lai thực sự ở kỳ kế tiếp; không xóa assertion tạo episode mới ở kỳ sau |
| P5-03 | Queue đọc chỉ nhận admin/system, bỏ all_students đã được cấp cùng quyền read | Cho all_students đọc case theo phạm vi. Không đổi chốt chức năng hoặc điều kiện ghi/phân công. Unit/API xác nhận đọc200 và ghi bị từ chối |
| P5-04 | assign chỉ tìm role theo code/id, không loại role inactive/deleted | Chỉ chấp nhận vai trò cố vấn active, chưa xóa; tài khoản và phân công lớp/kỳ vẫn phải hợp lệ. Unit/API kiểm sai trạng thái không ghi case/event |

Tệp nghiệp vụ sửa: `apps/backend/lib/auth/data-scope.ts`, `apps/backend/lib/services/intervention-cases.ts`. Test: `apps/backend/tests/intervention-cases.test.ts`, mới `revoked-assignment-scope.test.ts`, và đăng ký các test mới trong `apps/backend/scripts/run-tests.cjs`. Thêm runner/harness `scripts/system-test-part5.cjs`, `apps/backend/scripts/verify-system-test-part5.ts`, `verify-system-test-part5-state.ts`; không sửa frontend nghiệp vụ trong phần5.

Lịch sử: `before.json` là lượt thiết lập dừng ở kế hoạch fixture không hợp lệ (đặt môn kỳ1 vào kỳ2), chưa thực hiện các ca; đã sửa fixture, không nới kiểm tra khóa kế hoạch. `before-complete`:16 kiểm tra con đạt/4 thất bại; trong4 có2 lỗi sản phẩm và2 lỗi harness nêu trên. Trường releaseBlockers tự động của lượt đó còn gắn cả2 lỗi harness, **không được diễn giải thành3 lỗi đọc ngoài quyền**. `after-fix-probe`:20 đạt/2 lỗi bổ sung (viewer/assignee). `after-fix`:22/22. **`release`:23/23,125 request (124 backend,1 BFF; thêm một HTTP URL trang được ghi riêng)**. `security-triage.json` phân loại rõ.

### 12.5 Kiểm chứng tự động và đính chính phạm vi test cũ

- **Backend428 test:427 đạt,1 skip; frontend58/58 đạt. Tổng486:485 đạt,1 skip,0 fail.** Skip là tài liệu SWE bên ngoài không có trong checkout. Unit fail-closed về DB cổng1, không dùng DB vận hành.
- Phát hiện runner backend dùng danh sách tệp cố định: `decision-recording-period.test.ts` (2 test phần3) và `graduation-output-evidence.test.ts` (3 test phần4) trước đây chưa nằm trong lượt mặc định. Phát biểu ở các phần trước rằng mọi tệp hồi quy mới đều đã chạy là chưa chính xác đối với5 test này; số test/log cũ vẫn phản ánh đúng tập thực thi khi đó. **Đã đăng ký và chạy bù cả5 test**, đồng thời đăng ký test revoked assignment mới. Không sửa lịch sử/số đếm cũ để che thiếu sót. Sau đăng ký có một assertion harness scope rỗng dùng nhầm hình dạng; sửa đúng OR rỗng và giữ nguyên các assertion revokedAt/query/cấm truy cập, rồi toàn suite đạt.
- Typecheck/lint/build Webpack backend/frontend đạt; lint còn2 cảnh báo backend/14 frontend sẵn có. Smoke đạt xác thực, dashboard, proxy/phân trang, hồ sơ rèn luyện và completion tốt nghiệp; export smoke tổng quát skip, nhưng probe xuất thuộc phạm vi phân quyền ở trên đã thực thi riêng. Hash mã và log trong checks.json; log chi tiết ở thư mục private phần5.
- Các thay đổi phần1–4 được giữ; các test đã đăng ký của phần trước chạy cùng suite. Không suy kết quả này thành hoàn tất các ca UI/nghiệp vụ phần trước. NV10 riêng của phần3 vẫn còn mở; P0 AT01/QT01 chưa được giải quyết trong phần5.

### 12.6 Giới hạn và việc cần tiếp tục

1. **UI BLOCKED:** Browser host không khả dụng; native Computer Use tự dừng vì không xác định đủ chắc URL Chrome để áp chính sách. Không gọi thêm Computer Use sau chốt đó, không dùng công cụ khác để vượt chốt. Chưa có screenshot/màn hình chứng minh đăng nhập, đổi người dùng, ẩn/hiện chức năng, thao tác bàn giao/hỗ trợ hoặc lịch theo múi giờ. Cần khôi phục tích hợp trình duyệt rồi chạy6 ca trên UI với chính ma trận này.
2. **Access token sau logout:** logout xóa cookie ở client và thu hồi refresh; nếu sao chép rồi phát lại access JWT cũ, `/auth/me` vẫn200 tới hết hạn khoảng15 phút. Chưa có cơ chế thu hồi từng access token. Đây là giới hạn còn mở, không báo đã kiểm chứng thu hồi phiên tức thì. Cần chốt yêu cầu thời gian vô hiệu lực sau logout; nếu yêu cầu tức thì, cần bổ sung cơ chế phiên/thu hồi và hồi quy access lẫn refresh. Tài khoản ngừng hoạt động và thay đổi grant thì backend đã kiểm lại DB ngay.
3. Ghi bằng chứng thử là nội dung/tham chiếu văn bản trong hoạt động và evidence nguồn cảnh báo; chưa kiểm chức năng upload/chia sẻ tệp hỗ trợ nếu có yêu cầu riêng. Cập nhật đồng thời đã thấy cả2 hoạt động được giữ; chưa quan sát mọi race hoặc hai browser stale screen. Hành vi phạm vi lịch sử và mở lại sự kiện mới trong cùng kỳ cần đối chiếu quy trình triển khai, không tự coi test fixture là phê duyệt nghiệp vụ.
4. Không phát hiện lỗi đọc/ghi ngoài quyền còn tái hiện trong **các endpoint và ma trận đã thử** sau sửa. Không tuyên bố mọi cấu hình RBAC, mọi tổ hợp role hoặc toàn hệ thống đã an toàn/đạt; UI, P0 và các lỗi phần trước còn chặn nghiệm thu tổng thể.

### 12.7 Môi trường tiếp tục sử dụng

Ứng dụng3100/3101, DB54832 đang giữ bộ cuối. IDs đợt/case ở `evidence/part5/release.json`; quyền/phân công cuối ở `matrix-environment.json`. **Dùng TEST-P5-REPLACEMENT để xử lý lớp A sau bàn giao; TEST-P5-A hiện đã bị thu hồi phân công.** CASE A1 đã RESOLVED; phải mở lại theo lifecycle trước ghi hoạt động mới. Mật khẩu chỉ lấy từ private.json tại máy, không đưa vào lệnh/log dùng chung.

```powershell
node scripts/system-test-env.cjs check
node scripts/system-test-env.cjs smoke
node scripts/system-test-part5.cjs restore-final release

# Chạy lại từ trước phần5, chỉ trong DB thử; giữ tất cả evidence cũ.
node scripts/system-test-part5.cjs restore
node scripts/system-test-env.cjs sync
node scripts/system-test-part5.cjs run rerun-20261103-01
node scripts/system-test-part5.cjs unit
node scripts/system-test-part5.cjs quality
```

Không dùng reset/seed hoặc ghi đè baseline các phần cũ. Các runner phần1–3 vẫn có guard cổng55432; không dùng tại54832 nếu chưa cập nhật guard đúng cụm vật lý. Chưa chuyển sang phần khác, chưa commit/push/triển khai.



## 13. PHẦN 6 — Báo cáo, lịch sử và hồi quy tổng thể (03/11/2026)

Đã hoàn tất phần có thể kiểm chứng trong phạm vi phần6. **Chưa đáp ứng nghiệm thu toàn hệ thống.** Kết quả tổng hợp hiện tại: **PASS0, FAIL0, BLOCKED41, Chưa chạy0, Không áp dụng0 /41 mã**. CN17 đã đạt kiểm tra hợp đồng tệp qua API và bố cục PDF được render; toàn ca vẫn BLOCKED vì chưa kiểm thao tác xuất trong trình duyệt và bố cục thực tế trong Excel. Các ca có yêu cầu màn hình vẫn BLOCKED. FAIL của NV10 ở phần3 được giữ nguyên trong lịch sử; trạng thái hiện tại chuyển BLOCKED sau sửa nhánh kỹ thuật, còn thiếu căn cứ đầy đủ cho biến thể marker nguồn và UI.

Không dùng 17 subcheck API,8 subcheck giả lập,491 unit pass hoặc smoke để thay cho PASS nghiệp vụ toàn ca. Phần1–5 phía trên giữ nguyên từng byte; bản sao ở [report-parts1-5-preserved.md](evidence/part6/report-parts1-5-preserved.md). Bảng13.6 là trạng thái hiện tại, thay cho các bảng ban đầu theo nghĩa cập nhật tiến độ, không xóa kết quả cũ.

### 13.1 Môi trường, phiên bản và bảo toàn dữ liệu

- HEAD: `b62d37ce61f886f6dd846087669b8ad0df5fdc7c` cộng các thay đổi chưa commit của người dùng và phần1–6. Node22.18.0, Next16.3.4, Prisma6.19.3, PostgreSQL18.3,22 migrations. Windows; thời gian ứng dụng/DB và báo cáo dùng `Asia/Bangkok` (UTC+07); timestamp JSON dùng ISO UTC.
- Frontend `http://127.0.0.1:3100`, backend `http://127.0.0.1:3101`, Webpack dev trong `.codex-qa/system-test/runtime`. Build production Webpack tách tại `build-runtime`; chưa chạy tải sản xuất hay triển khai.20 tệp nghiệp vụ thay đổi trong route/lib/component khớp bản được build: [build-source-match.json](evidence/part6/build-source-match.json).
- Chỉ DB `127.0.0.1:54832/sews_system_test`, data directory `.codex-qa/system-test/pgdata`, xác minh cả tên DB/cổng/đường dẫn vật lý trước thao tác ghi. Không dùng DATABASE_URL kế thừa của môi trường vận hành. Không gọi School API, không sửa dữ liệu vận hành trong phần6.
- Đầu phần6:248 sinh viên,17 tài khoản. Cuối:373 sinh viên,17 tài khoản; thêm125 sinh viên `TEST-P6-001..125`,100 lớp `TEST-P6-A`,25 lớp `TEST-P6-B`, khóa `TEST-P6`, CTĐT `TEST-P6-X`, hai môn bắt buộc3 TC. Dùng tài khoản thử có sẵn; không tạo mật khẩu/token mới trong báo cáo. `TEST-admin` đối chứng quản trị; `TEST-P5-REPLACEMENT` là cố vấn thuần lớp A, `TEST-P5-VIEWER` không có quyền xuất. Ma trận gốc ở12.2 và `evidence/part5/matrix-environment.json` vẫn áp dụng.
- Payload250 lượt học ở hai kỳ chính, GPA nguồn0,7; R2 đổi riêng kết quả kỳ2 của001 thành đạt/GPA3,0 và dùng draft policy khác. Payload trước ghi và oracle trước chạy: [verified-source-grades.json](evidence/part6/verified-source-grades.json), [verified-expected.json](evidence/part6/verified-expected.json), [verified-regression-expected.json](evidence/part6/verified-regression-expected.json). Đây là dữ liệu tổng hợp thử, không là căn cứ quy định của Trường.
- Snapshot riêng đầu/cuối: `.codex-qa/system-test/part6/entry.dump`, `verified.dump`. Đã thực sự restore snapshot cuối và so cả số dòng/hash nội dung56 bảng: [verified-before-restore-environment.json](evidence/part6/verified-before-restore-environment.json), [verified-after-restore-environment.json](evidence/part6/verified-after-restore-environment.json).124 tệp evidence phần1–5 không đổi. Không reset/reseed hay ghi đè dump phần cũ.

### 13.2 Kết quả CN15–CN20 theo từng tầng

| Mã | Trước / sau và bằng chứng đã thực thi | Giới hạn còn lại |
|---|---|---|
| CN15 | API cùng TEST-admin/kỳ2/khóa P6/CTĐT X:125 sinh viên,125 nguy cơ cao ở R1; dashboard `metrics.warningStudents.value` và report `counts.high` đều125. Đã tải hết2 trang API và đối chiếu125 chi tiết; Excel/PDF đủ125 MSSV. [verified.json](evidence/part6/verified.json). | Chưa có màn hình dashboard/danh sách/chi tiết thực. Không ép chỉ số đăng ký hiện tại, tiến độ, rèn luyện, trung vị GPA bằng số sinh viên nguy cơ. GPA mô tả dashboard tổng hợp từ GPA nguồn; không tự tính lại GPA cá nhân. |
| CN16 | R1 `8352c349-555b-4f0a-a47b-e2492ba5ed8a`; R2 `dab5b2b6-d4ec-4244-83fc-dfd75fb27011`. Hash toàn run + results R1 trước/sau giống nhau; ruleResults R2 đổi có căn cứ mới. Đọc/xuất tốt nghiệp R1 giữ trạng thái. Trước sửa chưa có endpoint xuất warning R1 (404); sau sửa endpoint theo runId trả200 XLSX/PDF,125 dòng và GPA0,7/policy R1 sau R2; BFF trả200. [history-before.json](evidence/part6/history-before.json), [history-verified.json](evidence/part6/history-verified.json), [history-scope-verified.json](evidence/part6/history-scope-verified.json). | API báo cáo chung vẫn là kỳ/latest; xuất lịch sử dùng endpoint mới13.8. Chưa kiểm nối nút/chọn đợt/xuất R1 trên UI. |
| CN17 | **Đạt subcheck API/PDF, toàn ca BLOCKED.** Trước: font subset thiếu Latin/số, PDF hiện ô vuông; footer tạo thêm trang, dòng cố định cắt lý do/trường sau thứ6. Sau: Excel125 dòng duy nhất, tên tiếng Việt; PDF125 MSSV,21 trang, không trang chỉ có footer; mẫu dài1 trang giữ `TEST-P6-REASON-END` và trường cuối. PDF tốt nghiệp5 trang, PDF lịch sử42 trang không footer-only. Cố vấn ngoài khóa404, viewer403; cùng khóa P5 chỉ xuất đúng A1/A2, không có B. [verified-pdf-inspection.json](evidence/part6/verified-pdf-inspection.json). | Đã kiểm ảnh render toàn trang/tổng quan và nội dung; không nhận thao tác trình duyệt là đã chạy. Không suy rộng sang mọi bộ lọc/font/ngôn ngữ, mọi kích thước dữ liệu. |
| CN18 | Unit cache + HTTP thật tới giả lập Postman: khóa sinh viên/kỳ khác nhau độc lập; abort phản hồi cũ, đổi user xóa cache. [faults-client.json](evidence/part6/faults-client.json). | Đây là thư viện client, chưa là trạng thái render của React khi đổi nhanh, back/forward hoặc refresh. BLOCKED UI. |
| CN19 | 401/403/500, HTML không hợp lệ, socket đứt qua proxy502, mạng cổng đóng, timeout40ms so với delay400ms đều bị từ chối; lỗi không cache thành rỗng, lần sau phục hồi thành công.8/8 subcheck. [postman-simulation.ndjson](evidence/part6/postman-simulation.ndjson). | Không gọi School API thật; không chứng minh màn hình lỗi hoặc toàn workflow đánh giá khi phụ thuộc thật hỏng. Harness không có client DB hay request tạo đánh giá; không suy thành đã kiểm rollback backend cho mọi lỗi mạng. BLOCKED phần đó. |
| CN20 | Đã đo danh sách, report, dashboard, detail, XLSX/PDF và chạy đánh giá125 sinh viên; số liệu13.5. | Không thấy ngưỡng đã thống nhất trong kế hoạch/tóm tắt; BLOCKED nghiệm thu hiệu năng. |

Phạm vi tổng khác nhau được giữ rõ: danh sách sinh viên toàn hệ thống có372 bản ghi chưa xóa và trả tối đa100 mỗi trang; dashboard/report P6 là125 theo bộ lọc; số tiến độ/đăng ký hiện tại không đồng nhất với số nguy cơ tại mốc R1. Chỉ đối chiếu các đại lượng cùng định nghĩa. Mức HIGH_RISK/OFFICIAL run trong lưu trữ là kết quả phân tích của hệ thống; không thay quyết định cảnh báo/thôi học/tốt nghiệp có chữ ký.

### 13.3 Lỗi đã sửa, nguyên nhân, tệp và kiểm thử lại

| Lỗi / mã | Bằng chứng trước sửa | Nguyên nhân và tệp phần6 | Kết quả sau sửa |
|---|---|---|---|
| P6-PDF-01 / CN17, CN15, CN16, tốt nghiệp | [before-2-pdf-inspection.json](evidence/part6/before-2-pdf-inspection.json), PNG/PDF `before-2-*`: cảnh báo18 trang với9 trang nội dung +9 trang footer; mẫu dài mất hai sentinel; ký tự thường/số mất glyph. | `apps/backend/lib/services/export.ts`: font CSS Vietnamese subset không đủ glyph; footer806 ngoài bottom margin tự tạo trang; chỉ6 cột phụ và height19/ellipsis. Dùng TTF đầy đủ, giữ margin footer, đo chiều cao dòng, giữ dòng thường cùng trang, dòng thực sự dài được chảy trang và in mọi trường. `assets/fonts/` chứa hai TTF và SIL OFL1.1, nguồn/hash ở SOURCE.json. | PDF/Excel kiểm API thật, text và ảnh render; mẫu dài/đủ trường/không trang rác đạt. `pdf-export-regression.test.ts` kiểm footer1 trang và glyph Latin/Việt cùng font. Không bỏ/giảm kiểm tra để đạt. |
| P6-NV10-01 / NV10, CN10 | Phần3 `after-fix-1.json`: xác minh văn bản “Thu hồi quyết định” riêng trả422 REVOKED_DECISION. Lỗi cũ vẫn còn nguyên ở báo cáo phần3. | `academic-standing-rules.ts` phân biệt tiêu đề văn bản thu hồi với marker xóa/thu hồi trên bản gốc; không tự suy RETURNED. `academic-standing.ts` truyền tên quyết định vào kiểm tra; engine QD600 lênv26 trong `academic-warning-qd600-rules.ts`. | API verified RETURNED/T2 trả200; T1 vẫn excluded, T2 không excluded, số quyết định/điểm và nội dung gốc giữ nguyên. Test thêm trong `academic-standing.test.ts` gồm bản thu hồi chưa xác minh, đã xác minh, bản thu hồi cũng bị xóa và marker bản gốc. Còn BLOCKED nghiệp vụ/UI, không nhận mọi kiểu thu hồi đã xử lý. |
| P6-HISTORY-01 / CN16, CN17 | [history-before.json](evidence/part6/history-before.json): GET xuất theo runId trả404; export báo cáo chung chỉ chọn latest kỳ, không đủ chứng minh xuất R1. | Thêm route `academic-warnings/runs/[runId]/export/route.ts` và `warning-run-export.ts`: dùng policy/name/GPA/ruleResults đã lưu, không tính lại; kiểm cả report.export, academic_warning.read, quyền run/kỳ, lớp đã lưu và student scope hiện tại. `api-permissions.ts`, inventory `tests/fixtures/api-operations.json` đăng ký đúng endpoint mới. | XLSX/PDF R1 sau R2 giữ125 bản ghi/GPA0,7/policyR1; cố vấn cùng khóa chỉ A1/A2; ngoài khóa404, thiếu quyền403, BFF200. `warning-run-export.test.ts` kiểm bất biến/null không thành0/phạm vi rỗng; kiểm API thật trong history-scope-verified. |

Tệp kiểm chứng phần6: `apps/backend/scripts/verify-system-test-part6.ts`, `verify-system-test-part6-regression.ts`, `verify-system-test-part6-state.ts`, `apps/frontend/scripts/verify-system-test-part6-faults.ts`, `scripts/system-test-part6.cjs`, `system-test-part6-history.cjs`, `inspect-system-test-part6-pdf.py`; test mới được đăng ký trong static runner backend. Mock local ở `postman/mocks/sews-faults/`, simulation/context ở `postman/simulations/sews-part6/`. Đã dùng skill Postman api-engineer/api-testing/api-simulation và pdf; không publish workspace, không gửi thông điệp ra bên ngoài. Font từ [kho Noto chính thức](https://github.com/notofonts/noto-fonts/tree/main/hinted/ttf/NotoSans); không tải font lúc runtime.

Các lỗi đã sửa phần1–5, nguyên nhân và tệp giữ ở mục8–12 (policy/mốc, định danh lượt học, cờ nguồn, công nhận theo CTĐT, phân kỳ quyết định, tốt nghiệp theo cutoff, thu hồi phân công, lịch sử hỗ trợ…). Bộ unit cuối có các regression đó,12 tình huống được chạy lại như13.4. [final-change-inventory.json](evidence/part6/final-change-inventory.json) liệt kê toàn cây Git đang bẩn, bao gồm **thay đổi có sẵn của người dùng**, không nhận tất cả là tác giả phần6. Tệp `academic-debt-missing-data-analysis-2026-10-11.md`, tài liệu đầu vào và thay đổi phần trước được bảo toàn. `next-env.d.ts` chỉ khôi phục thay đổi do typegen tạo ra ở tệp vốn sạch lúc đầu.

Đính chính bộ kiểm thử, không che thành PASS ứng dụng: lần trước gửi nhầm PUT hồ sơ (405) đã sửa về PATCH hợp đồng và kiểm lại403/404 + DB; các lần `before-2`/`final-candidate`/`release`/`final` chưa tải trang2 report nên trường đếm detail125 không là bằng chứng125 request. Bằng chứng chốt **verified** đã tải đủ2 trang và thực hiện125 detail, tổng256 request. Nhãn đo danh sách ban đầu “125” được sửa thành100 bản ghi trang đầu trên372 bản ghi toàn hệ thống, vì classCode không phải bộ lọc của endpoint đó. Lần Postman disconnect trả502 qua proxy thay vì reject fetch ở tầng HTTP đã được phân biệt với lỗi mạng cổng đóng; cả hai phải qua kiểm từ chối phù hợp. Không thay kỳ vọng nghiệp vụ để hợp thức hóa các lỗi harness này.

### 13.4 Hồi quy12 tình huống bắt buộc

Oracle được ghi trước các lượt gọi mới trong `verified-regression-expected.json`; kết quả/giá trị/nguồn API và ID run lưu trong `verified.json`. P2 tạo completion mới cùng cutoff, P3 chạy warning enginev26 mới, P4 đọc đợt tốt nghiệp bất biến, P5 dùng cố vấn thuần đã nhận bàn giao. Bảng này phân biệt subcheck kỹ thuật đạt với kết quả toàn ca.

| Mã | Kỹ thuật đã chạy | Kết quả quan sát | Trạng thái toàn ca / việc còn thiếu |
|---|---|---|---|
| NV10 | Đạt kiểm tra API kỹ thuật | separate cancellation can be verified; effective term and retained history | BLOCKED: FAIL lịch sử đã sửa nhánh văn bản thu hồi riêng và kiểm lại API; toàn ca BLOCKED vì lịch sử marker nguồn thiếu mốc/liên kết được duyệt và chưa có UI. |
| NV01 | Đạt kiểm tra API kỹ thuật | null GPA is not zero and independent criterion still evaluates | BLOCKED: Hồi quy API đạt: GPA null, tiêu chí GPA NOT_EVALUATED, tỷ lệ không đạt vẫn xét độc lập; UI/phê duyệt còn thiếu. |
| NV02 | Đạt kiểm tra API kỹ thuật | retake once, pending retake and pending improvement | BLOCKED: Hồi quy API đạt: học lại chỉ hoàn thành 3 TC, chờ học lại chưa giải quyết nợ, chờ cải thiện giữ điểm đạt; UI còn thiếu. |
| NV03 | Đạt kiểm tra API kỹ thuật | transfer target program and explicitly recognized course | BLOCKED: Hồi quy API đạt: CTĐT đích chỉ dùng công nhận đã xác minh, không dùng môn khác mã cùng tên; chờ xác nhận nghiệp vụ/UI. |
| NV04 | Đạt kiểm tra API kỹ thuật | effective leave and return retain historical scope | BLOCKED: Hồi quy API đạt: nghỉ ở T2, trở lại T4, lịch sử T2 còn loại khỏi xét; UI/phê duyệt còn thiếu. |
| NV05 | Đạt kiểm tra API kỹ thuật | incoming student pre-admission and admitted period | BLOCKED: Hồi quy API đạt: trước tiếp nhận ngoài phạm vi, đúng kỳ tiếp nhận có đăng ký; UI/phê duyệt còn thiếu. |
| NV06 | Đạt kiểm tra API kỹ thuật | VT unknown/pass/fail evidence remains distinct | BLOCKED: Hồi quy API đạt: VT chưa xác định khác VT nguồn đạt/trượt, không gán F/0; UI/phê duyệt còn thiếu. |
| NV07 | Đạt kiểm tra API kỹ thuật | old cohort with 60 credits selects year2 threshold | BLOCKED: Hồi quy API đạt: 60 TC chọn ngưỡng năm2=1,4 trên fixture; chưa phê duyệt áp dụng khóa cũ/UI. |
| NV08 | Đạt kiểm tra API kỹ thuật | main-term sequence ignores summer and does not fabricate departure | BLOCKED: Hồi quy API đạt: hai/ba kỳ chính, hè không cộng chuỗi, không tạo quyết định thôi học; còn phê duyệt/UI. |
| NV09 | Đạt kiểm tra API kỹ thuật | saved 150-credit language variants remain four distinct results | BLOCKED: Hồi quy API đạt: 150 TC với ngoại ngữ NOT_AVAILABLE/PASS/FAIL/PENDING giữ bốn trạng thái; còn phê duyệt/UI. |
| NV11 | Đạt kiểm tra API kỹ thuật | summer success does not repair earlier cutoff | BLOCKED: Hồi quy API đạt: kết quả hè không sửa nghĩa vụ trước hè; phạm vi ảnh hưởng kỳ chính còn cần phê duyệt/UI. |
| NV12 | Đạt kiểm tra API kỹ thuật | pure advisor A denied direct B read and write with unchanged business tables | BLOCKED: Hồi quy API đạt: cố vấn thuần A bị từ chối đọc/ghi B, hash bảng nghiệp vụ giữ nguyên; chưa kiểm URL trên UI. |

Không chạy lại các harness phần1–3 bằng cách nới guard hoặc reset dữ liệu: chúng còn guard cổng55432, khác cổng54832 hiện tại. Phần6 dùng runner có xác minh cluster vật lý. Các ca trước còn BLOCKED được đánh giá lại điều kiện: lỗi NV10 đã mở được nhánh xác minh; P0/chính sách/UI/ngưỡng hiệu năng chưa có điều kiện gỡ chặn. Không mặc định hoàn cảnh nghiệp vụ/trường rỗng là lỗi thiếu dữ liệu nguồn.

### 13.5 Tự động, API, tệp, UI và hiệu năng

- Unit toàn workspace: **492 test,491 pass,0 fail,1 skip**; backend434/433pass/1skip, frontend58/58. Skip do external SWE spec vắng, inventory nội bộ vẫn được kiểm; không tính skip là pass. [unit-tests.log](evidence/part6/unit-tests.log).
- Typecheck hai app PASS; lint exit0 với14 warning frontend có sẵn (không có error); build production Webpack backend/frontend PASS. Log chốt: [typecheck.log](evidence/part6/typecheck.log), [lint.log](evidence/part6/lint.log), [backend-build.log](evidence/part6/backend-build.log), [frontend-build.log](evidence/part6/frontend-build.log). [final-validation.json](evidence/part6/final-validation.json).
- API tích hợp thật: **17/17 subcheck,256 request** trong lượt verified; thêm xuất lịch sử/denial/BFF ở history-verified và history-scope-verified. DB trước/sau kiểm API lịch sử chỉ audit_logs/refresh_tokens thay đổi,53 bảng nghiệp vụ không đổi; từ chối NV12 cũng so hash53 bảng trong verified.56 bảng snapshot/restore sau cùng khớp toàn bộ.
- Smoke HTTP PASS session/dashboard/pagination/conduct/graduation/login shell/guard/proxy/origin/cookie. Default export smoke **SKIP**, không nhận đã chạy ở smoke; kiểm tệp xuất thật được chạy riêng phía trên. [smoke.txt](evidence/part6/smoke.txt). Đây không là browser screenshot hay production load.
- PDF: [verified-pdf-inspection.json](evidence/part6/verified-pdf-inspection.json), PDF/text/PNG `verified-*` và `history-verified-*`. Đã xem ảnh trang đầu/cuối và tổng quan toàn trang để kiểm không ô vuông, chồng/cắt nội dung hoặc footer thừa; giữ đủ125 ID và sentinel lý do dài. XLSX được mở bằng ExcelJS đối chiếu ô/dòng/Unicode, chưa kiểm giao diện desktop Excel/in giấy.
- UI ứng dụng **BLOCKED**: browser inventory rỗng, host unavailable; Chrome hiện New Tab nhưng cửa sổ minimized, API được hướng dẫn không có activate_window. [ui-blocker.json](evidence/part6/ui-blocker.json). Đã dừng UI và không dùng công nghệ khác vượt chặn. HTTP shell/BFF hoặc ảnh PDF không được ghi thành đã kiểm màn hình React.
- Postman simulation local3131 thực sự chạy,8/8 subcheck client, không publish hay dùng token thật. Đã dừng tiến trình thử bằng Ctrl+C; exit do dừng không là lỗi ứng dụng. Log và manifest giữ để chạy lại. Không coi mock là bằng chứng School API thật đang hoạt động.

Hiệu năng đo tuần tự trên dev loopback, có1 warm-up cho mỗi loại GET rồi đo; đợt đánh giá3 lần không warm-up riêng, nên p95 với n3 chỉ là max mẫu. p50/p95 theo nearest-rank, ms, thời gian đến khi đọc hết body. Không thử đồng thời, mạng WAN hoặc dung lượng vận hành; không có ngưỡng duyệt để PASS.

| Tác vụ / tập dữ liệu | n | p50 ms | p95 ms | Byte phản hồi min–max |
|---|---:|---:|---:|---:|
| student-list-first-100-of-372 | 12 | 31.40 | 47.82 | 62979–62979 |
| warning-report-125 | 12 | 33.61 | 46.17 | 76227–76227 |
| dashboard-125 | 12 | 52.96 | 61.92 | 14199–14199 |
| detail | 12 | 14.88 | 19.49 | 9197–9197 |
| xlsx-125 | 8 | 51.47 | 57.55 | 13311–13311 |
| pdf-125 | 8 | 147.80 | 155.74 | 54880–54880 |
| warning-evaluation-125 | 3 | 268.54 | 290.33 | 0–0 |

`student-list-first-100-of-372`: API cap100, total372, không phải danh sách125 P6. `warning-report-125`: tổng125 nhưng trang API đo trả100; export nội bộ tải đủ125. Dashboard phạm vi125. Dung lượng byte đánh giá xem request POST trong verified; cột0 của dòng đánh giá nghĩa không tổng hợp byte ở mảng performance, không phải body rỗng. Không tự đặt SLA rồi kết luận hiệu năng đạt.

### 13.6 Danh sách cuối đủ41 mã ca

| Mã / tên ca | Trạng thái hiện tại | Căn cứ / giới hạn |
|---|---|---|
| AT01 — Thông tin xác thực API | BLOCKED | P0: vị trí lộ khóa đã ghi bằng fingerprint; chủ dịch vụ chưa xác nhận tính hợp lệ/biện pháp xử lý. Không thử khóa/thu hồi khóa. |
| QT01 — Chính sách cảnh báo đúng kỳ | BLOCKED | Chưa có ma trận phê duyệt phạm vi, phiên bản và hiệu lực chính sách của Trường; mã nguồn không thay căn cứ. |
| NV01 — GPA học kỳ trống | BLOCKED | Hồi quy API đạt: GPA null, tiêu chí GPA NOT_EVALUATED, tỷ lệ không đạt vẫn xét độc lập; UI/phê duyệt còn thiếu. |
| NV02 — Trượt A rồi học lại đạt | BLOCKED | Hồi quy API đạt: học lại chỉ hoàn thành 3 TC, chờ học lại chưa giải quyết nợ, chờ cải thiện giữ điểm đạt; UI còn thiếu. |
| NV03 — Chuyển ngành có công nhận | BLOCKED | Hồi quy API đạt: CTĐT đích chỉ dùng công nhận đã xác minh, không dùng môn khác mã cùng tên; chờ xác nhận nghiệp vụ/UI. |
| NV04 — NV05, NV10, CN10–CN11, BI07 | BLOCKED | Hồi quy API đạt: nghỉ ở T2, trở lại T4, lịch sử T2 còn loại khỏi xét; UI/phê duyệt còn thiếu. |
| NV05 — Tiếp nhận chuyển trường | BLOCKED | Hồi quy API đạt: trước tiếp nhận ngoài phạm vi, đúng kỳ tiếp nhận có đăng ký; UI/phê duyệt còn thiếu. |
| NV06 — VT chưa có kết quả cuối | BLOCKED | Hồi quy API đạt: VT chưa xác định khác VT nguồn đạt/trượt, không gán F/0; UI/phê duyệt còn thiếu. |
| NV07 — 60 TC thuộc khóa cũ | BLOCKED | Hồi quy API đạt: 60 TC chọn ngưỡng năm2=1,4 trên fixture; chưa phê duyệt áp dụng khóa cũ/UI. |
| NV08 — Hai kỳ liên tiếp bị cảnh báo | BLOCKED | Hồi quy API đạt: hai/ba kỳ chính, hè không cộng chuỗi, không tạo quyết định thôi học; còn phê duyệt/UI. |
| NV09 — 150 TC nhưng chưa xác minh ngoại ngữ | BLOCKED | Hồi quy API đạt: 150 TC với ngoại ngữ NOT_AVAILABLE/PASS/FAIL/PENDING giữ bốn trạng thái; còn phê duyệt/UI. |
| NV10 — Thôi học đã bị thu hồi | BLOCKED | FAIL lịch sử đã sửa nhánh văn bản thu hồi riêng và kiểm lại API; toàn ca BLOCKED vì lịch sử marker nguồn thiếu mốc/liên kết được duyệt và chưa có UI. |
| NV11 — Học lại đạt trong hè | BLOCKED | Hồi quy API đạt: kết quả hè không sửa nghĩa vụ trước hè; phạm vi ảnh hưởng kỳ chính còn cần phê duyệt/UI. |
| NV12 — Cố vấn xem ngoài phạm vi | BLOCKED | Hồi quy API đạt: cố vấn thuần A bị từ chối đọc/ghi B, hash bảng nghiệp vụ giữ nguyên; chưa kiểm URL trên UI. |
| BI01 — BI05, NV07–NV08 | BLOCKED | Ranh giới trình độ đã kiểm kỹ thuật phần3 và test cuối; phê duyệt ngưỡng/phạm vi và UI còn thiếu. |
| BI02 — BI02 | BLOCKED | Dưới/tại/trên GPA tích lũy đã kiểm kỹ thuật phần3; phê duyệt và UI còn thiếu. |
| BI03 — BI03 | BLOCKED | GPA kỳ đầu/kỳ sau đã kiểm kỹ thuật phần3; phê duyệt và UI còn thiếu. |
| BI04 — BI04 | BLOCKED | Nợ 23/24/25 TC đã kiểm kỹ thuật phần3; phê duyệt và UI còn thiếu. |
| BI05 — BI05 | BLOCKED | Tỷ lệ 9/20,10/20,11/20 và mẫu số0 đã kiểm kỹ thuật phần3; phê duyệt và UI còn thiếu. |
| BI06 — BI06 | BLOCKED | Các ranh giới tốt nghiệp và trạng thái chờ đã kiểm phần4/test cuối; bộ chuẩn áp dụng và UI chưa duyệt. |
| BI07 — BI07 | BLOCKED | Trước/tại/sau mốc ký/hiệu lực đã kiểm kỹ thuật phần3; hợp đồng hồi tố và UI chưa xác nhận. |
| CN01 — CN02, CN12–CN14 | BLOCKED | API auth đã kiểm phần5; chưa kiểm màn hình và chưa chốt yêu cầu vô hiệu access JWT ngay sau logout. |
| CN02 — Quyền và phân công | BLOCKED | Ma trận quyền–lớp–khoa–kỳ đã kiểm phần5, endpoint xuất lịch sử mới giữ phạm vi; UI còn thiếu. |
| CN03 — Hồ sơ và danh sách | BLOCKED | Hồ sơ/tìm/lọc/phân trang/CRUD đã kiểm API phần2; UI thực tế còn thiếu. |
| CN04 — CN05 | BLOCKED | Payload/chuỗi điểm/cờ/ngày/GPA nguồn đã kiểm kỹ thuật; chưa thay xác minh nguồn thật và UI. |
| CN05 — Định danh và nhập lặp | BLOCKED | Định danh lượt học trống/nhập lặp/xung đột đã kiểm phần2/test cuối; UI/tích hợp nguồn thực còn giới hạn. |
| CN06 — CN07, BI06 | BLOCKED | CTĐT/kế hoạch khóa/phiên bản đã kiểm phần2/test cuối; nghiệp vụ từng CTĐT và UI chưa xác nhận. |
| CN07 — Mã tương đương | BLOCKED | Môn khác mã/công nhận có phạm vi đã kiểm kỹ thuật; ma trận tương đương được duyệt và UI chưa có. |
| CN08 — CN09, BI06 | BLOCKED | GDTC/GDQP đạt/chờ/trượt/không xác minh/chuyển-miễn đã kiểm phần4; bộ chuẩn và UI chưa duyệt. |
| CN09 — Phạm vi tốt nghiệp | BLOCKED | Điều kiện tốt nghiệp bật, rèn luyện toàn khóa ngoài phạm vi đã kiểm phần4; phê duyệt/UI còn thiếu. |
| CN10 — Quyết định rời học | BLOCKED | Phạm vi theo dõi/đồng bộ quyết định đã kiểm phần3; nhánh NV10 sửa và hồi quy; mốc nguồn/UI còn chặn. |
| CN11 — Rèn luyện và miễn giảm | BLOCKED | Rèn luyện/miễn giảm đã kiểm API và DB phần2; chưa kiểm UI và hợp đồng nghiệp vụ nguồn thực. |
| CN12 — Vòng đời hỗ trợ | BLOCKED | Lifecycle hỗ trợ/hoạt động/chuyển người đã kiểm phần5; UI và upload nếu được yêu cầu chưa kiểm. |
| CN13 — Quá hạn và xử lý đồng thời | BLOCKED | Mốc Asia/Bangkok và hai cập nhật qua API đã kiểm phần5; chưa chứng minh hai màn hình đồng thời. |
| CN14 — Chạy lại và hồ sơ hỗ trợ | BLOCKED | Đánh giá lại không tạo trùng/ghi đè lịch sử cố vấn đã kiểm phần5; UI còn thiếu. |
| CN15 — CN20 | BLOCKED | R1: dashboard/report/125 chi tiết/Excel/PDF cùng phạm vi khớp; chưa quan sát dashboard/danh sách/chi tiết trên UI. |
| CN16 — Lịch sử và phiên bản | BLOCKED | R1 hash/nguồn/quy tắc giữ nguyên sau R2; xuất R1 mới đạt API/BFF; mở/chọn/xuất đợt trên UI còn thiếu. |
| CN17 — Tệp xuất | BLOCKED | Đạt hợp đồng tệp qua API thật:125 dòng Excel,125 MSSV PDF, tiếng Việt/đủ trường/lý do dài/phân trang/phạm vi quyền; đã render kiểm bố cục. Còn BLOCKED thao tác nút tải trình duyệt và bố cục thực tế Excel. |
| CN18 — Bộ lọc và tải giao diện | BLOCKED | Thư viện cache đã kiểm qua HTTP giả lập và unit; đổi lựa chọn/sang trang/refresh trên UI chưa thực hiện. |
| CN19 — Lỗi API kỹ thuật | BLOCKED | 8 kiểm tra client qua Postman/network đạt; chưa kiểm thông báo UI và toàn luồng chạy đánh giá khi phụ thuộc lỗi. |
| CN20 — Thời gian phản hồi | BLOCKED | Đã đo n/p50/p95/dung lượng; chưa có ngưỡng chấp nhận đã thống nhất, chưa PASS hiệu năng. |

Tổng **PASS0 / FAIL0 / BLOCKED41 / Chưa chạy0 / Không áp dụng0 =41**; file kiểm đếm độc lập [final-cases.json](evidence/part6/final-cases.json). “Chưa chạy0” nghĩa không mã nào bị bỏ quên khỏi đánh giá trạng thái; các bước chưa thực hiện được ghi BLOCKED, không có nghĩa đã chạy đủ tất cả thao tác.

### 13.7 Lỗi/điều kiện còn mở và quy tắc cần xác nhận

1. **P0 AT01:** chủ dịch vụ phải xác nhận và xử lý vị trí công khai khóa theo fingerprint phần1; chưa có bằng chứng đóng. Không in/thử/đổi/thu hồi khóa thật trong phần6. Không nghiệm thu an toàn chỉ vì API thử dùng tài khoản TEST.
2. **QT01 và nghiệp vụ:** cần phê duyệt văn bản/phiên bản/phạm vi khóa–CTĐT/kỳ hiệu lực; ngưỡng năm học/GPA/nợ/tỷ lệ; hè–kỳ chính; học lại/cải thiện/môn tương đương/công nhận; bộ chuẩn TC học thuật, nhóm tự chọn, ngoại ngữ/GDTC/GDQP và điều kiện đầu ra. Fixture draft chỉ chứng minh tính toán theo đầu vào thử. Các căn cứ ký ở phần1 chưa thay phê duyệt phạm vi triển khai.
3. **NV10 còn giới hạn:** văn bản thu hồi riêng đã xác minh xử lý được; marker sửa đè trên nguồn chưa có mốc/liên kết/độ hồi tố được duyệt không đủ phục dựng trước/sau thu hồi. Cần hợp đồng dữ liệu quyết định hoặc metadata xác minh có mốc; không xóa quyết định/điểm hoặc đoán free text để PASS.
4. **UI/CN15,16,18,19 và các ca cũ:** phục hồi browser host/cửa sổ có thể quan sát. Thực thi đăng nhập đúng ma trận, đổi lựa chọn nhanh, lỗi/timeout/401/403 trên luồng màn hình, mở/export R1, và12 NV. API lịch sử mới đã có; nút/chọn đợt UI chưa được xác minh kết nối đến endpoint này. Chưa chứng minh toàn luồng đánh giá thật không báo thành công khi phụ thuộc lỗi.
5. **CN01:** access JWT sao chép vẫn có thể dùng đến hết hạn khoảng15 phút sau logout, còn refresh bị thu hồi/cookie bị xóa. Cần chốt thời gian vô hiệu access bắt buộc; nếu yêu cầu tức thì, bổ sung cơ chế phiên/thu hồi và kiểm lại. Không tuyên bố logout vô hiệu mọi access ngay lập tức.
6. **CN20:** chủ hệ thống chốt SLA theo tập dữ liệu, cấu hình, concurrency/mạng mục tiêu trước nghiệm thu; bổ sung số đo đại diện vận hành. Hiện chỉ có thống kê dev/synthetic.

Chưa phát hiện lỗi đọc/ghi ngoài quyền còn tái hiện trong endpoint/ma trận đã thử, gồm route xuất lịch sử mới; không suy rộng thành kiểm toàn bộ cấu hình. Chưa đủ điều kiện nghiệm thu P0, nghiệp vụ và UI bắt buộc; **không kết luận toàn hệ thống đạt hoặc sẵn sàng phát hành**.

### 13.8 Bàn giao môi trường và chạy lại

Đang giữ bộ cuối verified,373 sinh viên/17 tài khoản, DB54832, app3100/3101. Tất cả tài khoản và phân công phần5 vẫn còn; A bị thu hồi, dùng TEST-P5-REPLACEMENT. Snapshot cuối có kết quả xác minh thu hồi thử P3 và125 sinh viên P6. Không đưa private.json, dump DB hoặc log có cookie ra báo cáo dùng chung.

Lấy ID từ `evidence/part6/verified.json`; xuất R1 qua API **GET `/api/v1/academic-warnings/runs/{runId}/export?format=xlsx|pdf`**, dùng phiên đăng nhập đã có quyền. Endpoint chỉ xuất dữ liệu đã lưu trong phạm vi hiện tại cho phép; không dùng query `runId` trên báo cáo chung để tưởng đang xem lịch sử. Cấu hình/nguồn/engine và source hash nằm trong run; PDF lịch sử có ID kỳ bất biến và tên policy đã lưu.

```powershell
# Xác minh và dùng bộ cuối; mỗi runner tự chặn nhầm DB/cluster.
node scripts/system-test-env.cjs check
node scripts/system-test-part6.cjs restore-final verified
node scripts/system-test-env.cjs sync
node scripts/system-test-env.cjs smoke

# Chạy lại phần6 từ entry chỉ trên DB thử; giữ mọi evidence cũ, chọn nhãn mới.
node scripts/system-test-part6.cjs restore entry
node scripts/system-test-part6.cjs run rerun-20261103-01
$env:PART6_FIXTURE_LABEL='rerun-20261103-01'
node scripts/system-test-part6-history.cjs scope-rerun-20261103-01
python scripts/inspect-system-test-part6-pdf.py rerun-20261103-01 --assert
node scripts/system-test-part6.cjs unit
node scripts/system-test-part6.cjs quality
node scripts/system-test-env.cjs build
# Sau khi cần bàn giao lại đúng bộ đang báo cáo:
node scripts/system-test-part6.cjs restore-final verified

# Giả lập kỹ thuật ở terminal riêng; hoàn toàn local, dừng Ctrl+C sau kiểm.
postman simulation run postman/simulations/sews-part6/sews-part6.sim.yaml --port 3131 --no-history --output ndjson
# Terminal thứ hai:
node --require ./scripts/node-platform-shim.cjs --import tsx apps/frontend/scripts/verify-system-test-part6-faults.ts
```

`run` tạo dữ liệu/kết quả thử nên phải restore entry trước khi replay; label đã có bị từ chối để giữ lịch sử. Chọn nhãn riêng cho snapshot/inspect, không ghi đè snapshot verified. Python/PyMuPDF/Pillow chỉ phục vụ QA render, runtime PDF không phụ thuộc Python. Không dùng reset/seed cũ hoặc nới guard cổng tùy tiện. Build và smoke đã chạy; chưa commit, push hoặc triển khai. Phần6 dừng tại kết quả thực tế và các chặn trên, không chuyển sang phần khác.
