# Cảnh báo rèn luyện — Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Mục tiêu:** Thêm trang "Cảnh báo rèn luyện" xếp sinh viên vào 5 mức từ điểm rèn luyện đã nhập, thao tác y như "Cảnh báo học tập".

**Kiến trúc:** Máy chủ: thêm vào gói `academicwarning` một `ConductService` với bảng riêng, trả JSON **cùng hình dạng** với API học tập. Giao diện: dùng chung component của trang học tập qua một cấu hình `WarningKind` truyền bằng React context; mặc định là học tập nên trang cũ không đổi.

**Công nghệ:** Go, sqlc 1.31.1, goose, PostgreSQL; React, antd, react-query, zod, vitest.

**Thiết kế:** [2026-12-17-canh-bao-ren-luyen-design.md](../specs/2026-12-17-canh-bao-ren-luyen-design.md)

## Ràng buộc chung

- Không sửa, xóa điểm rèn luyện; `student_conduct_scores` chỉ được đọc.
- Không đổi hành vi, dữ liệu hay số liệu của Cảnh báo học tập, trang tổng quan và báo cáo thống kê.
- Cùng thao tác, bố cục, chữ hiển thị, cỡ chữ, nút và màu với Cảnh báo học tập. Chỉ khác những chỗ liệt kê ở "Khác biệt giao diện" dưới đây.
- Điểm xét là `source_data.LastScore`. Học kỳ `HK03` không vào phép tính nào.
- Mức 0–4: `An toàn`, `Theo dõi`, `Chú ý`, `Nguy cơ`, `Loại yếu`. Yêu cầu xem xét từ mức 2 và với "Chưa đủ dữ liệu" (mức `null`), đúng như `needsReview` hiện có. Nhãn trạng thái giữ nguyên: `Chờ xem xét`, `Xác nhận`, `Bỏ qua`.
- Quyền dùng lại: `warnings.criteria.write`, `warnings.run`, `warnings.review`.
- Commit từng phần trên máy theo bảng "Nhánh và commit" (người dùng đồng ý ngày 17/12/2026); **chưa đẩy lên GitHub** cho đến khi người dùng đã xem ứng dụng chạy và đồng ý. Tác giả và người commit là `Cookie1109`, không thêm dòng ghi công của Claude.
- Áp migration lên cơ sở dữ liệu đang dùng (`academic360_api`) phải hỏi người dùng trước.

### Khác biệt giao diện (chỉ có những chỗ này)

| Chỗ | Học tập | Rèn luyện |
|---|---|---|
| Hộp "Chạy đánh giá" | Có "Chép tiêu chí từ kỳ đã chốt" | Không có |
| Số liệu xem trước | Đăng ký, TB học kỳ, chờ điểm | Sẽ đánh giá, đã có điểm, không xét |
| Cột "QĐ cảnh báo" | Có | Không |
| Nhãn mức 4 | Vi phạm | Loại yếu |
| Bộ chọn sẵn | Bộ mặc định | Theo kỳ (Task 6) |
| Bộ tiêu chí tạo mới | Bật mọi tiêu chí | Tiêu chí liên tiếp tắt |
| Câu gợi ý về mức 4 | Đúng điều kiện cảnh báo của quy chế | Đúng xếp loại yếu của quy chế |
| Hồ sơ: "QĐ cảnh báo của Trường", thẻ "Nhận xét" | Có | Không |
| Hồ sơ: biểu đồ so với ngưỡng | TB, TC nợ đọng, TC không đạt | Điểm học kỳ, năm học, toàn khóa |

## Nhánh và commit

Nhánh `feat/canh-bao-ren-luyen`, một PR, merge bằng **Squash and merge**, merge xong thì xóa nhánh. Mỗi dòng dưới là một commit, chạy được và kiểm thử qua:

| Sau | Commit |
|---|---|
| (trước Task 1) | `docs(canh-bao): thiết kế và kế hoạch cảnh báo rèn luyện` |
| Task 1 | `feat(canh-bao): thêm quy tắc xếp mức rèn luyện` |
| Task 2 | `feat(canh-bao): thêm bảng và bộ tiêu chí rèn luyện` |
| Task 3 | `feat(canh-bao): chạy đánh giá và xem xét cảnh báo rèn luyện` |
| Task 4 | `feat(canh-bao): trả lịch sử cảnh báo rèn luyện của sinh viên` |
| Task 5 | `refactor(canh-bao): component cảnh báo dùng chung cho hai loại` |
| Task 6 | `feat(canh-bao): thêm trang Cảnh báo rèn luyện` |
| Task 7 | `feat(canh-bao): bộ tiêu chí chia tab Học tập, Rèn luyện` |
| Task 7 | `feat(canh-bao): hồ sơ sinh viên hiện cảnh báo rèn luyện` |

## Điểm cần để ý

Năm tình huống dễ gây lỗi cho người dùng, mỗi cái có một kiểm thử ở task tương ứng:

1. `LastScore` là `null`, thiếu, hoặc không phải số: coi như chưa có điểm, không phải 0 (Task 3).
2. Sinh viên nay đã tốt nghiệp nhưng có điểm ở kỳ cũ: chạy kỳ cũ vẫn đánh giá họ (Task 3).
3. Kỳ mới nhập điểm cho một số lớp: lớp chưa nhập không bị ghi hàng loạt "Chưa đủ dữ liệu" (Task 3).
4. Nhập lại điểm đã sửa rồi chạy lại: mức đổi, trạng thái và ghi chú giữ nguyên (Task 3).
5. Cố vấn chỉ xem, xem xét được lớp của mình; số tổng toàn khoa bị ẩn (Task 3).

## Cấu trúc file

Đường dẫn tính từ `apps/`.

| File | Việc |
|---|---|
| `backend/internal/academicwarning/conduct_criteria.go` (mới) | Danh mục 4 tiêu chí, kiểm tra tham số |
| `backend/internal/academicwarning/conduct_evaluate.go` (mới) | Hàm xếp mức, không đụng cơ sở dữ liệu |
| `backend/internal/academicwarning/conduct_service.go` (mới) | Bộ tiêu chí, chạy, danh sách, xem xét, lịch sử |
| `backend/internal/httpapi/conduct_warnings.go` (mới) | Route `/conduct-warnings/*` |
| `db/migrations/00040_conduct_warnings.sql` (mới), `db/schema/schema.sql`, `db/queries/conduct_warnings.sql` (mới) | Bảng và truy vấn |
| `frontend/src/features/warnings/kind.ts` (mới) | `WarningKind`, hai cấu hình, context |
| `frontend/src/features/warnings/ConductWarningsPage.tsx`, `ConductRunModal.tsx` (mới) | Phần riêng của rèn luyện |
| Các file còn lại trong `features/warnings/` | Đọc nhãn, đường dẫn, API từ context |

Lệnh sinh mã (chạy ở gốc repo):

```powershell
go run github.com/sqlc-dev/sqlc/cmd/sqlc@v1.31.1 generate -f apps/db/sqlc.yaml
```

---

### Task 1: Quy tắc xếp mức

**Files:** Tạo `conduct_criteria.go`, `conduct_evaluate.go`; kiểm thử `conduct_evaluate_test.go` (cùng thư mục `backend/internal/academicwarning/`).

**Interfaces — dùng lại:** `Criterion`, `Config`, `Evidence`, `Result`, `levelBelow`, `scoreAlong`, `invalid`, `MaxLevel`, `AtRiskLevel`.

**Cung cấp:**

```go
const (
    TermConductScore       = "TERM_CONDUCT_SCORE"
    YearConductScore       = "YEAR_CONDUCT_SCORE"
    CumulativeConductScore = "CUMULATIVE_CONDUCT_SCORE"
    ConsecutiveWeakConduct = "CONSECUTIVE_WEAK_CONDUCT"
)
var ConductCriterionTypes []CriterionType // cùng kiểu với CriterionTypes
func normalizeConductCriteria([]Criterion) ([]Criterion, error)

type ConductTerm struct {
    Key     string   // "2025-2026/HK01"
    Score   *float64 // nil khi chưa có điểm
    OnLeave bool     // đang nghỉ học tạm thời ở kỳ đó
}
// Terms: chỉ học kỳ chính, cũ trước, từ kỳ đầu có điểm đến kỳ đang xét (phần tử cuối).
type ConductFacts struct{ Terms []ConductTerm }
func EvaluateConduct(f ConductFacts, config Config) Result
```

Tham số mặc định trong danh mục (theo Thông tư 40):

| Tiêu chí | Tên hiển thị | `default_params` |
|---|---|---|
| `TERM_CONDUCT_SCORE` | Điểm học kỳ | `{"min":50,"level_margins":[20,10,5]}` |
| `YEAR_CONDUCT_SCORE` | Điểm năm học | `{"min":50,"level_margins":[20,10,5],"round":false}` |
| `CUMULATIVE_CONDUCT_SCORE` | Điểm toàn khóa | `{"min":50,"level_margins":[20,10,5],"round":false,"average_of":"YEARS"}` |
| `CONSECUTIVE_WEAK_CONDUCT` | Yếu, kém liên tiếp | `{"min":50}` |

Kiểm tra tham số bằng hàm riêng `parseConductParams` (`parseParams` hiện có chỉ biết loại của học tập và giới hạn biên đến 4): `0 < min ≤ 100`; đúng 3 biên, không âm, không tăng dần, `min + biên đầu ≤ 100`; `average_of` là `TERMS` hoặc `YEARS`.

- [ ] **Bước 1: Viết kiểm thử.** `qd99()` và `tt40()` là hàm trợ giúp trả `Config` với tham số ở bảng trên và ở Task 2; `terms("2025-2026/HK01:64", …)` dựng `ConductFacts` (`-` là thiếu điểm, hậu tố `L` là nghỉ học).

```go
func TestConductTermLevels(t *testing.T) {
    // điểm -> mức
    qd := map[float64]int{65: 0, 64: 1, 60: 1, 59: 2, 55: 2, 54: 3, 50: 3, 49: 4}
    tt := map[float64]int{70: 0, 69: 1, 60: 1, 59: 2, 55: 2, 54: 3, 50: 3, 49: 4}
    // chỉ bật TERM_CONDUCT_SCORE; so Result.Level từng cặp
}
func TestConductRounding(t *testing.T)        // YEAR: 49 và 50 -> bộ cũ giá trị 50 (mức 3), bộ mới 49.5 (mức 4)
func TestConductCumulativeMethods(t *testing.T) // 2024-2025: 80, 80; 2025-2026: 50 -> TERMS tròn = 70; YEARS = 65
func TestConductSummerIgnored(t *testing.T)     // HK03 có trong đầu vào không đổi kết quả
func TestConsecutiveWeak(t *testing.T) {
    // "…HK01:45"                      -> mức 3, value 1
    // "…:45", "…:48"                  -> mức 4, detail chứa "diện tạm ngừng học"
    // "…:45", "…:-L", "…:48"          -> mức 4 (kỳ nghỉ bỏ qua)
    // "…:45", "…:-", "…:48"           -> mức 3, detail chứa "Thiếu điểm kỳ"
    // "…:45", "…:48", "…:80"          -> mức 0, detail chứa "buộc thôi học"
}
func TestConductDetail(t *testing.T)       // tt40, điểm 58: mức 2, Value 58, Threshold 50, detail kết bằng "Xếp Chú ý vì còn dưới 60."
func TestConductNoTermScore(t *testing.T) // kỳ cuối thiếu điểm -> Level nil, mọi Evidence là NO_DATA
func TestConductScoreBands(t *testing.T)  // Score nằm trong dải của mức: mức k≥1 thuộc (0.2k, 0.2(k+1)], mức 0 thuộc [0, 0.2]
func TestConductParams(t *testing.T)      // min 101, biên [5,10,15], average_of "X" đều trả ErrInvalid
```

- [ ] **Bước 2:** Chạy `go test ./internal/academicwarning/ -run Conduct -v` trong `apps/backend`. Kỳ vọng: lỗi biên dịch vì chưa có `EvaluateConduct`.
- [ ] **Bước 3: Viết hai file.** Các quyết định:
  - Năm học của một kỳ là phần trước dấu `/` trong `Key`. Điểm năm = trung bình các kỳ chính có điểm của năm đó, đến kỳ đang xét.
  - `round` là làm tròn nửa lên (`math.Floor(v+0.5)`), áp dụng trước khi so ngưỡng. Với `average_of=YEARS`, lấy trung bình các điểm năm.
  - Ba tiêu chí điểm: `Value` = điểm đem so (sau làm tròn), `Threshold` = `min` (giao diện hồ sơ vẽ từ hai số này).
  - Mức dùng `levelBelow`. Chỉ số dùng hàm mới, không sửa `scoreBelow` thang 4:

```go
func scoreBelow100(value, min float64, m []float64) float64 {
    return scoreAlong(-value, [6]float64{-100, -(min + m[0]), -(min + m[1]), -(min + m[2]), -min, 0})
}
```

  - Liên tiếp: đi lùi từ kỳ đang xét; điểm `< min` thì đếm; điểm `≥ min` thì dừng; thiếu điểm và `OnLeave` thì bỏ qua; thiếu điểm khác thì dừng và ghi chú. Đếm 0 → mức 0, chỉ số 0; đếm 1 → mức 3, chỉ số 0.7; đếm ≥2 → mức 4, chỉ số 0.9. `Value` = số kỳ, `Threshold` = 2.
  - Câu căn cứ:
    - `Điểm rèn luyện học kỳ 64, loại yếu khi dưới 50.`
    - `Điểm rèn luyện năm học 2025-2026 là 58 (tính trên 2 kỳ), loại yếu khi dưới 50.`
    - `Điểm rèn luyện toàn khóa 61 (tính trên 3 năm học), loại yếu khi dưới 50.` (hoặc `5 kỳ`)
    - Mức 1–3 nối thêm `Xếp <tên mức> vì còn dưới <min + biên>.`, giống câu trang học tập hiển thị. Ghi ngay khi đánh giá; không sửa `explain.go`.
    - `2 học kỳ liên tiếp yếu, kém: diện tạm ngừng học.` / `1 học kỳ yếu, kém.` / `Không có học kỳ yếu, kém liền kề.`
    - Nối thêm khi cần: `Thiếu điểm kỳ HK01 2025-2026 nên chuỗi dừng ở đó.`, `Trước đó đã có 2 kỳ liên tiếp yếu, kém; lần thứ hai thì buộc thôi học.` (chỉ khi là một chuỗi khác, cách chuỗi hiện tại ít nhất một kỳ đạt).
- [ ] **Bước 4:** `go test ./internal/academicwarning/`. Kỳ vọng: PASS, kể cả kiểm thử học tập.

### Task 2: Bảng dữ liệu và bộ tiêu chí

**Files:** Tạo `00040_conduct_warnings.sql`, `queries/conduct_warnings.sql`, `conduct_service.go`, `httpapi/conduct_warnings.go`, `conduct_integration_test.go`; sửa `schema.sql`, `httpapi/server.go`, `httpapi/permissions.go`, `httpapi/permissions_test.go`, `cmd/api/main.go`, `backend/api/openapi.yaml`, `frontend/src/features/access/auditLabels.ts`.

**Cung cấp:**

```go
func NewConductService(pool *pgxpool.Pool) *ConductService
// AuthOptions.ConductWarningService *academicwarning.ConductService
// Cùng chữ ký với Service: ListCriteriaSets, GetCriteriaSet, SaveCriteriaSet, DeleteCriteriaSet, MakeDefault
```

**Bảng** (cùng cột với bảng học tập tương ứng, trừ chỗ ghi):

- `conduct_warning_criteria_sets`: như bảng học tập, chỉ một bộ mặc định.
- `conduct_warning_criteria`: `CHECK` loại là 4 hằng của Task 1.
- `conduct_warning_runs`: bỏ `scores_finalized`, `copy_source_term_id`, `copied_criteria`.
- `conduct_warning_assessments`: bỏ `has_official_warning`; `UNIQUE (student_id, academic_term_id)`.

Seed: `QD-99-2016` ("Đánh giá rèn luyện theo Quyết định 99/QĐ-ĐHĐL", đủ 4 tiêu chí bật, biên `[15,10,5]`, `round` true, `average_of` `TERMS`) và `TT-40-2026` ("Đánh giá rèn luyện theo Thông tư 40/2026/TT-BGDĐT", mặc định, tham số như bảng Task 1, `CONSECUTIVE_WEAK_CONDUCT` tắt). Migration `Down` xóa 4 bảng.

**Route:** `GET /conduct-warnings/criteria-types`, `GET|POST /conduct-warnings/criteria-sets`, `GET|PUT|DELETE /conduct-warnings/criteria-sets/{id}`, `POST /conduct-warnings/criteria-sets/{id}/make-default`. Mã trạng thái, giới hạn nội dung và quyền giống route học tập; thông báo lỗi thay "cảnh báo học tập" bằng "cảnh báo rèn luyện". Loại nhật ký: `conduct_warning_criteria_set` ("Bộ tiêu chí rèn luyện"), `conduct_warning_run` ("Đợt đánh giá rèn luyện"), `conduct_warning_assessment` ("Xem xét cảnh báo rèn luyện").

- [ ] **Bước 1: Viết kiểm thử.** `conductTestPool(t)` gọi `warningTestPool(t)`, xóa 4 bảng rèn luyện và chèn lại đúng seed. Cơ sở dữ liệu kiểm thử phải là `academic360_warnings_verify` đã migrate đến 00040. Máy này **chưa có** cơ sở dữ liệu đó (ngày 17/12/2026): hỏi người dùng trước khi tạo (`psql` ở `C:\Program Files\PostgreSQL\18\bin`), rồi chạy lệnh goose trong README với `DB_NAME=academic360_warnings_verify`. Kiểm thử tích hợp xóa dữ liệu, không bao giờ trỏ vào `academic360_api`.

```go
func TestConductCriteriaSets(t *testing.T) {
    // ListCriteriaSets trả 2 bộ, TT-40-2026 đứng đầu và IsDefault
    // tạo trùng mã -> ErrConflict; xóa bộ mặc định -> ErrConflict
    // MakeDefault(QD-99) -> đúng 1 bộ mặc định
    // bộ tiêu chí học tập không đổi
}
```

Thêm vào `permissions_test.go`: cố vấn `PATCH /conduct-warnings/assessments/5` được phép, `POST /conduct-warnings/runs` bị `forbidden`.

- [ ] **Bước 2:** Chạy `go test ./internal/...`; kỳ vọng FAIL (chưa có kiểu, route).
- [ ] **Bước 3:** Viết migration, chép cùng định nghĩa vào `schema.sql`, viết truy vấn (tên như bản học tập, thêm tiền tố `Conduct`), sinh mã sqlc, viết service, route, quyền, openapi.
- [ ] **Bước 4:** Đặt `ACADEMIC_WARNINGS_TEST_DSN` trỏ vào cơ sở dữ liệu kiểm thử, chạy `go test ./...`; chạy `pnpm exec redocly lint ../backend/api/openapi.yaml` trong `apps/frontend`. Kỳ vọng: PASS, không có kiểm thử nào bị bỏ qua vì thiếu DSN.

### Task 3: Chạy đánh giá, danh sách, xem xét

**Files:** Sửa `conduct_service.go`, `queries/conduct_warnings.sql`, `httpapi/conduct_warnings.go`, `permissions.go`, `openapi.yaml`, `conduct_integration_test.go`.

**Cung cấp:**

```go
type ConductRunPreview struct {
    StudentCount    int `json:"student_count"`
    ScoredStudents  int `json:"scored_students"`
    ExcludedStudents int `json:"excluded_students"`
}
func (s *ConductService) PreviewRun(ctx, termID int64, scope RunScope) (ConductRunPreview, error)
func (s *ConductService) CreateRun(ctx, termID, setID int64, scope RunScope, request string, actor int16) (Run, error)
func (s *ConductService) ListRuns(ctx, termID int64) ([]Run, error)
func (s *ConductService) ListResults(ctx, termID int64, f ResultFilter) (ResultPage, error)
func (s *ConductService) ReviewResult(ctx, id int64, status, note, request string, actor int16) (Review, error)
```

`Run` và `ResultItem` điền `ScoresFinalized: true`, `CopySource: nil`, `HasOfficialWarning: false`, để giao diện đọc bằng cùng schema.

Route: `GET /conduct-warnings/runs`, `GET /conduct-warnings/run-preview`, `POST /conduct-warnings/runs` (thân: `academic_term_id`, `criteria_set_id`, `cohort_ids`, `student_class_ids`), `GET /conduct-warnings/assessments`, `PATCH /conduct-warnings/assessments/{id}`. Tham số lọc giống hệt route học tập. Trong `permissions.go`: `POST runs` và `GET run-preview` cần `PermWarningRun`, `PATCH assessments/{id}` cần `PermWarningReview`, như học tập.

**Ai vào danh sách đánh giá** (trong phạm vi khóa, lớp đã chọn):

- Có điểm ở kỳ đó, **hoặc** đang học (cùng quy tắc `active` của `AcademicWarningFacts`) và thuộc lớp có ít nhất một sinh viên có điểm ở kỳ đó.
- Trừ người có quyết định mới nhất đến kỳ đó là nghỉ học (3), buộc thôi học (5) hoặc thôi học (7). Họ "Không xét": không có dòng kết quả, được đếm ở `excluded_students`.
- Kỳ chưa có điểm nào trong phạm vi: `invalid("Kỳ chưa có điểm rèn luyện.")`. Kỳ `HK03`: `invalid("Học kỳ hè không đánh giá rèn luyện.")`.

Quyết định đình chỉ: đã kiểm tra dữ liệu phát triển ngày 17/12/2026, không có dòng nào, nên chưa thêm loại nào.

- [ ] **Bước 1: Viết kiểm thử.**

```go
func TestConductRun(t *testing.T) {
    // SV A điểm 64, B điểm 45, C không điểm (cùng lớp), D nghỉ học, E lớp chưa có điểm
    // HK01 -> A, B, C có kết quả; C có Level nil; D, E không có; preview: 3 / 2 / 1
}
func TestConductRunBadScores(t *testing.T)   // LastScore null, thiếu, "abc" -> Level nil, chạy không lỗi
func TestConductRunPastTerm(t *testing.T)    // StudyStatusID hiện tại khác "1", có điểm kỳ cũ -> vẫn được đánh giá
func TestConductRunRefused(t *testing.T)     // kỳ không có điểm; kỳ HK03 -> ErrInvalid, kết quả cũ còn nguyên
func TestConductRerunKeepsReview(t *testing.T) // review CONFIRMED + ghi chú; đổi LastScore 45 -> 80; chạy lại: Level 0, review còn
func TestConductScope(t *testing.T)          // cố vấn: ListResults chỉ lớp mình; review lớp khác -> pgx.ErrNoRows; ListRuns TotalsHidden
func TestConductLeavesAcademic(t *testing.T) // sau khi chạy rèn luyện, bảng academic_warning_* không có dòng nào mới
```

- [ ] **Bước 2:** Chạy `go test ./internal/academicwarning/ -run Conduct`; kỳ vọng FAIL.
- [ ] **Bước 3:** Viết truy vấn và service. Truy vấn lấy điểm dùng `CASE WHEN jsonb_typeof(source_data->'LastScore') = 'number' THEN (source_data->>'LastScore')::float8 END`. `ListAssessments`, `Count`, `LevelCounts`, `Lock` chép từ bản học tập, giữ nguyên thứ tự sắp xếp, lọc `PENDING` từ mức 2 và `access_record_visible`. `OnLeave` của mỗi kỳ tính từ quyết định loại 3/4 mới nhất đến kỳ đó. `setID` phải ≥ 1.
- [ ] **Bước 4:** Sinh mã, thêm route và quyền, cập nhật openapi, chạy `go test ./...`. Kỳ vọng: PASS.

### Task 4: Lịch sử theo sinh viên

**Files:** Sửa `conduct_service.go`, `queries/conduct_warnings.sql`, `httpapi/students.go`, `openapi.yaml`, `permissions_test.go`, `conduct_integration_test.go`.

**Cung cấp:** `func (s *ConductService) StudentHistory(ctx, studentCode string) (StudentHistory, error)`; route `GET /students/{id}/conduct-warnings`. Trả `HistoryTerm` như học tập, các trường GPA là `nil`, `Observations` rỗng.

- [ ] **Bước 1:** Viết `TestConductStudentHistory`: chạy 2 kỳ → 2 phần tử, cũ trước, có `criteria_set_code`, ghi chú xem xét; cố vấn không thuộc lớp thì rỗng.
- [ ] **Bước 2:** Chạy, kỳ vọng FAIL. **Bước 3:** Viết truy vấn và route. **Bước 4:** `go test ./...` PASS.

Chưa đưa vào file Word hồ sơ (`/students/{id}/report`): ngoài phạm vi đợt này.

### Task 5: Cho component dùng chung nhận hai loại cảnh báo

Không đổi gì người dùng thấy.

**Files:** Tạo `kind.ts`; sửa `api.ts`, `LevelTag.tsx`, `ReviewModal.tsx`, `ReviewTag.tsx`, `ScoreTrend.tsx`, `StudentWarningHistory.tsx`.

**Cung cấp:**

```ts
export type WarningKind = {
  id: "academic" | "conduct";
  queryKey: "academic-warnings" | "conduct-warnings";
  api: ReturnType<typeof warningApi>;
  levels: { label: string }[];
  criterionNames: Record<string, string>;
  criterionRule: (c: Pick<Criterion, "criterion_type" | "params">) => string;
  levelRanges: (c: Pick<Criterion, "criterion_type" | "params">) => string[];
  listPath: string;                  // "/canh-bao-hoc-tap" | "/canh-bao-ren-luyen"
  setsPath: (id?: number) => string;
  hasOfficialWarning: boolean;
  scoreHelp: string;
  levelHelp: string;                 // câu gợi ý về mức 4 ở trang chi tiết bộ tiêu chí
};
export const academicKind: WarningKind, conductKind: WarningKind;
export const WarningKindContext: React.Context<WarningKind>; // mặc định academicKind
export const useWarningKind: () => WarningKind;
// api.ts
export function warningApi(base: string): { listCriterionTypes, listCriteriaSets, saveCriteriaSet,
  deleteCriteriaSet, makeDefaultCriteriaSet, listRuns, listAssessments, reviewResult, studentHistory };
```

Các hàm xuất sẵn trong `api.ts` giữ nguyên tên, gắn với gốc học tập.

`conductKind`: `levels` 4 là "Loại yếu"; `criterionNames` theo bảng Task 1; `setsPath()` → `/bo-tieu-chi-canh-bao?tab=ren-luyen`, `setsPath(7)` → `/bo-tieu-chi-canh-bao/ren-luyen/7`; `levelRanges` trả `dưới ngưỡng + <biên>` cho 3 tiêu chí điểm (như TB học kỳ) và `[]` cho tiêu chí liên tiếp; `criterionRule`: `Điểm học kỳ dưới 50`, `Điểm năm học dưới 50`, `Điểm toàn khóa dưới 50`, `Từ 2 học kỳ chính liên tiếp dưới 50`; `scoreHelp` là câu hiện có, thay "bị cảnh báo" bằng "xếp loại yếu".

- [ ] **Bước 1:** Thêm vào `AcademicWarnings.test.tsx` kiểm thử: bọc `LevelTag level={4}` trong `conductKind` → thấy "Loại yếu"; không bọc → "Vi phạm".
- [ ] **Bước 2:** `pnpm test -- src/features/warnings` trong `apps/frontend`; kỳ vọng FAIL.
- [ ] **Bước 3:** Viết `kind.ts`, đổi các component đọc từ context. `ReviewModal` ẩn ô "QĐ cảnh báo học vụ cho kỳ này" và cột "Lấy từ" khi `!hasOfficialWarning` / `id === "conduct"`, và làm mới theo `kind.queryKey`. `ScoreTrend` lấy nhãn dải từ `levels`. `StudentWarningHistory` đọc nhãn, tên tiêu chí và API từ context; khi `id === "conduct"`: bỏ ô và cột "QĐ cảnh báo", thẻ "Nhận xét", chú giải quyết định (`ScoreLegend official`); thay 4 biểu đồ ngưỡng bằng 3 biểu đồ điểm (học kỳ, năm học, toàn khóa, thang 0–100); chữ "Vi phạm" lấy từ `levels[4]`.
- [ ] **Bước 4:** `pnpm test`, `pnpm typecheck`, `pnpm lint`. Kỳ vọng: PASS, không sửa khẳng định nào của kiểm thử cũ.

### Task 6: Trang Cảnh báo rèn luyện

**Files:** Tạo `ConductWarningsPage.tsx`, `ConductRunModal.tsx`, `ConductWarnings.test.tsx`; sửa `app/App.tsx`, `app/navigation.tsx`, `features/modules/modules.ts`.

**Thêm vào `api.ts`:** `previewConductRun(termId, scope)` (schema `student_count`, `scored_students`, `excluded_students`) và `createConductRun(termId, setId, scope)`.

**Dùng:** `conductKind`, `LevelTag`, `CriterionTags`, `ReviewTag`, `ReviewModal`, `FilterBar`, `DebouncedInput`, `columns`, `InfoHint`, `studentProfilePath(id, "canh-bao")`.

Dựng bằng cách chép `AcademicWarningsPage.tsx` rồi bỏ: phần chép tiêu chí, chốt điểm, "Đầu kỳ", cột "QĐ cảnh báo". Giữ nguyên thứ tự thanh công cụ, bộ lọc, chip mức, cột, phân trang, tham số URL, cách mở ở học kỳ hiện tại. Đặt cả trang trong `<WarningKindContext.Provider value={conductKind}>`.

Chữ khác bản học tập:

- Tiêu đề hộp: `Chạy đánh giá cảnh báo rèn luyện`.
- Xem trước: `Sinh viên sẽ được đánh giá`, `Đã có điểm rèn luyện`, `Không xét (nghỉ, thôi học)`.
- Kỳ không có điểm: `Kỳ chưa có điểm rèn luyện. Nhập điểm ở trang Điểm rèn luyện rồi chạy lại.`, nút chạy bị khóa.
- Một số chưa có điểm: `N sinh viên chưa có điểm kỳ này, sẽ ghi “Chưa đủ dữ liệu”.`
- Lệch giai đoạn (kỳ ≤ 2025-2026 chọn `TT-40-2026`, hoặc từ 2026-2027 chọn `QD-99-2016`): `Bộ tiêu chí này không phải quy định áp dụng cho học kỳ đã chọn.`
- InfoHint cách xếp mức: `Kết quả dùng để theo dõi và hỗ trợ, không phải quyết định kỷ luật. Mức của sinh viên là mức cao nhất trong các tiêu chí.`

Bộ chọn sẵn trong hộp chạy: người dùng đã chọn thì giữ; chưa chọn thì kỳ có `year_code <= "2025-2026"` lấy `QD-99-2016`, còn lại lấy bộ mặc định.

Menu: mục "Cảnh báo rèn luyện", ngay sau "Cảnh báo học tập", đường dẫn `/canh-bao-ren-luyen`, biểu tượng `SafetyCertificateOutlined`.

- [ ] **Bước 1: Viết kiểm thử** theo cách giả lập `fetch` của `AcademicWarnings.test.tsx`:

```ts
it("mở ở học kỳ hiện tại, hiện chip 'Loại yếu (1)' và không có cột 'QĐ cảnh báo'")
it("chạy kỳ 2025-2026 chọn sẵn QD-99-2016, kỳ 2026-2027 chọn sẵn bộ mặc định; POST đúng academic_term_id, criteria_set_id")
it("kỳ chưa có điểm: hiện thông báo và khóa nút Chạy đánh giá")
it("bấm dòng, lưu 'Xác nhận' kèm ghi chú -> PATCH /conduct-warnings/assessments/3")
it("liên kết MSSV quay lại được '/canh-bao-ren-luyen' cùng bộ lọc")
```

- [ ] **Bước 2:** Chạy, kỳ vọng FAIL. **Bước 3:** Viết hai component, route, menu, mục mô tả module. **Bước 4:** `pnpm test`, `pnpm typecheck`, `pnpm lint` PASS.

### Task 7: Bộ tiêu chí hai tab và hồ sơ sinh viên

**Files:** Sửa `CriteriaSetsPage.tsx`, `CriteriaSetDetailPage.tsx`, `CriterionDrawer.tsx`, `CriteriaSetModal.tsx`, `app/App.tsx`, `app/navigation.tsx`, `features/modules/modules.ts`, `students/StudentDetailPage.tsx`, `students/studentNavigation.ts`; thêm kiểm thử vào `ConductWarnings.test.tsx`, `StudentDetailPage.test.tsx`.

**Bộ tiêu chí:**

- Tab antd `Học tập` | `Rèn luyện`, tham số `?tab=ren-luyen`; mỗi tab là danh sách hiện có đặt trong context tương ứng.
- Route chi tiết `bo-tieu-chi-canh-bao/ren-luyen/:setId`; `getAdminPage` nhận đường dẫn này (biểu thức hiện có chỉ khớp số ngay sau `bo-tieu-chi-canh-bao/`).
- "Về danh sách cảnh báo", "Danh sách bộ tiêu chí", đường dẫn sau khi tạo, nhân bản, xóa đều lấy từ `kind`.
- Ngăn kéo cấu hình rèn luyện: `Ngưỡng yếu, kém dưới` (0–100) cho cả 4 tiêu chí; 3 biên mức cho 3 tiêu chí điểm; công tắc `Làm tròn đến số nguyên` cho năm và toàn khóa; chọn `Tính toàn khóa theo` (`Trung bình các học kỳ` / `Trung bình các năm học`); tiêu chí liên tiếp ghi `1 học kỳ: Nguy cơ; từ 2 học kỳ: Loại yếu.` Gợi ý biên: `Điểm dưới ngưỡng + biên thì vào mức đó.`; trang chi tiết dùng `kind.levelHelp`.
- Bộ tạo mới: `initialRows` để `CONSECUTIVE_WEAK_CONDUCT` tắt; câu trong `CriteriaSetModal` thành `Bộ mới dùng mốc của Thông tư 40; tiêu chí liên tiếp (Quyết định 99) bật riêng nếu cần.`

**Hồ sơ sinh viên:**

- Nhãn tab `Cảnh báo học tập` đổi thành `Cảnh báo`, giữ đường dẫn `canh-bao`.
- Trong tab có hai lựa chọn `Học tập` | `Rèn luyện`, tham số `?loai=ren-luyen`; mặc định Học tập.
- Phần rèn luyện là `StudentWarningHistory` đặt trong context `conductKind` (đã chỉnh ở Task 5), nên ô tóm tắt, biểu đồ, bảng và hộp xem xét giống hệt phần học tập. Chưa có kết quả: `Sinh viên chưa có kết quả đánh giá rèn luyện.`
- Liên kết MSSV ở trang rèn luyện thêm `?loai=ren-luyen`.

- [ ] **Bước 1: Viết kiểm thử:** `?tab=ren-luyen` thấy `TT-40-2026` và gọi `/conduct-warnings/criteria-sets`; tab Học tập vẫn gọi API học tập; bật/tắt tiêu chí gửi `PUT` đúng gốc; hồ sơ `…/canh-bao?loai=ren-luyen` hiện bảng rèn luyện; không tham số thì hiện phần học tập như cũ.
- [ ] **Bước 2:** Chạy, kỳ vọng FAIL. **Bước 3:** Viết. **Bước 4:** `pnpm test`, `pnpm typecheck`, `pnpm lint`, `pnpm build` PASS. Chỗ kiểm thử cũ khẳng định nhãn tab thì đổi thành `Cảnh báo`.

### Task 8: Kiểm tra toàn bộ và cho người dùng xem

- [ ] **Bước 1:** Trong `apps/backend`: `gofmt -l .` (không in gì), `go vet ./...`, `go test ./...`, `go build ./...`. Trong `apps/frontend`: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`. Ở gốc: chạy lệnh sqlc với `diff` thay `generate`.
- [ ] **Bước 2:** Hỏi người dùng trước khi áp migration 00040 lên `academic360_api`.
- [ ] **Bước 3:** Chạy bản chưa commit ở cổng 3000/3001. Trang mở ở kỳ hiện tại (HK1 2026-2027, chưa có điểm) phải hiện trạng thái trống. Thử trên HK2 2025-2026, toàn khoa: bộ chọn sẵn là `QD-99-2016`. Theo dữ liệu ngày 17/12/2026 có 599 sinh viên có điểm, 3 người trong đó không xét vì nghỉ hoặc thôi học; 69 người có điểm kỳ dưới 50 phải ở "Loại yếu", trong đó 34 người dưới 50 cả HK1 và HK2 (diện tạm ngừng học). Lưu một "Xác nhận" kèm ghi chú, chạy lại và kiểm tra còn nguyên.
- [ ] **Bước 4:** Mở song song hai trang cảnh báo, so từng bước thao tác và bố cục. Kiểm tra số liệu trang tổng quan và báo cáo không đổi.
- [ ] **Bước 5:** Người dùng xem và đồng ý rồi mới commit.
