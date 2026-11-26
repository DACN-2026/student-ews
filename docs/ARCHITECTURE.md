# Kiến trúc hệ thống theo dõi và cảnh báo sớm sinh viên

**Dự án:** SEWS — Student Early Warning System, Khoa Công nghệ Thông tin, Trường Đại học Đà Lạt.  
**Phiên bản:** 4.5 - 29/09/2026.

SEWS tập trung dữ liệu sinh viên để hỗ trợ cán bộ quản lý và cố vấn học tập phát hiện trường hợp cần theo dõi, tìm hiểu nguyên nhân và ghi nhận hỗ trợ. Kiến trúc gồm nền tảng học vụ, phần rèn luyện và hướng nghiên cứu dự báo nguy cơ học vụ bằng học máy. Chức năng tham gia hoạt động không nằm trong phạm vi sản phẩm vì chưa có nguồn dữ liệu chính thức.

Tài liệu phân biệt **hiện trạng mã nguồn**, **yêu cầu từ tài liệu nguồn** và **thiết kế đề xuất**. Phần ghi “đề xuất” chưa phải chức năng đã có. Hệ thống hỗ trợ ra quyết định; quyết định cảnh báo học vụ, kỷ luật và công nhận tốt nghiệp thuộc thẩm quyền nhà trường.

**Phạm vi ưu tiên cho báo cáo đồ án hiện tại:** hoàn thiện và kiểm chứng các chức năng học vụ đang có gồm hồ sơ sinh viên, dữ liệu điểm/đăng ký/quyết định, kế hoạch và tiến độ CTĐT, cảnh báo theo quy tắc, nhật ký hỗ trợ, phân quyền, dashboard và báo cáo. Kiến trúc học máy ở Mục 9 và kế hoạch NCKH ở Mục 13.2 được hoãn sang giai đoạn sau, không nằm trong tiêu chí hoàn thành phiên bản báo cáo đồ án này.

## 1. Căn cứ và phạm vi

### 1.1 Tài liệu nguồn

| Mã | Tài liệu | Nội dung dùng để thiết kế |
| --- | --- | --- |
| S1 | [Đề cương đồ án chuyên ngành](DeCuongDoAnCN_XayDungHeThongCanhBaoSomSinhVien.docx) | Mục 1–3, 5: học tập, rèn luyện, tham gia hoạt động; ngưỡng cảnh báo, dashboard, báo cáo và hỗ trợ. Mục 6: kế hoạch 08–11/2026. |
| S2 | [Thuyết minh đề tài NCKH sinh viên](TM-NCKH-26-27.doc) | Mục 9–14: dữ liệu lịch sử, đặc trưng, mô hình dự báo giai đoạn tiếp theo, giải thích và tích hợp; tiến độ 09/2026–05/2027. |
| S3 | [Quy chế đào tạo theo hệ thống tín chỉ](1.QuyCheDaoTaoTheoHeThongTinChi.docx) | Bản kèm QĐ 43/2007/QĐ-BGDĐT; Điều 10–12 về đăng ký/học lại, Điều 14–16 về học lực và thôi học, Điều 22–23 về điểm, Điều 27 về tốt nghiệp. |
| S4 | [Chương trình đào tạo CNTT năm 2020 K44](2020_CTDT_K44.pdf) | Mục 3–4, 6–8, 11: điều kiện đào tạo, khung tín chỉ, học phần, kế hoạch giảng dạy và hướng dẫn thực hiện. |
| S5 | [Quy định đánh giá kết quả rèn luyện](99-QD-DHDL_240216-Qui-dinh-danh-gia-ket-qua-ren-luyen.pdf) | QĐ 99/QĐ-ĐHĐL năm 2016; Điều 3–11 về tiêu chí, thang điểm, phân loại và quy trình; Điều 13–19 về sử dụng kết quả, khiếu nại và trách nhiệm đơn vị. |
| S6 | [Thiết kế chức năng Tiến độ đào tạo](thiet_ke_chuc_nang_tien_do_dao_tao.md) | Đặc tả giao diện hai tab, snapshot/run, quy tắc đăng ký và hoàn thành, truy vết, acceptance criteria và lộ trình triển khai. |
| S7 | [Thiết kế chức năng Dự kiến sinh viên tốt nghiệp](thiet-ke-chuc-nang-du-kien-sinh-vien-tot-nghiep.md) | Đặc tả hai tầng đánh giá, năm trạng thái loại trừ nhau, rule version, snapshot, checklist điều kiện, giải thích và xuất báo cáo. |

S3 là văn bản năm 2007 được cung cấp trong repository; S4 là CTĐT năm 2020. Quy tắc phải gắn với phiên bản và khóa áp dụng, không mặc định là quy định hiện hành cho mọi khóa. Không suy ra nội dung Thông tư 08/2021 chỉ từ danh mục tham khảo của S1. Trước khi vận hành tiêu chí chính thức, cần xác nhận văn bản áp dụng tại trường.

S1 yêu cầu sản phẩm theo dõi đa nguồn; S2 bổ sung nghiên cứu dự báo. Hai hồ sơ khác nhau về tiến độ, danh sách thành viên, người hướng dẫn và một số thông tin sinh viên. Tài liệu kiến trúc không hợp nhất các thông tin hành chính này thành một danh sách đã xác nhận.

### 1.2 Phân biệt ba loại kết quả

| Loại | Câu hỏi trả lời | Căn cứ |
| --- | --- | --- |
| Cảnh báo theo quy tắc | Hiện tại sinh viên có chỉ số nào cần theo dõi? | Dữ liệu đã có, kế hoạch và ngưỡng nội bộ |
| Dự báo nguy cơ | Sinh viên có nguy cơ bị cảnh báo ở kỳ tiếp theo không? | Mô hình kiểm định trên dữ liệu lịch sử tại thời điểm dự báo |
| Quyết định chính thức | Nhà trường đã ban hành quyết định gì? | Số quyết định, ngày ký, nội dung, phạm vi áp dụng |

Quyết định cảnh báo cũ có thể là dấu hiệu cần theo dõi, nhưng không chứng minh sinh viên sẽ bị cảnh báo kỳ tiếp theo. Màu cảnh báo nội bộ không tương đương mức kỷ luật.

### 1.3 Phạm vi triển khai

| Năng lực | Hiện trạng | Đích cần đạt |
| --- | --- | --- |
| Hồ sơ, lớp, khóa, CTĐT, điểm, đăng ký | Có schema, API, giao diện | Chuẩn hóa và truy xuất nguồn |
| Đăng ký, tiến độ, hoàn thành CTĐT | Có kế hoạch phiên bản và đợt tính | Làm rõ thời điểm, ngoại lệ, điều kiện tốt nghiệp |
| Dự kiến tốt nghiệp | Có phiên đánh giá riêng, rule version, snapshot, checklist và năm trạng thái; dữ liệu ngoài học tập còn thiếu từ nguồn | Bổ sung nguồn chính thức cho chứng chỉ, ngoại ngữ, kỷ luật, pháp lý và rèn luyện toàn khóa |
| Cảnh báo học vụ | Có bộ máy theo run với chính sách GPA và 5 mã nguyên nhân; báo cáo live hiện phân loại theo GPA/quyết định | Nhất quán phạm vi, phiên bản, ngưỡng và giải thích giữa hai chế độ |
| Rèn luyện | Có `StudentConductRecord`, điểm trong `StudentTermSummary`, API đọc tổng hợp | Xác định điểm công nhận và tiêu chí theo dõi |
| Hoạt động | Không có nguồn dữ liệu chính thức; không triển khai giao diện/API | Ngoài phạm vi phiên bản hiện tại |
| Hỗ trợ | Có `WarningAction`, API đọc/tạo | Hồ sơ, người phụ trách, chuyển trạng thái có kiểm soát |
| Học máy | Chưa có pipeline, mô hình, kho dự báo | Nghiên cứu và tích hợp theo S2 |
| Báo cáo, nhập/xuất | Báo cáo cảnh báo đọc kết quả `AcademicWarningRun` đã lưu; xuất XLSX/PDF có kiểm soát quyền | Tiếp tục chuẩn hóa báo cáo đa nguồn theo S1 |
| Đồng bộ, thông báo tự động | Có API/script nhập; chưa có scheduler/dịch vụ gửi vận hành | Bổ sung khi nguồn và quy trình được xác nhận |

Sinh viên, phụ huynh chưa có cổng đăng nhập riêng. Việc lấy dữ liệu đào tạo, CTSV, Đoàn–Hội cần nguồn được đơn vị quản lý cung cấp; không giả định đã có API tích hợp trực tiếp.

## 2. Người sử dụng và quy trình

S1/S2 xác định cán bộ quản lý và cố vấn học tập là nhóm sử dụng chính. S5 phân định trách nhiệm GVCN, hội đồng khoa, Phòng CTSV và hội đồng trường. Bảng dưới là ánh xạ nghiệp vụ đề xuất, không phải role đã seed sẵn.

| Vai trò | Công việc | Phạm vi dự kiến |
| --- | --- | --- |
| Ban chủ nhiệm khoa | Theo dõi tình hình, ưu tiên hỗ trợ, báo cáo | Khoa phụ trách |
| GVCN/CVHT | Rà soát hồ sơ, tư vấn, ghi nhật ký | Lớp được phân công |
| Giáo vụ/chuyên viên | Chuẩn hóa hồ sơ, CTĐT, kết quả, báo cáo | Khoa/dữ liệu được giao |
| Trợ lý CTSV/cán bộ CTSV | Đối chiếu rèn luyện, quyết định, phối hợp hỗ trợ | Theo phân công đơn vị |
| Quản trị | Tài khoản, quyền, cấu hình, nguồn dữ liệu | Quyền quản trị được cấp |
| Nhóm nghiên cứu | Chuẩn bị dữ liệu, huấn luyện, đánh giá | Dữ liệu nghiên cứu được phép sử dụng |

Người chỉ cần thống kê, như cán bộ truyền thông, cần quyền báo cáo tổng hợp riêng; không mặc nhiên được đọc hồ sơ và ghi chú tư vấn cá nhân.

Luồng nghiệp vụ:

1. Tiếp nhận dữ liệu theo năm học, kỳ, khóa và CTĐT; kiểm tra định danh, trùng lặp và độ đầy đủ.
2. Tách bản ghi chưa xác định được kỳ để rà soát; xác nhận kế hoạch, chính sách và thời điểm đánh giá.
3. Chạy đối chiếu đăng ký, hoàn thành rồi cảnh báo học vụ. Khi có mô hình nghiệm thu, chạy dự báo với kỳ mục tiêu riêng.
4. Hiển thị mức ưu tiên, từng nguyên nhân, bằng chứng và dữ liệu thiếu.
5. Cán bộ rà soát, trao đổi với sinh viên, ghi nguyên nhân thực tế và biện pháp hỗ trợ.
6. Có dữ liệu mới thì tạo đợt đánh giá mới, đối chiếu kết quả hỗ trợ và giữ lịch sử.
7. Tổng hợp báo cáo theo đúng kỳ, phạm vi và nguồn tính.

“Đã hỗ trợ xong” và “không còn vi phạm ngưỡng” là hai trạng thái độc lập. Nhật ký hỗ trợ không tự xóa nguyên nhân cảnh báo.

## 3. Kiến trúc ứng dụng hiện tại

Repository là **npm monorepo với hai ứng dụng Next.js độc lập**; backend chia module nghiệp vụ dùng chung PostgreSQL. Chưa có Express, NestJS, microservice ML hay message broker trong triển khai hiện tại.

```mermaid
flowchart LR
    U[Trình duyệt cán bộ] --> F[Next.js frontend :3000]
    F -->|Proxy /api/v1| B[Next.js backend :3001]
    I[Dữ liệu nguồn được cung cấp] -->|API hoặc script nhập| B
    B --> A[Xác thực và phạm vi dữ liệu]
    A --> S[Services nghiệp vụ]
    S --> P[Prisma và SQL]
    P --> D[(PostgreSQL)]
```

Frontend gọi API cùng origin. `apps/frontend/proxy.ts` chuyển request tới `BACKEND_URL` tại runtime; server layout xác minh phiên qua `/api/v1/auth/me`. Backend kiểm tra JWT, quyền và phạm vi dữ liệu, không tin kiểm tra ở giao diện.

| Thành phần | Công nghệ trong package hiện tại |
| --- | --- |
| Frontend | Next.js 16.3.4, React 19.2.8, TypeScript |
| UI và state | Tailwind CSS 4, Lucide React, Recharts, Zustand |
| Backend | Next.js Route Handlers, TypeScript |
| Persistence | PostgreSQL, Prisma 6 |
| Auth | `jose`, `bcryptjs`, HttpOnly cookie |
| Kiểm thử | Node.js test runner, `tsx` |

```text
apps/
  frontend/
    app/(auth)/              Đăng nhập
    app/(dashboard)/         Dashboard, sinh viên, học vụ, cảnh báo, báo cáo
    components/              Thành phần dùng chung
    hooks/ và stores/         Logic và trạng thái giao diện
    lib/backend-origin.ts    Origin backend phía server
    proxy.ts                 Chuyển tiếp API
  backend/
    app/api/v1/              Route Handlers
    lib/auth/                Xác thực, quyền, phạm vi
    lib/services/            Nghiệp vụ
    lib/utils/               Response, lỗi, định danh
    prisma/                  Schema và migration
    scripts/                 Nhập dữ liệu
    tests/                   Kiểm thử và danh sách API
    proxy.ts                 Kiểm tra biên API và request ID
docs/                        Tài liệu nguồn và kiến trúc
scripts/                     Chạy hai ứng dụng, smoke test
legacy/vite/                 Mã tham khảo, không tham gia build
```

Route xử lý HTTP/phân quyền; service thực hiện nghiệp vụ; Prisma/SQL truy cập dữ liệu. Frontend không import Prisma hoặc mã backend. Một số route đơn giản, như nhật ký hỗ trợ, truy cập Prisma trực tiếp; khi quy trình phức tạp hơn cần chuyển logic vào service.

## 4. Mô hình dữ liệu hiện tại

[Schema Prisma](../apps/backend/prisma/schema.prisma) và [migration](../apps/backend/prisma/migrations) là căn cứ cấu trúc vật lý. Không dùng ERD giả định có `warning_rule`, `student_warning`, `course_result`, `curriculum_course` để mô tả database hiện tại.

| Miền | Model chính |
| --- | --- |
| Tổ chức đào tạo | `Student`, `Class`, `Cohort`, `AcademicYear`, `AcademicTerm` |
| CTĐT | `TrainingProgram`, `Course`, `TrainingProgramCourse` |
| Đăng ký, điểm | `StudentCourseOffering`, `StudentCourseGrade` |
| Tổng hợp học tập | `StudentTermSummary`, `StudentCumulativeSummary` |
| Rèn luyện | `StudentConductRecord` |
| Nhập dữ liệu | `GradeImportBatch`, `GradeImportError`, `UnscopedGradeRecord` |
| Quyết định, học phí | `DecisionType`, `StudentDecision`, `FeePolicyType`, `StudentFeePolicy` |
| Kế hoạch | `TrainingProgressPlan`, `TrainingProgressPlanCourse` |
| Đánh giá đăng ký | `TrainingProgressCalculationRun`, `TrainingProgressStudentResult`, `TrainingProgressCourseResult`, `TrainingProgressGroupResult` |
| Đánh giá hoàn thành | `TrainingProgressCompletionRun`, `TrainingProgressCompletionStudentResult`, `TrainingProgressCompletionPlanResult`, `training_progress_completion_course_results`, `TrainingProgressCompletionGroupResult` |
| Cảnh báo | `AcademicWarningPolicy`, `AcademicWarningRun`, `AcademicWarningStudentResult`, `AcademicWarningReason`, `AcademicWarningGroupResult` |
| Hỗ trợ | `WarningAction` |
| Truy cập, audit | `User`, `Role`, `Permission`, `UserRole`, `RolePermission`, `LecturerProfile`, `ClassAdvisorAssignment`, `RefreshToken`, `AuditLog` |

```mermaid
flowchart TD
    ST[Student] --> OF[StudentCourseOffering]
    OF --> GR[StudentCourseGrade]
    ST --> TS[StudentTermSummary]
    ST --> CR[StudentConductRecord]
    TP[TrainingProgram] --> PL[TrainingProgressPlan và học phần]
    PL --> PR[Đợt đối chiếu đăng ký]
    PL --> CO[Đợt đánh giá hoàn thành]
    GR --> CO
    PR --> WR[AcademicWarningRun]
    CO --> WR
    TS --> WR
    PO[AcademicWarningPolicy] --> WR
    WR --> SR[AcademicWarningStudentResult]
    SR --> RE[AcademicWarningReason]
    ST --> WA[WarningAction]
    WR -. Liên kết tùy chọn .-> WA
```

Sơ đồ thể hiện quan hệ nghiệp vụ, không khẳng định mọi mũi tên là relation Prisma. Nhiều UUID/mã nguồn được nối bằng SQL; cần đọc migration để kiểm tra khóa ngoại, check constraint và index.

Phân biệt ID nội bộ và mã nguồn: `Student.id` khác MSSV `sStudentId`; `Class.id` khác mã lớp `classId`; `TrainingProgram.id` khác `sProgramCode`. Tổng hợp điểm có khóa sinh viên–chương trình–học kỳ; rèn luyện có khóa sinh viên–học kỳ.

## 5. Tiếp nhận và chất lượng dữ liệu

API của hệ thống quản lý đào tạo của Trường là nguồn dữ liệu chuẩn. SEWS tiếp nhận, xử lý phục vụ theo dõi và hiển thị; không tự tính lại rồi ghi đè điểm, GPA, tín chỉ tích lũy, xếp loại hoặc kết quả chính thức đã được Trường cung cấp. Khi số liệu hiển thị khác nguồn, phải kiểm tra ánh xạ trường, phân trang, bộ lọc, kỳ học, đồng bộ và cách xử lý của SEWS trước.

VT ghi nhận vắng thi trong kỳ; kết quả đạt/không đạt dùng `IsPass`/`isPass` nguồn, kể cả khi cờ hiển thị/chờ điểm khác. [source-credit-recognition.ts](../apps/backend/lib/services/source-credit-recognition.ts) xử lý môn chuyển miễn `R` đã đạt trong bản ghi chưa phân kỳ: chỉ dùng từ mốc quyết định tiếp nhận hợp lệ, giữ riêng với lượt đăng ký và không suy GPA hoặc sửa kỳ nguồn. Tiến độ và nợ dùng mã/tương đương đã xác nhận; trùng tên chỉ là gợi ý đối chiếu cấu hình. Theo dõi trong kỳ dùng mốc trước kỳ hiện tại; chi tiết mở từ cảnh báo truyền `warningResultId` để backend xác định đúng sinh viên, kỳ, CTĐT và khóa.

Cảnh báo sớm, tiến độ và dự báo do SEWS suy diễn là kết quả nội bộ, phải phân biệt với kết quả và quyết định chính thức của Trường. Chọn một lần học để trình bày hoặc phân tích không làm thay đổi lịch sử nguồn hay thay thế kết quả tổng hợp do Trường cung cấp. Trường dữ liệu chưa nhận được phải thể hiện là chưa có dữ liệu, không tự điền 0 hoặc suy ra kết quả chính thức.

Tab bảng điểm hồ sơ đọc `grades?view=attempts` và nhóm theo kỳ thực học, tách khỏi bảng đối chiếu nghĩa vụ CTĐT. Môn điều kiện miễn M có `IsPass=true` nhưng không gắn kỳ chỉ được xác nhận trong góc nhìn nguồn hiện tại, kèm `UNDATED_CERTIFICATE`; không gán kỳ gốc, tạo lượt đăng ký hoặc đưa ngược vào đánh giá lịch sử. R vẫn dùng mốc tiếp nhận hợp lệ. Kế hoạch có mã chưa khớp CTĐT cần đối chiếu cấu hình, không tự ghép theo tên/đuôi D rồi kết luận nợ hoặc chậm tiến độ. Các kết quả hoàn thành dùng `completion-source-v2`; đánh giá tốt nghiệp `curriculum-gap-v4` giữ riêng kết quả rèn luyện toàn khóa được công nhận, không lấy trung bình các kỳ thay thế. Các đợt cũ được giữ để truy vết.

Nguồn học vụ gồm hồ sơ, lớp/khóa, CTĐT, đăng ký, điểm, tổng hợp theo kỳ, quyết định. Nguồn rèn luyện/hoạt động cần hợp đồng dữ liệu với đơn vị phụ trách theo S1/S5.

Dữ liệu học vụ vận hành được lấy từ API công bố trong Apidog bằng bước cập nhật trong [lib/sync](../apps/backend/lib/sync/sync-service.ts): nút **Cập nhật dữ liệu** ở trang Cài đặt hoặc `npm run db:sync` (xem trước; thêm `-- --apply` để ghi). Cập nhật chỉ thêm, sửa, gỡ dòng học vụ theo nguồn trong một giao dịch, giữ định danh và dữ liệu của hệ thống, lưu lịch sử thay đổi rồi tính lại kết quả bị ảnh hưởng. [sync-apidog-training-progress.ts](../apps/backend/scripts/sync-apidog-training-progress.ts) là bước không truncate: kiểm tra ngưỡng dữ liệu nguồn, chọn kỳ chính mới nhất có đăng ký làm kỳ hiện tại, dựng snapshot kế hoạch đã khóa từ CTĐT đã nhập và tạo run đăng ký/hoàn thành còn thiếu. `db:seed` chỉ tạo tài khoản và RBAC, không tạo sinh viên, CTĐT, điểm hay kết quả tiến độ mẫu.

Nhiều model có `sourcePayload`, `sourceMd5`, `gradeImportBatchId`; đợt tiến độ/hoàn thành có snapshot và hash. Đây là nền truy vết, chưa chứng minh đã lưu mọi lần sửa ở hệ thống nguồn.

Trạng thái rời lớp theo quyết định được lưu riêng trên `Student`: `leftClassDecisionId`, `leftClassFromYear`, `leftClassFromTerm`, `leftClassEffectiveAt`. Migration `20261011040000_student_class_departure` ràng buộc bốn trường đồng thời có/không có giá trị. [student-class-departure.ts](../apps/backend/lib/services/student-class-departure.ts) dùng cùng bộ nhận diện hiệu lực/kỳ quyết định với cảnh báo, giữ cờ lớp nguồn `sIsInClass`, đồng bộ sau thay đổi/nhập quyết định hoặc xác minh hiệu lực và ghi nhật ký `student.departure.sync`. Import Apidog gọi bước đồng bộ sau nhập nguồn; `db:check-student-departures` xem kế hoạch, `db:sync-student-departures` áp dụng độc lập, không nhập lại toàn bộ dữ liệu. Không suy chuyển đi từ quyết định tiếp nhận chuyển đến, nghỉ tạm thời, quyết định chưa ký hoặc đã hủy.

`student-monitoring-scope.ts` cung cấp phạm vi hiện tại theo thời điểm hiệu lực và phạm vi tính toán theo năm/kỳ. Các chức năng vận hành dùng phạm vi này; tính lại kỳ trước khi rời lớp vẫn có thể giữ sinh viên. Kết quả đã lưu không bị xóa; hồ sơ và chi tiết hỗ trợ lịch sử vẫn kiểm tra quyền/phạm vi như trước, ở chế độ chỉ đọc đối với sinh viên đã rời lớp. API thao tác hỗ trợ kiểm tra trạng thái ở backend, kể cả tài khoản quản trị. Trang hồ sơ có tag **Đã rời lớp**, mốc kỳ và giải thích; tiến độ cá nhân mặc định dừng ở kỳ chính trước kỳ rời lớp.

Đối chiếu cảnh báo có hai script riêng: [audit-warning-source-quality.cjs](../apps/backend/scripts/audit-warning-source-quality.cjs) chỉ đọc API, so sánh bảng điểm cá nhân/tổng hợp/quyết định và lưu snapshot tại `.tmp` cùng báo cáo rút gọn tại `docs/reports`; [repair-warning-source-quality.ts](../apps/backend/scripts/repair-warning-source-quality.ts) mặc định lập kế hoạch, `--apply` chỉ sửa trạng thái suy diễn của kết quả trống sau kiểm tra snapshot đầy đủ, độ mới, dữ liệu hiện tại và `updatedAt`. Script không chạy importer thay toàn bộ dữ liệu. Lần áp dụng lưu `AuditLog` có hash nguồn, thay đổi trước/sau và quan sát chất lượng theo kỳ. Loader chỉ trả vấn đề đúng sinh viên, chương trình và kỳ sau kiểm tra quyền ở API. Quan sát được đưa vào snapshot cảnh báo và hiển thị kèm thời điểm trong chi tiết sinh viên; chưa có scheduler đối chiếu tự động.

`sourceGradeStatus()` dùng chung ở importer và API điểm, giữ `unknown` cho kết quả trống, khác `pending`, `graded`, `special`; migration `20261011033000_unknown_source_grade_status` cho phép trạng thái này và ràng buộc không có điểm/kết quả đạt đi kèm. `sourceAcademicPeriod()` chỉ nhận năm học và kỳ tường minh, giữ bản ghi không xác định/mâu thuẫn kỳ trong dữ liệu chưa phân kỳ; không suy kỳ từ chỉ số `NamHoc`, `HocKy`, `_TermID`. Không lấy GPA bảng điểm lớp để lấp bảng điểm cá nhân lệch kỳ.

- Phân biệt `null`, chờ điểm, không tính điểm, thiếu kỳ và điểm 0. Không thay dữ liệu thiếu bằng “đạt”.
- Không cộng tín chỉ tích lũy nhiều lần do học lại cùng học phần. Giữ từng lần học và chọn bằng chứng theo mục đích tính.
- Đánh giá lịch sử phải giới hạn theo kỳ/cutoff; không dùng tổng hợp tích lũy mới nhất thay số liệu tại kỳ cũ.
- Dữ liệu dự báo cần phân biệt ngày phát sinh, ngày nguồn công bố và ngày nhập SEWS.
- CTĐT phải gắn khóa/phiên bản, nhóm tự chọn, học phần tương đương, thay thế và miễn trừ.
- Nhập lại phải có quy tắc cập nhật/trùng lặp xác định. Script thay thế dữ liệu vận hành riêng, không chạy trong build/test.

Staging, duyệt lô nhập đa nguồn, lịch sử thay đổi đầy đủ và đồng bộ định kỳ là phần cần phát triển.

## 6. Học vụ, tiến độ và hoàn thành

### 6.1 Căn cứ đào tạo

S3 phân biệt bắt buộc/tự chọn, học lại, điểm đạt/không đạt, ký hiệu thiếu kết quả và mục đích GPA. Điều 22–23 quy đổi A/B/C/D/F thành 4/3/2/1/0; GPA là trung bình theo trọng số tín chỉ. GPA xét học bổng và GPA xét học lực có cách chọn lần thi khác nhau. Backend chủ yếu dùng GPA tổng hợp nguồn, chưa phải bộ tính mọi loại GPA theo quy chế.

Điều 10 của S3 ghi tối thiểu 14 tín chỉ với học lực bình thường, 10 với học lực yếu, có ngoại lệ kỳ cuối/kỳ phụ; học lực yếu tối đa 14 tín chỉ. Đây là quy tắc có điều kiện trong văn bản nguồn, không phải ngưỡng chung cho mọi sinh viên.

Điều 16 mang tên **“Bị buộc thôi học”**. Không đổi nhãn các ngưỡng này thành cảnh báo sớm nội bộ hay tự động ban hành quyết định. Hai ngưỡng GPA hiện tại chưa thực hiện đầy đủ điều kiện năm đào tạo, chuỗi học kỳ và ngoại lệ trong điều này.

### 6.2 CTĐT K44

S4 mục 6, trang PDF 22–23 (trang in 21–22), ghi **150 tín chỉ không gồm GDTC và GDQP–AN**: 46 đại cương, 104 giáo dục chuyên nghiệp; theo tính chất là 104 bắt buộc, 46 tự chọn. GDTC 3 và GDQP–AN 8,5 tín chỉ ghi riêng trong ngoặc.

Không cộng toàn bộ danh sách tự chọn thành yêu cầu hoàn thành; cần nhóm, số tín chỉ phải chọn và phương án tốt nghiệp. Không áp dụng 150 cho CTĐT khác chỉ vì cùng ngành. Cần rà soát biểu diễn tín chỉ lẻ: trường tín chỉ học phần hiện dùng `Int`, còn nguồn có GDQP–AN 8,5 tín chỉ.

### 6.3 Đối chiếu đăng ký

`evaluateProgress()` trong [training-progress.ts](../apps/backend/lib/services/training-progress.ts) kiểm tra học phần bắt buộc, tự chọn chỉ định, ngưỡng tín chỉ tự chọn và thống kê học phần ngoài kế hoạch. Kết quả là `pass`, `fail`, `data_error`. Nhóm `choiceGroupCode` hiện yêu cầu chọn đúng một học phần; chưa hỗ trợ tổng quát “chọn N trong M”, chọn nhiều hơn một có thể không đạt.

Kế hoạch có phiên bản, clone, activate, lock, archive. Đợt tính lưu phiên bản kế hoạch, snapshot, hash và kết quả; thay đổi kế hoạch phải giữ ý nghĩa kết quả cũ.

Khi bootstrap từ Apidog, `MaCTDT`, `HocKy`, `YearStudy`, `TermID`, `BatBuoc`, mã học phần và tín chỉ được ánh xạ trực tiếp sang plan/course. Nguồn hiện chỉ phân loại bắt buộc/tự chọn nhưng không cung cấp ngưỡng tín chỉ hoặc nhóm chọn N trong M, vì vậy importer không tự suy diễn: `requiredElectiveCredits` giữ `0` cho đến khi có cấu hình được phê duyệt.

**Đủ đăng ký không đồng nghĩa đúng hạn.** Chưa có bộ dữ liệu chuẩn hóa gồm thời điểm từng lần đăng ký, hạn, rút/hủy hợp lệ và ngoại lệ. Chỉ số “đúng hạn” cần các dữ liệu này; đối chiếu hiện tại chỉ phản ánh đáp ứng kế hoạch tại lần chụp dữ liệu.

### 6.4 Tiến độ và hoàn thành

`evaluateCompletionPlan()` đối chiếu kế hoạch với bằng chứng đạt đến kỳ xét. `loadPassingEvidence()` hiện lấy `isPass=true`, `scoreStatus='graded'`, `notScore=false`, giữ một bằng chứng đạt theo học phần trong phạm vi thời gian.

| Trục | Trạng thái | Ý nghĩa |
| --- | --- | --- |
| Tiến độ đến kỳ xét | `on_track`, `behind_schedule`, `pending_result`, `no_due_plan`, `data_error` | Đáp ứng kế hoạch đến hạn, còn thiếu hoặc chờ dữ liệu |
| Hoàn thành CTĐT | `completed`, `incomplete`, `cannot_determine` | Đáp ứng yêu cầu đã mô hình hóa và đủ độ bao phủ kế hoạch |

Chế độ `forecast` có thể giả định học phần đang đăng ký, đủ điều kiện chờ kết quả, sẽ đạt. Hiển thị rõ giả định và tách khỏi `standard`. Đây là kịch bản hoàn thành học phần, chưa phải học máy hay dự đoán ngày tốt nghiệp.

`completed` không đồng nghĩa được công nhận tốt nghiệp. S3 Điều 27 còn yêu cầu GPA tích lũy từ 2,00, chứng chỉ, nhóm học phần, tình trạng kỷ luật/pháp lý; S4 dẫn chiếu quy định trường. Cần thêm điều kiện tốt nghiệp, chứng chỉ, miễn trừ và xác nhận có thẩm quyền trước khi kết luận đủ điều kiện xét tốt nghiệp.

### 6.5 Ánh xạ đặc tả Tiến độ đào tạo (S6)

S6 phù hợp với kiến trúc hiện tại về mục tiêu và nguyên tắc: kế hoạch có phiên bản, cấu hình đã khóa là bất biến, mỗi lần tính tạo run mới, kết quả cũ không bị ghi đè, dữ liệu thiếu phải được hiển thị riêng và kết luận hệ thống không thay thế quyết định tốt nghiệp.

Không tạo thêm bộ bảng `training_plan_snapshots`, `progress_runs` và `progress_run_students` song song với schema hiện tại. Trong triển khai hiện tại, ánh xạ như sau:

| Khái niệm S6 | Thành phần hiện tại | Quyết định tích hợp |
| --- | --- | --- |
| Snapshot kế hoạch | `TrainingProgressPlan`, `TrainingProgressPlanCourse` | Dùng lại; `locked` là snapshot bất biến, `version` phân biệt phiên bản |
| Run kiểm tra đăng ký | `TrainingProgressCalculationRun` và các bảng result | Dùng lại; bổ sung API danh sách run và giao diện lịch sử |
| Run hoàn thành | `TrainingProgressCompletionRun` và các bảng result | Dùng lại; giao diện đặt trong tab `Hoàn thành CTĐT` |
| Requirement tree | `TrainingProgressCompletionPlanResult` và `training_progress_completion_course_results` | Dùng lại để giải thích theo học kỳ lộ trình và học phần |
| Scope khóa/CTĐT/kỳ | ID trên plan/run cùng data-scope hiện có | Giữ kiểm tra quyền ở backend |
| Snapshot nguồn và checksum run | `sourceSnapshot`, `sourceSnapshotHash`, `sourceCapturedAt` | Giữ để truy vết dữ liệu tại thời điểm chạy |

S6 mô tả đích nghiệp vụ rộng hơn phần đã có. Các nội dung sau chưa được tuyên bố đã triển khai: trạng thái `READY/INVALID` và validate riêng trước khi khóa; bộ rule có nguồn/phiên bản; tiên quyết; giới hạn tín chỉ theo học lực; quyết định miễn, chuyển và tương đương; phân bổ tự chọn tổng quát không double count; tổng 150/104/46 theo phiên bản CTĐT; chứng chỉ GDTC, GDQP, ngoại ngữ; điều kiện kỷ luật, tài chính và rèn luyện. Các nội dung này chỉ được bổ sung khi có mô hình dữ liệu, nguồn chính thức, migration, API và test tương ứng. Giao diện hiện tại vì vậy dùng nhãn “đáp ứng kế hoạch” thay cho “hợp lệ theo quy chế”, và “đủ yêu cầu học phần” thay cho “đủ điều kiện tốt nghiệp”.

Trang `/training-progress` là bề mặt vận hành chính cho S6. Tab đăng ký hiển thị kế hoạch, kỳ vận hành, học kỳ lộ trình, version, trạng thái, số run, phiên bản hiện hành và chi tiết run. Tab hoàn thành cho phép preview phạm vi trước khi chạy, xem các đợt đánh giá, lọc kết quả sinh viên và mở cây yêu cầu. Màn hình quản trị học vụ vẫn chịu trách nhiệm tạo/chỉnh nội dung kế hoạch để không nhân đôi luồng cấu hình.

Mã/tên snapshot của học phần kế hoạch phải lấy từ danh mục theo đúng `courseId` khi tạo/sửa/sao chép; khóa kế hoạch kiểm tra lại sự nhất quán này. Sửa nhãn sai của cùng ID không tạo quan hệ tương đương giữa các ID khác nhau. Script `reconcile-plan-catalog.ts` mặc định chỉ đối chiếu; chế độ `--apply` chỉ tạo phiên bản thay thế khi cùng ID, mã danh mục, tín chỉ, loại yêu cầu và kỳ CTĐT đều được xác minh, giữ các phiên bản và kết quả cũ. Kết quả dẫn xuất bị ảnh hưởng cần tính lại theo phiên bản mới; không chỉnh điểm, GPA hoặc dữ liệu lượt học nguồn.

Tổng quan hồ sơ và xuất tiến độ chỉ đọc completion run `standard/completed/active`, ưu tiên kỳ đánh giá thay vì thời gian chạy lại; đợt `graduation_forecast` không thay kết luận tiến độ chuẩn. Dashboard đối chiếu học phần theo kỳ đã chọn: kỳ hiện tại dùng mốc trước kỳ, lịch sử dùng cuối kỳ và tách cache theo mốc; kỳ trước nhập học được loại theo thông tin khóa nguồn. `UNKNOWN` hiển thị riêng, không chuyển thành chậm. Chênh lệch tín chỉ so với kế hoạch học kỳ tách biệt với việc đáp ứng yêu cầu học phần/khối tự chọn; số âm không tự xác nhận nợ.

Theo phạm vi chức năng được chốt ngày 17/10/2026, Dự kiến tốt nghiệp `curriculum-gap-v5` loại `WHOLE_COURSE_TRAINING`: không đọc bản ghi rèn luyện học kỳ để xét, không đưa điểm/trạng thái rèn luyện vào API, UI hoặc file xuất, không dùng tiêu chí này để yêu cầu đối soát. Quy tắc cũ không thể tự kích hoạt lại tiêu chí đã loại. Khi xem đợt lịch sử, trạng thái và thống kê được chiếu lại từ những điều kiện còn áp dụng, có cùng phân quyền và bộ lọc lớp; snapshot gốc được giữ. Hồ sơ sinh viên và Cảnh báo học tập không bị thay đổi bởi việc loại tiêu chí này.

Từ đợt rà soát 18/10/2026, `curriculum-gap-v7` giữ điều kiện GDTC/GDQP chưa ghi nhận hoàn thành ở trạng thái `PENDING_CONFIRMATION` → `PENDING`, không biến thành đã đạt hoặc lỗi dữ liệu. Kết quả học phần dùng `IsPass` và cờ chờ điểm nguồn kể cả khi ô điểm số trống. Cảnh báo `academic-warning-qd600-article18-and-progress-v24` dùng bằng chứng kỳ học trước trong cùng CTĐT để xác định học kỳ tiếp theo; nghỉ được chấp thuận/ngoài phạm vi kỳ xét trả `NOT_APPLICABLE` trong báo cáo. Các phiên bản lịch sử và dữ liệu nguồn được giữ nguyên; xem [báo cáo đối chiếu](reports/system-data-integrity-2026-10-18.md).

### 6.6 Dự kiến sinh viên tốt nghiệp (S7)

Trang `/graduation-forecast` không còn đọc trực tiếp lịch sử `TrainingProgressCompletionRun`. Mỗi lần vận hành tạo `GraduationEvaluation` riêng và liên kết một completion run ở chế độ `graduation_forecast` để sử dụng tầng hoàn thành CTĐT. `GraduationEvaluationStudent` lưu kết luận đã chụp; `GraduationEvaluationDetail` lưu kết quả từng điều kiện; `GraduationRule` giữ mã, toán tử, giá trị, phiên bản và văn bản nguồn. `StudentGraduationRequirement` là điểm tích hợp nguồn xác minh GDTC, GDQP, ngoại ngữ, kỷ luật, pháp lý và rèn luyện toàn khóa.

Kết luận dùng năm trạng thái loại trừ nhau: `EXPECTED_ELIGIBLE`, `PENDING_GRADE`, `PENDING_REQUIREMENT`, `NOT_ELIGIBLE`, `MANUAL_REVIEW`. Thứ tự ưu tiên bảo thủ là thiếu dữ liệu quan trọng, điều kiện xác định không đạt, chờ điểm, chờ điều kiện, rồi mới đủ dự kiến. Vì Apidog hiện chưa cung cấp đầy đủ các nguồn xác minh ngoài học tập, hệ thống ghi `NOT_AVAILABLE` và đưa sinh viên vào `MANUAL_REVIEW`; không seed, không mặc định đạt và không suy diễn từ việc không có quyết định.

API chính gồm `POST /graduation-evaluations/preview`, `POST /graduation-evaluations`, danh sách/chi tiết phiên, danh sách/chi tiết sinh viên và xuất XLSX/PDF. Quyền tách thành `graduation.read`, `graduation.evaluate`, `graduation.export`; phạm vi dữ liệu dùng cùng cơ chế khóa, chương trình, kỳ và lớp được phân công. Mọi lần tạo và xuất đều ghi audit log.

Các trị số 150/104/46, nhóm A6/A7/B2/B3 và mã 20CT4201/20CT4202 chỉ được áp dụng khi rule được cấu hình đúng CTĐT CNTT K44 theo S4. Với CTĐT khác, tầng học phần dựa trên kế hoạch đã khóa và không lấy thông số K44 làm mặc định.

## 7. Bộ máy cảnh báo hiện tại

Đây là bộ máy quy tắc nghiệp vụ, không phải mô hình AI hay dự báo xác suất.

### 7.1 Tín hiệu chốt điểm và điều kiện kích hoạt

`AcademicTerm.gradesFinalizedAt` là tín hiệu có thẩm quyền cho biết điểm của một học kỳ đã được chốt. Kỳ chính chỉ đủ điều kiện đánh giá tự động khi trường này có giá trị; GPA hoặc độ phủ dữ liệu không được dùng để suy đoán trạng thái chốt điểm. Kỳ hè (`sIsSummer = true`) luôn nằm ngoài luồng cảnh báo sớm học vụ bình thường.

Người có quyền `academic_term.manage` có thể dùng thao tác **Xác nhận đã chốt điểm học kỳ** tại quản lý đào tạo. Ngoài ra, khi báo cáo chưa có kết quả, `faculty_manager` có quyền `academic_warning.calculate` được chọn một kỳ chính và phải xác nhận rõ điểm đã chốt trước khi khởi tạo đánh giá trong phạm vi khoa. API dùng cùng `AcademicWarningAutomationService`, ghi thời điểm chốt và audit `academic_term.grades_finalize`; không tự chọn hoặc suy đoán kỳ đã chốt. Gọi lại cùng thao tác không đổi thời điểm đã lưu và chỉ thử lại những phạm vi chưa hoàn tất hoặc đã thất bại.

Khi có tích hợp với hệ thống đào tạo nguồn, tích hợp đó phải thiết lập cùng tín hiệu `gradesFinalizedAt` và gọi cùng `AcademicWarningAutomationService`; không xây thêm một điều kiện kích hoạt dựa trên GPA hay một bộ máy đánh giá song song.

### 7.2 Điều phối QĐ600 và đợt đánh giá

Chính sách theo dõi nội bộ nằm trong `advisory.earlyWarning` của chính sách QĐ600. API `/academic-warnings/policies/early-warning` và các lượt đánh giá cùng chọn phiên bản QĐ600 hợp lệ mới nhất ở trạng thái `draft`. Lưu cấu hình tạo phiên bản mới, giữ nguyên ngưỡng quy chế, phạm vi khóa và kết quả đã lưu; kiểm tra phiên bản gốc trong khóa giao dịch để tránh ghi đè cấu hình cập nhật đồng thời. Đối soát tự động giữ kết quả hoàn tất của engine hiện tại dù cấu hình đã đổi; chạy lại chủ động mới áp dụng phiên bản mới cho kỳ cũ.

Các ngưỡng nội bộ hiện có vẫn là nợ 13 / 19 TC, chậm tiến độ 4 / 12 TC và khoảng GPA tích lũy 0,2. Tín hiệu GPA thấp/suy giảm, tỷ lệ không đạt, không đạt nhiều lần và rèn luyện thấp/suy giảm mặc định tắt. Xu hướng dùng đúng kỳ chính liền trước đã chốt; dữ liệu tương lai không tham gia. Không đạt nhiều lần chỉ xét học phần còn nợ đã xác minh. Rèn luyện chỉ dùng trạng thái công nhận được cấu hình rõ; thiếu nguồn thì tiêu chí là `NOT_EVALUATED`, không tự gán giá trị 0.

`GET /academic-warnings/students/{studentId}/monitoring` đọc dữ liệu kỳ hiện tại sau kiểm tra quyền và phạm vi sinh viên. Chưa ghi nhận đăng ký, chưa có quyết định nghỉ hợp lệ thì ưu tiên xác minh, không kết luận vi phạm khi chưa biết thời hạn đăng ký. Có đăng ký thì chỉ trả tín hiệu nội bộ tham khảo, không coi môn chưa có kết quả là không đạt và không coi việc chưa có bảng tổng hợp giữa kỳ là thiếu kết quả kỳ đã chốt. Preview không chốt điểm hoặc ghi run/hồ sơ hỗ trợ. Báo cáo và chi tiết cảnh báo hiển thị riêng mức nội bộ, đối chiếu QĐ600 và độ đầy đủ dữ liệu.

Engine v16 mở rộng phạm vi kỳ đã chốt sang toàn bộ sinh viên active thuộc khóa/CTĐT cấu hình, không yêu cầu bảng tổng hợp để đưa vào run; đồng thời loại theo mốc rời lớp từ quyết định. Thiếu tổng hợp đúng chương trình kích hoạt `EARLY_MISSING_TERM_DATA` với mức `HIGH_RISK`, kể cả độ phủ QĐ600 `INSUFFICIENT`; chưa ghi nhận đăng ký có bằng chứng `UNVERIFIED`, khác với bảng tổng hợp 0 tín chỉ (`CONFIRMED_ZERO`). Các tín hiệu này là `OPERATIONAL`, không tự kết luận cảnh báo/buộc thôi học. Kỳ trước năm nhập học được ghi rõ trong tên khóa nguồn được loại, không suy năm từ mã Kxx. Bộ máy phân biệt kết quả trống/chờ điểm trong lịch sử học thuật, không để GDTC/GDQP chưa rõ làm thiếu nợ/tiến độ học thuật, và không dùng SHCD 0 tín chỉ để xác nhận đăng ký học thuật. Ngưỡng phân mức nội bộ được giữ nguyên.

`academic-standing-rules.ts` đối chiếu quyết định đã ký theo đúng nhãn hoặc xác minh tường minh: nghỉ hợp lệ đóng băng việc đánh giá từ kỳ bắt đầu đến kỳ quyết định tiếp nhận học lại có hiệu lực; thôi học/chuyển đi loại khỏi phạm vi. Mốc kết thúc nghỉ ghi trong nguồn không tự khôi phục theo dõi. Kỳ hiệu lực tường minh trong sFullText được ưu tiên hơn kỳ ghi nhận nguồn; chỉ khi không có kỳ tường minh mới dùng kỳ ghi nhận làm mốc bắt đầu. Tiếp nhận chuyển trường đến không phải rời chương trình. Nội dung bắt đầu bằng tên quyết định cảnh báo học vụ được nhận diện ngay cả khi nhãn loại là Quyết định khác; các nhắc đến cảnh báo trong nội dung khác không được dùng. Bản ghi có chỉ dấu xóa/hủy/thu hồi tại đầu nội dung bị bỏ qua và không thể lưu xác minh. Kỳ cảnh báo và kỳ cứu xét trong cùng văn bản được tách riêng. Quyết định có thể ký sau khi kết thúc kỳ; hiệu lực được đối chiếu theo kỳ văn bản, không từ chối chỉ vì ngày ký sau ngày kết thúc học. Đăng ký phát sinh không thay thế quyết định tiếp nhận học lại; dữ liệu nguồn vẫn được giữ để đối chiếu. Lịch sử cảnh báo chính thức đếm một kỳ một lần, không dùng cờ import rộng hoặc lượt chạy nội bộ. QĐ600 Điều 18 khoản 2(a) nêu quá 2 lần liên tiếp; TB1270 nêu từ 2 kỳ cho K45–K48 chính quy, HKII 2024–2025. Từ 2 kỳ được ưu tiên hỗ trợ nội bộ ở mọi kỳ; không tự mở rộng hiệu lực TB1270. Cứu xét được rà soát riêng. Từ engine v18, thời gian đào tạo tối đa không còn thuộc bộ tiêu chí cảnh báo, kể cả khi có hạn đã xác minh; dữ liệu quyết định nguồn vẫn được giữ.

`GET/POST /academic-warnings/students/{studentId}/standing` dùng `academic_warning.read` / `academic_warning.action.update` và phạm vi sinh viên. POST chỉ lưu metadata `academicStandingReview` của quyết định đã có số, ngày ký, giữ payload gốc, kiểm tra cập nhật đồng thời và ghi audit. Nghỉ học phải xác minh đủ khoảng kỳ bao phủ. Không tạo hoặc phê duyệt quyết định của Trường. Snapshot run v6 chứa nguồn đăng ký/quyết định và số sinh viên được loại. Chạy lại chủ động đọc nguồn mới; hash nguồn thay đổi tạo run mới, không sửa run đã hoàn tất. Đối chiếu bằng chứng phát hiện cả thay đổi hiệu lực quyết định. Hồ sơ hỗ trợ cũ giữ lịch sử và được cán bộ hoàn tất theo quy trình.

[academic-warning-automation.ts](../apps/backend/lib/services/academic-warning-automation.ts) là lớp điều phối mỏng. Lớp này tìm chính sách QĐ600 Điều 18, lấy danh sách UUID khóa học từ `regulatory.applicableCohortIds`, rồi tự suy ra các cặp khóa–CTĐT có sinh viên thực tế. Cặp khóa–CTĐT còn phải tồn tại trong `TrainingProgressPlan`, là quan hệ CTĐT đã cấu hình cho khóa; cặp không phù hợp bị từ chối trước khi tạo run. Mã khóa như K46–K49 không được phân tích hoặc suy luận tại thời điểm chạy, và người dùng không phải chọn khóa hay CTĐT.

Mỗi cặp phạm vi được chuyển cho [academic-warnings.ts](../apps/backend/lib/services/academic-warnings.ts) để dùng lại `AcademicWarningRun`, bộ đánh giá QĐ600 hiện có, snapshot đầu vào và hash SHA-256. Phiên bản hiện tại là **đánh giá một phần Điều 18**: giữ nguyên các tiêu chí, ngưỡng, bằng chứng và các khả năng chưa hỗ trợ đã khai báo trong chính sách; không diễn giải thành đánh giá đầy đủ toàn bộ QĐ600.

Đợt `OFFICIAL` đã `completed` không bị ghi đè và đợt đang `running` không được tạo trùng. Đợt `failed` hoặc phạm vi chưa có kết quả có thể chạy lại an toàn. Khóa giao dịch theo kỳ–khóa–CTĐT bảo vệ thao tác đồng thời khỏi tạo hai đợt chính thức.

Kết quả từng sinh viên có đúng một trạng thái nghiệp vụ: `NORMAL`, `MONITORING`, `HIGH_RISK`, `VERIFY_REQUIRED` hoặc `INSUFFICIENT_DATA`. Các trạng thái này cùng lý do và nguồn bằng chứng được lưu trong `AcademicWarningStudentResult`; báo cáo không tính lại quy tắc từ GPA. Mục tiêu vận hành là phát hiện sớm trường hợp đang tiến gần hoặc cần xác minh đã chạm các ngưỡng tại khoản 1 Điều 18 để Khoa và Cố vấn học tập can thiệp trước khi phát sinh cảnh báo chính thức; hệ thống không tự ban hành quyết định cảnh báo hoặc buộc thôi học.

### 7.3 Báo cáo, phạm vi dữ liệu và can thiệp

Giao diện cảnh báo hồ sơ và drawer dùng cùng `StudentWarningWorkspace`, chỉ hiển thị kết quả kỳ chính đã xét. Hai khối theo dõi kỳ hiện tại và đối chiếu đăng ký/quyết định riêng đã được gỡ; không còn phát sinh lời gọi API của hai khối khi mở chi tiết. Hiệu lực quyết định vẫn được dùng ở backend để xác định phạm vi sinh viên theo kỳ. Engine v18 bỏ `ACADEMIC_STUDY_DURATION_REVIEW` khỏi tính toán và tạo kết quả mới; frontend cũng lọc tiêu chí này trong định dạng kết quả cũ để không hiển thị hoặc tính vào số tiêu chí thiếu dữ liệu.

`StudentStudySuspension` lưu từng khoảng nghỉ được suy từ quyết định và quyết định học lại, không sửa cờ lớp nguồn. [student-study-suspension.ts](../apps/backend/lib/services/student-study-suspension.ts) đồng bộ có khóa giao dịch, nhật ký `student.study_suspension.sync` và hỗ trợ chạy lại không thay đổi dữ liệu. Quyết định bị hủy làm khoảng suy ra chuyển sang `isRevoked`, vẫn giữ bản ghi. Import, xác minh quyết định và thay đổi lịch học đều đồng bộ lại. Hai migration `20261011050000_student_study_suspension` và `20261011051000_suspension_calendar_activation` lưu khoảng và trạng thái kích hoạt theo kỳ hiện tại; ngày ký của quyết định cho kỳ tương lai không đủ mở lại hồ sơ sớm khi lịch nguồn thiếu ngày bắt đầu.

`classMembershipWhere` giữ người đang nghỉ trong danh sách lớp. `monitoredStudentWhere`, `studentMonitoringSql` và phạm vi kết quả đã lưu loại người nghỉ khỏi tính toán/thống kê vận hành theo đúng kỳ, nhưng giữ khả năng tra cứu kỳ trước nghỉ. Báo cáo cảnh báo dùng phạm vi lớp để giải thích nhóm không phân mức; kiểm tra khoảng nghỉ hiện tại trước cả kết quả và snapshot cũ. Tiến độ và dashboard cá nhân giới hạn mốc ở kỳ chính trước nghỉ, hiển thị dữ liệu lịch sử; giao diện không trình bày các kỳ tiếp theo thành thiếu đăng ký. Hồ sơ can thiệp giữ trạng thái và nhật ký, chuyển chỉ đọc; API chặn hỗ trợ mới bằng `409 STUDENT_STUDY_SUSPENDED`. Hàng đợi và quá hạn loại hồ sơ đang nghỉ. Engine cảnh báo `v17` áp dụng khoảng nghỉ này; ngưỡng phân mức không đổi.

[reports.ts](../apps/backend/lib/services/reports.ts) chỉ tổng hợp kết quả đã lưu của đợt `OFFICIAL` hoàn tất. Bộ lọc báo cáo không cung cấp học kỳ hè. Nếu chưa có đợt hoàn tất, giao diện giữ trạng thái rõ ràng “Chưa có đợt đánh giá cảnh báo học tập nào được hoàn tất”, không tạo kết quả giả từ danh sách sinh viên.

Cán bộ khoa xem kết quả toàn khoa theo các CTĐT thuộc khoa. Cố vấn học tập chỉ xem sinh viên trong các lớp đang được phân công và không có quyền chạy đánh giá. Khi chưa có run, thao tác **Khởi tạo đánh giá** yêu cầu chọn kỳ chính và xác nhận chốt điểm; sau khi đã có run, thao tác đổi thành **Chạy lại đánh giá**. Cả hai chỉ dành cho người có quyền `academic_warning.calculate`, và hệ thống tự xác định phạm vi nội bộ.

Sau khi một đợt chính thức hoàn tất, quy trình can thiệp tạo hoặc cập nhật hồ sơ cho `MONITORING`, `HIGH_RISK` và `VERIFY_REQUIRED`. Trạng thái hồ sơ hỗ trợ vẫn độc lập với trạng thái cảnh báo học vụ; hoàn tất hỗ trợ không tự xóa kết quả cảnh báo đã lưu.

Liên kết kết quả hiện hành của hồ sơ được cập nhật theo thứ tự học kỳ, rồi theo thời điểm hoàn tất run trong cùng kỳ. Chạy lại một kỳ cũ không được chuyển hồ sơ đang mở về kỳ cũ, ghi đè mức nguy cơ của kỳ mới hoặc tạo đợt mới sau khi hồ sơ của kỳ sau đã hoàn tất. Khi sửa liên kết bị lùi kỳ, kết quả kỳ mới được ưu tiên dù run kỳ cũ đã được tính lại gần đây hơn. Thống kê can thiệp theo kỳ đếm hồ sơ dựa trên liên kết này; số hồ sơ có thể lớn hơn số sinh viên vì giữ cả các đợt đã hoàn tất.

## 8. Rèn luyện và dữ liệu hoạt động ngoài phạm vi

S5 dùng thang 100 với năm mặt: học tập 20; nội quy 25; hoạt động chính trị/xã hội/văn hóa/thể thao 20; ý thức công dân/cộng đồng 25; cán bộ/tổ chức/thành tích đặc biệt 10. Điều 6 có cộng điểm; không thể tái dựng điểm chính thức chỉ từ số lượt hoạt động.

Điều 7 phân loại 90–100 xuất sắc, 80–89 tốt, 65–79 khá, 50–64 trung bình, 35–49 yếu, dưới 35 kém. Điều 8 có giới hạn theo kỷ luật và trường hợp đặc biệt. Với điểm thập phân, giữ giá trị nguồn và xác nhận quy tắc làm tròn trước khi phân loại.

Điều 9 quy định sinh viên/lớp, GVCN, hội đồng khoa, hội đồng trường và quyết định Hiệu trưởng; có công bố để sinh viên phản hồi trước quyết định chính thức. Điều 10–11 quy định kỳ/năm/toàn khóa; nội dung kỳ hè dùng cho kỳ chính tiếp theo. Cần giữ kỳ phát sinh và kỳ tính điểm.

`StudentConductRecord` có `studentScore`, `classScore`, `departmentScore`, `lastScore`, `statusId`, payload nguồn. Chưa có ánh xạ được xác nhận từ `statusId` sang phê duyệt; không mặc định `lastScore` đã được công nhận. Ưu tiên tiếp nhận kết quả từ đơn vị phụ trách. Nếu xây quy trình tự đánh giá đầy đủ, cần tiêu chí phiên bản, điểm thành phần, minh chứng, phê duyệt, khiếu nại và quyết định; đây là thiết kế mới.

Không có nguồn dữ liệu hoạt động đủ tin cậy để xác định sinh viên có tham gia hay không. Vì vậy hệ thống không hiển thị tỷ lệ tham gia, không cung cấp API nhập thủ công và không dùng dữ liệu này trong cảnh báo. Các bảng `Activity` và `ActivityParticipation` đã từng được tạo được giữ lại để bảo toàn lịch sử, nhưng không còn được giao diện hoặc dịch vụ nghiệp vụ sử dụng.

Không tự cộng trọng số hoạt động vào điểm rèn luyện vì có nguy cơ tính trùng thông tin đã nằm trong kết quả rèn luyện chính thức.

### 8.1 Quy tắc học kỳ hè

Kỳ hè là kỳ phụ có dữ liệu vận hành riêng. Hệ thống xác định bản chất kỳ bằng `AcademicTerm.sIsSummer`, không suy luận từ mã `HK03`. Quan hệ kỳ chính trước và sau được suy ra từ ngày bắt đầu đã cấu hình, với năm học và `sTermOrder` làm thứ tự dự phòng. API kỳ trả `previousMainTermId` và `nextMainTermId` để các màn hình không hard-code HK1 hoặc HK2.

| Mã | Quy tắc triển khai |
| --- | --- |
| R1 | Dữ liệu kỳ hè lưu riêng và giữ `sIsSummer = true`; không trộn hoặc xóa bản ghi nguồn. |
| R2 | Kết quả học tập hè thuộc kỳ chính ngay trước khi xếp hạng. Hệ thống chỉ hiển thị quan hệ và trạng thái nguồn; chưa tự cộng GPA khi chưa xác nhận Portal đã gộp hay chưa. |
| R3 | Nội dung rèn luyện hè hướng tới kỳ chính tiếp theo. Điểm nguồn hè không được phân loại thành kết quả chính thức riêng. |
| R4 | Kỳ hè hoàn toàn nằm ngoài luồng Cảnh báo sớm học vụ bình thường; không thể tạo run `OFFICIAL`, không được kích hoạt khi chốt điểm và không có thao tác chạy từ giao diện. |
| R5 | Không tạo `TrainingProgressPlan` cho kỳ hè. Completion reconciliation có thể chạy tại cutoff hè và dùng học phần đạt trong hè làm bằng chứng cho milestone gốc. |
| R6 | Báo cáo cảnh báo chỉ đọc kết quả đã lưu của kỳ chính có run `OFFICIAL` hoàn tất. |
| R7 | Bộ lọc Cảnh báo sớm học vụ không hiển thị hoặc chấp nhận kỳ hè. |
| R8 | GPA hè thô là điểm mô tả tách biệt; đường xu hướng chính chỉ nối các kỳ chính. |
| R9 | Kỳ hè có thể là `isCurrent` cho vận hành, nhưng `getCurrentAcademicContext()` trả thêm `defaultReportingTerm` là kỳ chính. |
| R10 | Liên kết kỳ dựa trên ID và thời gian cấu hình, không dựa riêng vào mã kỳ. |

`SUMMER_MONITORING` và `LEGACY_SUMMER` chỉ được giữ trong mô hình dữ liệu để tương thích lịch sử; chúng không thuộc luồng vận hành Cảnh báo sớm học vụ hiện tại và không được giao diện mới tạo hoặc báo cáo như kết quả chính thức.

## 9. Kiến trúc học máy đề xuất — hoãn sau báo cáo đồ án

Phần này đáp ứng S2 mục 11–12; repository chưa triển khai các thành phần sau.

### 9.1 Bài toán

Đơn vị quan sát là **sinh viên–chương trình–học kỳ**. Tại cutoff `t`, ước lượng nguy cơ có cảnh báo học vụ kỳ `t+1`. Xác nhận nhãn là quyết định cảnh báo thực tế hay thỏa bộ tiêu chí được duyệt; không trộn hai cách tạo nhãn.

Đặc trưng ứng viên: GPA/xu hướng, tín chỉ đăng ký/tích lũy, học phần chưa đạt, học lại, thiếu so kế hoạch, tiền sử cảnh báo, rèn luyện/hoạt động nếu đủ tin cậy. Lưu phiên bản, thời điểm khả dụng và nguồn.

Không dùng điểm công bố sau cutoff, quyết định kỳ mục tiêu hoặc tổng hợp tích lũy mới nhất cho mẫu lịch sử. Nếu chỉ có bản cuối, không tái dựng được thời điểm khả dụng, phải ghi giới hạn thực nghiệm. Không công bố độ chính xác chưa đo.

### 9.2 Pipeline

```mermaid
flowchart LR
    D[(Dữ liệu SEWS)] --> X[Snapshot tại cutoff]
    X --> F[Chuẩn hóa và tạo đặc trưng]
    F --> T[Huấn luyện và kiểm định thời gian]
    T --> M[Phiên bản mô hình được chọn]
    F --> I[Suy luận theo đợt]
    M --> I
    I --> R[(Dự báo và giải thích)]
    R --> B[Backend API]
    B --> U[Dashboard dự báo và hỗ trợ]
```

Pipeline chạy ngoài vòng đời HTTP Next.js. Python là lựa chọn đề xuất cho thử nghiệm, chưa bắt buộc FastAPI/Redis/cụm worker. Có thể bắt đầu bằng batch và nhập kết quả kiểm chứng; thêm worker/hàng đợi khi thời gian xử lý, lịch chạy yêu cầu.

Logistic Regression, Decision Tree, Random Forest, SVM được S2 nêu trong tổng quan là ứng viên so sánh, chưa có mô hình thắng chọn trước. So với baseline đơn giản và bộ quy tắc trên cùng cutoff/kỳ mục tiêu.

Chia train/validation/test theo thời gian; kiểm soát một sinh viên xuất hiện nhiều kỳ và đánh giá sang khóa mới. Fit tiền xử lý, xử lý mất cân bằng chỉ trên train. S2 yêu cầu Precision, Recall, F1, ma trận nhầm lẫn; đề xuất thêm PR-AUC, chất lượng xác suất và kết quả theo khóa khi đủ dữ liệu. Chọn ngưỡng trên validation theo năng lực hỗ trợ, không tối ưu trên test.

### 9.3 Dữ liệu dự báo đề xuất

| Thực thể | Nội dung |
| --- | --- |
| `ResearchDataset` / `FeatureSnapshot` | Phiên bản, cutoff, đặc trưng, nhãn, nguồn, hash, cách chia tập |
| `ModelVersion` | Thuật toán, artifact, tiền xử lý, dữ liệu huấn luyện, chỉ số, trạng thái |
| `PredictionRun` | Mô hình, cutoff, kỳ mục tiêu, phạm vi, thời gian, lỗi |
| `StudentRiskPrediction` | Sinh viên/chương trình, xác suất hoặc điểm, mức nguy cơ, dữ liệu thiếu, giải thích |

Chỉ gọi đầu ra là xác suất khi mô hình/kiểm định hỗ trợ diễn giải đó. Đóng góp của đặc trưng không chứng minh nhân quả. UI hiển thị dự báo riêng với mô hình, kỳ mục tiêu, thời điểm dữ liệu; không ghi đè `AcademicWarningStudentResult` hay tạo `StudentDecision` từ dự báo.

## 10. Hỗ trợ và báo cáo

`WarningAction` lưu sinh viên, run tùy chọn, loại hành động, ghi chú, ID/tên người thao tác, người phụ trách, hạn xử lý, thời điểm hoàn tất, lịch sử trạng thái và thời gian cập nhật. API có GET/POST/PATCH/PUT; bản ghi mới mặc định `OPEN`. Backend kiểm soát `OPEN → IN_PROGRESS → RESOLVED`, chuyển cấp và mở lại, dùng optimistic concurrency và ghi audit. Trạng thái `RESOLVED` chỉ xác nhận hoàn tất hồ sơ hỗ trợ, không xác nhận sinh viên hết nguy cơ.

Đề xuất hồ sơ gắn sinh viên/giai đoạn, người phụ trách, lý do, thời hạn, kết quả, lịch sử trạng thái. Luồng có thể `OPEN → IN_PROGRESS → RESOLVED`, thêm `ESCALATED` và mở lại; cần thống nhất điều kiện rồi kiểm soát ở backend. Lưu ID người thực hiện bên cạnh tên.

Dashboard tách số sinh viên, nguyên nhân, quyết định và hành động. Một người nhiều lý do chỉ tính một lần trong tổng cảnh báo. Chỉ số theo run dùng cùng `runId`; dữ liệu mới nhất có nhãn thời điểm. Báo cáo kèm kỳ, khóa/CTĐT, chính sách/mô hình, scope và số thiếu dữ liệu.

Tỷ lệ giải quyết dùng mẫu số hồ sơ thuộc kỳ/phạm vi, không lấy số ghi chú `RESOLVED` chia số lý do. `ExportService` tạo workbook XLSX bằng ExcelJS cho cảnh báo, tiến độ CTĐT, rèn luyện và nhật ký hỗ trợ; PDFKit cùng Noto Sans tạo báo cáo cảnh báo tổng hợp và hồ sơ sinh viên tiếng Việt. File được trả từ `GET /reports/export`, luôn áp dụng data scope và ghi audit `report.export`. Frontend không còn ghép CSV giả Excel.

Trang hồ sơ sinh viên ghép lịch sử cảnh báo, quyết định và hành động hỗ trợ thành một timeline theo thời điểm. PDF hồ sơ lấy dữ liệu trực tiếp ở backend gồm thông tin cá nhân, GPA/tín chỉ, rèn luyện, tiến độ CTĐT, cảnh báo, quyết định và nhật ký hỗ trợ.

## 11. API và phân quyền

Base path `/api/v1`; [api-operations.json](../apps/backend/tests/fixtures/api-operations.json) lưu phương thức/đường dẫn để kiểm tra với route thực tế.

| Nhóm đường dẫn | Trách nhiệm |
| --- | --- |
| `/auth/*`, `/healthz` | Phiên, sức khỏe |
| `/students`, `/classes`, `/cohorts`, `/academic-years` | Hồ sơ, tổ chức đào tạo |
| `/courses`, `/training-programs`, `/academic-context` | CTĐT, học phần, ngữ cảnh |
| `/grades/import`, `/students/{id}/grades`, `/students/{id}/registrations` | Điểm, đăng ký |
| `/students/{id}/decisions`, `/decision-types`, `/decisions/import` | Quyết định nguồn |
| `/students/{id}/fee-policies`, `/fee-policy-types`, `/fee-policies/import` | Chính sách học phí |
| `/training-progress/plans`, `/training-progress/runs` | Kế hoạch, đăng ký |
| `/training-progress/completion/runs`, `/training-progress/completion-runs` | Hai nhóm đường dẫn hoàn thành đang có; giữ hợp đồng khi thay đổi |
| `/academic-warnings/policies`, `/academic-warnings/runs`, `/academic-warnings/actions` | Chính sách, cảnh báo, nhật ký và chuyển trạng thái hỗ trợ |
| `/dashboard/summary`, `/students/{id}/dashboard`, `/reports/academic-warnings` | Dashboard, báo cáo đọc |
| `/reports/export` | Xuất XLSX/PDF theo scope; quyền `report.export`; ghi audit |
| `/rbac/*` | Tài khoản, role, permission, phân công |

Thành công trả payload trực tiếp qua `jsonResponse`; lỗi có `error.code`, `error.message`, có thể thêm request ID ở proxy. Không có envelope chung `{ success, data }`. Helper phân trang mặc định 20, tối đa 100, nhận `pageSize`/`page_size`; không phải mọi route dùng helper. API rèn luyện và xuất báo cáo đã có; phê duyệt rèn luyện tại hệ thống và ML chưa nằm trong phiên bản này. Endpoint mới phải cập nhật fixture/test.

Backend kiểm tra permission theo hành động, scope theo dữ liệu. Scope có `system`, `all_students`, `faculty`, `assigned_classes`; role `admin` xử lý đặc biệt. Role lưu động trong database, không cố định theo chức danh.

`ClassAdvisorAssignment` gắn người dùng/lớp/kỳ. [data-scope.ts](../apps/backend/lib/auth/data-scope.ts) giới hạn sinh viên, kế hoạch, run, kết quả. Hồ sơ tra phân công active, run thêm ngữ cảnh kỳ; cần rà soát khác biệt khi thiết kế quyền lịch sử. Kiểm tra đọc/xuất ở backend kể cả truy cập trực tiếp ID. API đọc dùng `academic_warning.read`; tạo/cập nhật hồ sơ hỗ trợ dùng riêng `academic_warning.action.create` và `academic_warning.action.update`, đồng thời giữ kiểm tra scope sinh viên/run.

Access/refresh token dùng HttpOnly cookie, `SameSite=Lax`, `Secure` production, thời hạn cookie 15 phút/30 ngày. Backend kiểm tra Origin ghi qua `ALLOWED_ORIGINS`, giới hạn thử đăng nhập, request ID. Chỉ backend giữ `JWT_SECRET`, `DATABASE_URL`.

Dữ liệu nghiên cứu dùng định danh thay thế, giảm thông tin nhận diện, giới hạn truy cập. Không đưa ghi chú tư vấn/điểm/hồ sơ vào log công khai hoặc tập chia sẻ. `AuditLog` được ghi cho xuất báo cáo, tạo/cập nhật hồ sơ hỗ trợ, thay đổi role/quyền/phân công cố vấn và các route xóa dữ liệu. Audit lưu người thao tác, resource, request ID và chi tiết không chứa mật khẩu.

## 12. Vận hành và kiểm chứng

Theo [README](../README.md), cần Node.js từ 20.9, npm, PostgreSQL. Hai ứng dụng build/chạy độc lập, mặc định 3000/3001. Frontend dùng `BACKEND_URL`; backend dùng `DATABASE_URL`, `JWT_SECRET`, `ALLOWED_ORIGINS`; production cần HTTPS.

Áp dụng migration theo [MIGRATIONS.md](../apps/backend/prisma/MIGRATIONS.md). Database có baseline phải đối chiếu/đánh dấu lịch sử đúng, không chạy lại SQL tạo bảng lên dữ liệu hiện có. Chạy `npm run db:seed` để tạo tài khoản khởi tạo, RBAC, policy và dữ liệu demo; mật khẩu phải được ghi đè qua biến môi trường khi triển khai thật. Sao lưu và kiểm thử phục hồi thuộc quy trình triển khai.

Đợt tính chạy qua API/service; `running/completed/failed` không đồng nghĩa có worker nền. Khi dữ liệu lớn, đề xuất job xử lý dài, API tạo run/đọc trạng thái, retry và idempotency trước khi đặt lịch tự động.

Lệnh root: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`; `npm run test:smoke` cần hai server và database. Test hiện gồm hợp đồng API, auth/cookie/Origin, logic quyền, nhập điểm, đăng ký, hoàn thành, cảnh báo, rèn luyện, state machine hỗ trợ và chữ ký file XLSX/PDF. Test SWE OpenAPI ngoài có thể skip khi thiếu file.

| Nhóm | Trường hợp cần kiểm chứng bổ sung |
| --- | --- |
| Dữ liệu | Nhập lặp, trùng mã, thiếu kỳ, sai số, hai chương trình, đến muộn |
| Điểm/CTĐT | Học lại, chờ điểm, không tính GPA, tự chọn thay thế, tín chỉ ngoài tổng, phiên bản khác |
| Tiến độ | Đăng ký nhưng chưa đạt, chưa đến hạn, pending, thiếu bao phủ, forecast khác standard |
| Cảnh báo | Biên ngưỡng, nhiều lý do, thiếu GPA không thành an toàn, không dùng dữ liệu tương lai |
| Rèn luyện/hoạt động | Tạm/công nhận, trùng minh chứng, kỳ hè, miễn trừ, nguồn thiếu |
| Hỗ trợ/quyền | Ngoài lớp/khoa, đọc/ghi/xuất, chuyển trạng thái, lịch sử người thực hiện |
| Báo cáo | Cùng run/scope cùng kết quả, người khác nguyên nhân, thống kê dữ liệu thiếu |
| Học máy | Chia tập thời gian, chống rò rỉ, tái hiện phiên bản, baseline, Precision/Recall/F1 |

Không đặt độ chính xác, độ trễ hoặc lượng người dùng bằng số chưa đo. Chỉ tiêu nghiệm thu cần thống nhất trên dữ liệu và môi trường cụ thể.

## 13. Lộ trình theo hồ sơ đề tài

### 13.1 Đồ án chuyên ngành S1

| Thời gian | Sản phẩm cần đạt |
| --- | --- |
| 10/08–13/09/2026 | Phân tích, xác nhận nguồn, CSDL, wireframe, xác thực/phân quyền |
| 14/09–20/09/2026 | Báo cáo tiến độ lần 1 |
| 21/09–11/10/2026 | Nhập dữ liệu, cảnh báo, dashboard, bộ lọc |
| 12/10–18/10/2026 | Báo cáo lần 2, demo nhập → tính → hiển thị |
| 19/10–15/11/2026 | Hồ sơ, nhật ký, Excel/PDF, test, tài liệu |
| 16/11–22/11/2026 | Nộp báo cáo và chấm đồ án |

Đáp ứng S1 cần hoàn thiện rèn luyện/hoạt động bên cạnh học vụ. Nếu chưa có nguồn hoạt động, ghi yêu cầu chưa hoàn thành hoặc điều chỉnh phạm vi đã thống nhất GVHD.

### 13.2 NCKH S2

| Thời gian | Sản phẩm cần đạt |
| --- | --- |
| 09–10/2026 | Tổng quan, bài toán, nguồn, tiêu chí |
| 10–11/2026 | Dữ liệu lịch sử làm sạch |
| 11–12/2026 | Phân tích, tập đặc trưng |
| 12/2026–02/2027 | Mô hình thử nghiệm, so sánh |
| 02–03/2027 | Chọn mô hình, giải thích, mức nguy cơ |
| 03–04/2027 | Tích hợp thử nghiệm, dashboard, báo cáo |
| 04–05/2027 | Kiểm thử, đánh giá ứng dụng, tổng kết |

S2 ghi “08 tháng” và khoảng 09/2026–05/2027; dùng mốc công việc cụ thể và xác nhận lại thời lượng hành chính. Đây là kế hoạch nguồn, không phải tuyên bố đã hoàn thành.

## 14. Quyết định kiến trúc và việc còn mở

| Quyết định | Trạng thái và lý do |
| --- | --- |
| Hai Next.js app trong npm monorepo | Đã triển khai; build độc lập, giữ `/api/v1` |
| PostgreSQL/Prisma làm lõi | Đã có; schema/migration là căn cứ vật lý |
| Run và phiên bản kế hoạch/chính sách | Đã có snapshot, hash, policy và nguồn GPA truy vết được |
| Chọn kỳ báo cáo theo độ phủ | Đã có; giữ HK2 2025–2026 khi HK1 2026–2027 giữa kỳ chưa đủ dữ liệu |
| Ngưỡng báo cáo khi thiếu policy | Không fallback; yêu cầu policy active có phiên bản/audit |
| Xanh/Vàng/Đỏ nội bộ | Đã có `none/medium/high`; thiếu dữ liệu riêng |
| Giữ rèn luyện/hoạt động trong phạm vi | Yêu cầu S1; hiện đáp ứng một phần |
| Tách ML khỏi quy tắc/quyết định | Đề xuất đáp ứng bài toán kỳ tiếp theo S2 |
| Huấn luyện ngoài HTTP | Đề xuất tách xử lý dài khỏi request |
| Đủ học phần không thay quyết định tốt nghiệp | Ràng buộc S3/S4 và dữ liệu hiện tại |

Cần xác nhận trước mở rộng: văn bản/CTĐT từng khóa; điểm rèn luyện công nhận; nguồn hoạt động/độ đầy đủ; lịch đăng ký/ngoại lệ; nhãn dự báo; quyền ghi nhật ký/nghiên cứu; điều kiện tốt nghiệp ngoài học phần.

Thay đổi kiến trúc cần cập nhật tài liệu, API, migration tương ứng. Quy tắc phải truy được nguồn/phạm vi; kết quả nghiên cứu phải truy được dữ liệu, thời điểm, phiên bản mô hình.

Engine cảnh báo v19 tách VT khỏi kết quả F: `EARLY_EXAM_ABSENCE` là tín hiệu advisory, lưu số học phần, tín chỉ và danh sách VT của kỳ xét (gồm cả học phần điều kiện), không tự xác nhận ngưỡng học vụ. Nguồn VT bắt buộc lấy từ `assessmentTermCourseAttempts`, kể cả khi chính sách chưa có cấu hình các tín hiệu tùy chọn. Tỷ lệ tín chỉ không đạt giữ partial khi còn VT; nợ tích lũy không cộng VT thành F. Học phần đang học/chờ điểm không tạo hay giải quyết nợ F; kết quả F/đạt đã xác định được giữ, kèm `pendingCourses`. Unknown, mã chưa khớp CTĐT và bản ghi không xác định kỳ vẫn yêu cầu đối chiếu. Không thay đổi cách đánh giá lịch sử chuyển trường chưa đủ dữ liệu của Hoàng Xuân Nghĩa.

Engine v20 phân biệt danh mục nhận diện môn với nghĩa vụ chuyên ngành. `loadProgramCurriculumCatalog` chỉ đọc môn của CTĐT hiện tại và CTĐT chung cùng khóa; môn ngoài phạm vi trả `curriculumReviewCourses`, không tự thêm vào yêu cầu tốt nghiệp. `CURRICULUM_SCOPE_REQUIRES_VERIFICATION` giữ tiêu chí nợ một phần và hiển thị căn cứ theo từng môn/kỳ. Ánh xạ Toán rời rạc K47 chỉ nhóm nghĩa vụ, không sửa dữ liệu lượt học hè. Đồng bộ can thiệp hỗ trợ `studentIds` để sửa đúng sinh viên, vẫn giữ điều kiện loại sinh viên nghỉ/rời lớp; không sửa quy tắc chuyển ngành Đỗ Văn Hiển.
