# Đợt K — Xét tốt nghiệp khóa cuối: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trang tốt nghiệp chỉ còn khóa cuối và trả lời được "ai kịp đợt này, còn vướng gì, mỗi học phần đang giữ bao nhiêu người".

**Architecture:** Không đổi cách xét; mọi thứ mới được tính từ `reasons` đã lưu trong kết quả xét. Máy chủ thêm một quy tắc "khóa cuối" dùng chung và một API tổng hợp học phần còn vướng (kèm xuất Excel). Giao diện tách phần quyết định "hiện gì" thành hàm thuần trong `apps/frontend/lib`, thêm một tab, một chi tiết gọn và liên kết mở đúng sinh viên ở Tiến độ.

**Tech Stack:** Next.js 16.3.4, React 19, Prisma, PostgreSQL, ExcelJS, `node:test` qua `tsx`.

**Spec:** `docs/superpowers/specs/2026-11-28-xet-tot-nghiep-khoa-cuoi-design.md`; phạm vi đợt theo `docs/superpowers/plans/2026-11-28-sua-theo-danh-gia-vai.md`.

## Tôi quyết thêm (đổi được trước khi làm)

Điểm 1 khác câu chữ của thiết kế; các điểm còn lại thiết kế chưa nói.

1. **Cột "Đang học lại hoặc chờ điểm" đếm mọi sinh viên có học phần bắt buộc đang chờ kết quả.** Kết quả đã lưu không bao giờ ghi cùng lúc "chưa đạt" và "đang chờ" cho một học phần (người đang học lại chỉ còn dòng đang chờ), nên làm đúng câu thiết kế thì cột này luôn bằng 0; dữ liệu đã lưu cũng không tách được học lại với học lần đầu. K46 ngày 28/11: Đồ án tốt nghiệp 15 chưa đạt và 89 đang chờ; Thực tập nghề nghiệp 6 và 98.
2. **Danh sách vẫn xem theo từng chương trình** (thẻ chọn như hiện nay, chỉ còn khóa cuối): K46 hiện là hai thẻ 84 và 20 sinh viên. **Môn còn vướng gộp cả khóa cuối.** Cách khác: gộp Danh sách thành một bảng 104 người, phải thêm API danh sách và đổi chỗ xuất tệp.
3. Bộ lọc lớp dùng chung: chọn lớp ở Môn còn vướng thì Danh sách chuyển sang chương trình chứa lớp đó.
4. Cửa sổ chi tiết ở trang **Cảnh báo giữ nguyên** (nơi đó xem cả sinh viên chưa tới năm cuối). Chi tiết gọn chỉ dùng ở trang Xét tốt nghiệp.
5. "Đang hoàn thiện" đổi thành **"Chỉ chờ điểm"** ở mọi chỗ trên màn hình.
6. Tệp xuất hiện có và tên đợt đã lưu giữ chữ "Dự kiến tốt nghiệp" (thiết kế: xuất tệp giữ nguyên). Tên quyền trong dữ liệu mẫu cũng giữ.
7. Số tín chỉ tự chọn ở cột "Còn vướng gì" là tổng tín chỉ tự chọn còn thiếu đã lưu.
8. Bỏ hàng nút lọc theo khóa; thẻ chương trình đã ghi khóa.

## Global Constraints

- Không đổi cách tính kết quả tốt nghiệp; không sửa kết quả các đợt đã lưu.
- Không thêm dữ liệu ngoài APIdog; không công nhận tốt nghiệp thay Trường; không dự đoán lịch mở lớp.
- Đường dẫn `/graduation-forecast` giữ nguyên; tên hiển thị là "Xét tốt nghiệp".
- Khóa cuối: từ học kỳ thứ 9 tính tại kỳ đang xem (HK1 2026–2027 là K46); khóa quá hạn còn trong danh sách cũng thuộc phạm vi.
- Mỗi lần cập nhật vẫn đánh giá mọi nhóm; chỉ đổi phần hiển thị.
- API mới dùng quyền `graduation.read` (xuất: `graduation.export`) và phạm vi lớp như danh sách hiện có. Không đổi cấu trúc CSDL, quyền, seed.
- Không ghi vào CSDL `cntt-portal`; chỉ kiểm trên bản sao.
- Không đưa tên, mã, số điện thoại sinh viên vào tệp commit hay báo cáo. Test dùng dữ liệu bịa.
- Chữ trên màn hình không nhỏ hơn 12 px; bảng cuộn ngang ở 375 px, trang không tràn ngang.
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js. Sau build hoặc typecheck, hoàn nguyên hai tệp `next-env.d.ts`.
- Không commit, gộp, chạy cho đến khi người dùng yêu cầu. Vì vậy các task không có bước commit.
- Test backend (trong `apps/backend`): `npm test -- tests/<tệp>`. Test frontend (trong `apps/frontend`): `node --require ../../scripts/node-platform-shim.cjs --import tsx --test tests/<tệp>`.

## Review Focus

1. Sinh viên chỉ chờ điểm nhưng số tín chỉ tự chọn đã lưu vẫn lớn hơn 0 (K46 có 4 người) → không ghi "thiếu tín chỉ" (Task 3).
2. Kết quả lưu có cả dòng nhóm tự chọn và dòng điều kiện tự chọn → chỉ tính một lần (Task 2, 3).
3. Cố vấn gửi mã lớp ngoài phạm vi vào API mới → không thấy ai, danh sách lớp không lộ lớp khác (Task 2).
4. Kỳ không có khóa cuối, hoặc lớp cố vấn chưa tới năm cuối → ghi "Chưa có khóa năm cuối ở kỳ này", không hiện bảng rỗng hay số 0 (Task 1, 2, 4).
5. `?student=` sai dạng hoặc ngoài phạm vi trên trang Tiến độ → sai dạng thì bỏ qua (Task 6), ngoài phạm vi thì cửa sổ hiện lời báo của máy chủ (kiểm tay ở Task 8).

---

### Task 0: Chụp số trước khi sửa

**Files:**
- Create (không commit, thư mục Git bỏ qua): `.codex-qa/qa-20261126/plan-k-snapshot.js`, `plan-k-baseline.cjs`, `baseline-k/`

**Interfaces:**
- Produces: `baseline-k/*.json` (số của Tổng quan, đợt xét, cảnh báo, can thiệp; `statusCounts` của từng đợt khóa cuối HK01 2026–2027) và `baseline-k/blocking.txt` (số người theo mã học phần). Task 8 so lại.

- [ ] **Step 1:** `node prepare.cjs real`; chạy bản dựng hiện tại trên bản sao (cổng 3221, 3220, 3297).
- [ ] **Step 2:** Chép `plan-f-snapshot.js` thành `plan-k-snapshot.js`, thêm `statusCounts` của `GET /api/v1/graduation-evaluations/{id}/students?pageSize=1` cho từng đợt K46. Chạy `node plan-k-snapshot.js baseline-k`. Expected: mọi lượt 200, không tệp nào có tên hay mã sinh viên.
- [ ] **Step 3:** Viết `plan-k-baseline.cjs` (dùng `env.psql('real', …)`): lấy đợt hoàn tất mới nhất mỗi phạm vi của HK01 2026-2027, khóa `K46`; theo từng mã học phần đếm hai số: sinh viên có lý do `MISSING_REQUIRED_COURSE` hoặc `FAILED_COURSE` với `isMandatory` mà không có `PENDING_REQUIRED_COURSE` cùng mã, và sinh viên có `PENDING_REQUIRED_COURSE`; ghi `blocking.txt`. Expected (đo ngày 28/11 trên bản gốc, chỉ đọc): K46 104 = 0 đủ yêu cầu + 76 chỉ chờ điểm + 28 còn thiếu; chưa đạt / đang chờ của Đồ án tốt nghiệp 15 / 89, Phát triển ứng dụng mã nguồn mở 9 / 0, Thực tập nghề nghiệp 6 / 98; tổng 22 học phần. Số khác thì ghi lại số của bản sao và dùng số đó.

### Task 1: Quy tắc khóa cuối và số của thẻ Tổng quan (máy chủ)

**Files:**
- Create: `apps/backend/lib/final-cohort.ts`
- Modify: `apps/backend/lib/services/dashboard-period.ts:53-74`, `apps/backend/lib/services/dashboard.ts` (khối "Graduation Forecast metrics", khoảng dòng 715-735 và 862-875)
- Test: `apps/backend/tests/final-cohort.test.ts` (mới), `apps/backend/tests/dashboard-period.test.ts`

**Interfaces:**
- Produces:
  - `isFinalCohortTerm(cohortCode: string | null | undefined, academicYearCode: string | null | undefined, termCode: string | null | undefined): boolean`
  - `graduationForecastCounts<T extends { finalStatus: string }>(rows: T[], isFinal: (row: T) => boolean)` → `null` khi `rows` rỗng, còn lại `{ total, onTime, eligible, pendingGrade, conditional, incomplete, cannotDetermine }` chỉ đếm dòng khóa cuối (bỏ `scopeLabel`, bỏ tham số lọc khóa)
  - `graduationForecastReason(counts: { total: number } | null, summerReason?: string): string | null`
  - `metrics.graduationForecastRate` khi có số: thêm `eligible`, `pendingGrade`, `incomplete`, `conditional`, `cannotDetermine`

- [ ] **Step 1: Viết test**

```ts
// final-cohort.test.ts
test("the final cohort starts at the ninth semester of the viewed term", () => {
  assert.equal(isFinalCohortTerm("K46", "2026-2027", "HK01"), true);
  assert.equal(isFinalCohortTerm("K46", "2025-2026", "HK02"), false);
  assert.equal(isFinalCohortTerm("K45", "2026-2027", "HK01"), true);
  assert.equal(isFinalCohortTerm("K47", "2026-2027", "HK02"), false);
  for (const code of [null, "", "KXX"]) assert.equal(isFinalCohortTerm(code, "2026-2027", "HK01"), false);
  assert.equal(isFinalCohortTerm("K46", null, "HK01"), false);
});
```

```ts
// dashboard-period.test.ts — thay test "E02"
test("E02: the graduation card counts only the final cohort", () => {
  const rows = [{ finalStatus: "EXPECTED_ELIGIBLE", cohort: "a" }, { finalStatus: "NOT_ELIGIBLE", cohort: "b" }];
  const onlyA = (row: { cohort: string }) => row.cohort === "a";
  assert.equal(graduationForecastCounts([], onlyA), null);
  assert.deepEqual(graduationForecastCounts(rows, onlyA),
    { total: 1, onTime: 1, eligible: 1, pendingGrade: 0, conditional: 0, incomplete: 0, cannotDetermine: 0 });
  assert.equal(graduationForecastReason(null), "Chưa có đợt");
  assert.equal(graduationForecastReason(graduationForecastCounts(rows, () => false)), "Chưa có khóa năm cuối ở kỳ này");
  assert.equal(graduationForecastReason(graduationForecastCounts(rows, onlyA)), null);
  assert.equal(graduationForecastReason(null, "Xét theo kỳ chính HK02 2024-2025"), "Xét theo kỳ chính HK02 2024-2025");
});
```

- [ ] **Step 2:** Chạy hai tệp test. Expected: FAIL (thiếu `../lib/final-cohort`, sai chữ ký).
- [ ] **Step 3:** Viết `isFinalCohortTerm`: số khóa N từ `K<N>`, năm đầu của niên khóa Y, số cuối của mã kỳ T; năm học = `max(1, Y - (1976 + N) + 1)`; học kỳ = `(năm học - 1) * 2 + min(T, 2)`; khóa cuối khi ≥ 9. Cùng quy tắc với `studyTimeline` ở giao diện; không sửa phần xét trong `graduation-evaluations.ts`.
- [ ] **Step 4:** Sửa hai hàm ở `dashboard-period.ts`. Trong `dashboard.ts`, xác định kỳ của **mỗi dòng** theo đợt xét của nó (`evaluationId` → `assessmentAcademicTermId` → mã kỳ, mã năm), vì Tổng quan không chọn kỳ thì dòng có thể thuộc nhiều kỳ; thêm `evaluationId` vào `select` nếu chưa có. `total = 0` thì `graduationForecast` là `null`, metric không khả dụng với lý do mới; `latest` chỉ đề nghị khi chưa có đợt nào (`counts === null`).
- [ ] **Step 5:** Chạy hai tệp test và `tests/dashboard-historical-scope.test.ts`. Expected: PASS.

### Task 2: API học phần còn vướng và xuất Excel

**Files:**
- Create: `apps/backend/lib/services/graduation-blocking.ts`, `apps/backend/app/api/v1/graduation-evaluations/blocking-courses/route.ts`, `…/blocking-courses/export/route.ts`
- Modify: `apps/backend/lib/services/thesis-eligibility.ts:47` (export `loadRuns`), `apps/backend/proxy.ts:32` (thêm `blocking-courses` vào danh sách đoạn không phải mã), `apps/backend/tests/fixtures/api-operations.json`
- Test: `apps/backend/tests/graduation-blocking.test.ts` (mới), `apps/backend/tests/backend.test.ts` (cạnh dòng 1061-1065)

**Interfaces:**
- Consumes: `isFinalCohortTerm` (Task 1); `loadRuns(actor, termId?)` trả `{ termId, runs }` (mới nhất trước); `runClassScopes`, `loadStandingTerms`, `compareStudentRows`, `thesisFilters` (chỉ dùng `termId`, `classId`), `workbookBuffer`, `recordAudit`.
- Produces:

```ts
export type BlockingStudent = { studentId: string; studentCode: string; studentName: string; className: string | null; waiting: boolean };
export type BlockingRow = { kind: "course" | "elective"; key: string; code: string | null; name: string; semesterNo: number | null;
  notRegistered: number; waiting: number; students: BlockingStudent[] };
export function blockingRows(students: Array<{ studentId: string; sStudentId: string; sStudentName: string; sClassName: string | null;
  sProgramCode: string | null; reasons: unknown }>): BlockingRow[];
export async function listBlocking(actor: Actor, filters: { termId?: string; classId?: string }): Promise<{
  termId: string | null; termLabel: string | null; hasRuns: boolean; hasFinalCohort: boolean; totalStudents: number;
  classes: Array<{ classId: string | null; className: string | null; evaluationId: string; count: number }>; rows: BlockingRow[] }>;
export function blockingExportTable(termLabel: string, rows: BlockingRow[]): ExportTable;
```

- `GET /api/v1/graduation-evaluations/blocking-courses?assessmentAcademicTermId=&classId=` → kết quả `listBlocking`.
- `GET …/blocking-courses/export?…&format=xlsx` (chỉ `xlsx`, khác thì 400 `INVALID_FILTER`; chưa có khóa cuối thì 404 `NOT_FOUND`).

Quy tắc của `blockingRows`:

- Học phần: lý do `MISSING_REQUIRED_COURSE`, `FAILED_COURSE` có `isMandatory === true`, hoặc `PENDING_REQUIRED_COURSE`. Sinh viên có `PENDING_REQUIRED_COURSE` của mã đó tính là đang chờ (kể cả khi còn dòng chưa đạt cùng mã), còn lại là chưa đạt. Gộp theo mã học phần, kể cả khác chương trình; học phần chỉ có người đang chờ vẫn là một dòng.
- Tự chọn: một dòng cho mỗi (chương trình, nhóm). Nhóm đọc từ câu đã lưu `Nhóm tự chọn <mã> còn thiếu N tín chỉ.` hoặc `Nhóm tự chọn <mã> đang chờ kết quả N tín chỉ.`; câu khác dạng vào dòng `Tín chỉ tự chọn theo CTĐT · <chương trình>`. Dòng `ELECTIVE_CREDITS` (`FAIL` là còn thiếu, `PENDING` là đang chờ) chỉ tính khi sinh viên không có lý do `MISSING_`/`PENDING_ELECTIVE_CREDITS`. Còn thiếu thắng đang chờ.
- `classes`: một mục cho mỗi cặp (lớp, đợt xét), `count` là số sinh viên của cặp đó.
- Thứ tự: học phần trước tự chọn; trong mỗi loại `notRegistered` giảm dần, `waiting` giảm dần, tên theo tiếng Việt. Sinh viên trong dòng theo `compareStudentRows`.

- [ ] **Step 1: Viết test hàm gộp**

```ts
const student = (id: string, reasons: object[], sProgramCode = "P") =>
  ({ studentId: id, sStudentId: id.toUpperCase(), sStudentName: `Sinh viên ${id}`, sClassName: "Lớp A", sProgramCode, reasons });
const course = (code: string, extra: object = {}) => ({ code, courseCode: "X1", courseName: "Học phần X1", semesterNo: 7, ...extra });

test("a compulsory course counts a student once, as waiting when a result is pending", () => {
  const rows = blockingRows([
    student("s1", [course("MISSING_REQUIRED_COURSE")]),
    student("s2", [course("FAILED_COURSE", { isMandatory: true })]),
    student("s3", [course("FAILED_COURSE", { isMandatory: true }), course("PENDING_REQUIRED_COURSE")]),
    student("s4", [course("FAILED_COURSE", { isMandatory: false })]),
    student("s5", [course("PENDING_REQUIRED_COURSE")]),
    student("s6", [course("PENDING_REQUIRED_COURSE", { courseCode: "X2", courseName: "Học phần X2" })]),
  ]);
  assert.deepEqual(rows.map(row => [row.code, row.notRegistered, row.waiting, row.students.length]), [["X1", 2, 2, 4], ["X2", 0, 1, 1]]);
});

test("elective shortfalls are one row per group and program, and the rule line is not counted again", () => {
  const rows = blockingRows([
    student("s1", [{ code: "MISSING_ELECTIVE_CREDITS", message: "Nhóm tự chọn B2:25 còn thiếu 3 tín chỉ." }, { code: "ELECTIVE_CREDITS", result: "FAIL" }]),
    student("s2", [{ code: "PENDING_ELECTIVE_CREDITS", message: "Nhóm tự chọn B2:25 đang chờ kết quả 3 tín chỉ." }]),
    student("s3", [{ code: "MISSING_ELECTIVE_CREDITS", message: "Còn thiếu 4 tín chỉ tự chọn theo CTĐT." }], "Q"),
    student("s4", [{ code: "ELECTIVE_CREDITS", result: "FAIL" }], "Q"),
  ]);
  assert.deepEqual(rows.map(row => [row.name, row.notRegistered, row.waiting]),
    [["Tín chỉ tự chọn theo CTĐT · Q", 2, 0], ["Nhóm tự chọn B2:25 · P", 1, 1]]);
});

test("saved results without a reason list add nothing", () => {
  assert.deepEqual(blockingRows([student("s1", []), { ...student("s2", []), reasons: null }]), []);
});
```

- [ ] **Step 2: Viết test phạm vi** (giả Prisma theo mẫu `thesis-eligibility.test.ts`: hai đợt K46 `r2`, `r1`, một đợt K47 `r3`; `s1` có trong cả `r2` và `r1`; cố vấn chỉ có lớp `C1`):
  - quản trị: `hasFinalCohort === true`, không có sinh viên của `r3`, `s1` đếm một lần theo `r2`;
  - cố vấn: `classes` chỉ có `C1`; `listBlocking(advisor, { classId: "C2" })` cho `totalStudents === 0`, `rows` rỗng, `classes` vẫn chỉ `C1`;
  - chỉ có đợt K47: `hasRuns === true`, `hasFinalCohort === false`, `rows` rỗng;
  - không có đợt: `hasRuns === false`.
  - `blockingExportTable`: tiêu đề cột đúng thứ tự `Mã HP, Học phần / yêu cầu, Học kỳ CTĐT, MSSV, Họ tên, Lớp, Tình trạng`; một dòng cho mỗi (yêu cầu, sinh viên); `Tình trạng` là `Chưa đạt, chưa đăng ký lại` hoặc `Đang học lại hoặc chờ điểm`; `summary` mỗi yêu cầu một dòng `"<n> chưa đạt, <m> đang chờ"`; `sheetName` là `Môn còn vướng`.
- [ ] **Step 3:** Thêm vào `backend.test.ts`:

```ts
assert.equal(requiredPermission("/api/v1/graduation-evaluations/blocking-courses", "GET"), "graduation.read");
assert.equal(requiredPermission("/api/v1/graduation-evaluations/blocking-courses/export", "GET"), "graduation.export");
assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/blocking-courses"), false);
assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/blocking-courses/export"), false);
```

  và hai dòng `GET /graduation-evaluations/blocking-courses`, `…/export` vào `api-operations.json` (giữ thứ tự sắp xếp).
- [ ] **Step 4:** Chạy `npm test -- tests/graduation-blocking.test.ts tests/backend.test.ts`. Expected: FAIL (thiếu mô-đun, thiếu route, 1 đoạn mã bị coi là sai).
- [ ] **Step 5:** Viết dịch vụ và hai route theo mẫu `thesis/route.ts` và `thesis/export/route.ts` (kiểm quyền, `private, no-store`, ghi nhật ký `graduation_blocking.export` với `{ format, rowCount }`); tên tệp `mon_con_vuong_<kỳ>.xlsx`. Đợt khóa cuối = đợt mà `isFinalCohortTerm(mã khóa, năm, kỳ của đợt)` đúng. Phạm vi lớp áp trước khi lọc `classId`; `classes` tính trước khi lọc.
- [ ] **Step 6:** Chạy lại. Expected: PASS.

### Task 3: Hàm "còn vướng gì" và nhãn "Chỉ chờ điểm"

**Files:**
- Create: `apps/frontend/lib/graduation-blockers.ts`
- Modify: `apps/frontend/lib/graduation-headline.ts:5`
- Test: `apps/frontend/tests/graduation-blockers.test.ts` (mới), `apps/frontend/tests/graduation-headline.test.ts:15`

**Interfaces:**
- Produces:

```ts
export type SavedReason = { code: string; result?: string; courseCode?: string; courseName?: string; semesterNo?: number | null; isMandatory?: boolean };
type BlockerInput = { reasons?: SavedReason[] | null; missingElectiveCredits?: number | string | null; pendingResultCourses?: number | string | null };
export function graduationBlockers(input: BlockerInput): { blocking: string[]; pending: string[] };
export function blockerSummary(input: BlockerInput): string;
```

`blocking`, theo thứ tự: tên học phần bắt buộc còn thiếu hoặc chưa đạt (mỗi mã một lần, bỏ mã đang chờ; theo học kỳ rồi tên) → `thiếu N tín chỉ tự chọn` (khi có `MISSING_ELECTIVE_CREDITS` hoặc `ELECTIVE_CREDITS` `FAIL`; N là `missingElectiveCredits`, không có số dương thì `thiếu tín chỉ tự chọn`) → điều kiện khác `FAIL`: `CUMULATIVE_GPA` → `GPA tích lũy chưa đạt`, `PHYSICAL_EDUCATION` → `chưa đạt Giáo dục thể chất`, `NATIONAL_DEFENSE` → `chưa đạt GDQP-AN`, `FOREIGN_LANGUAGE` → `chưa đạt ngoại ngữ`, `DISCIPLINE` → `vướng kỷ luật`, `LEGAL` → `vướng điều kiện pháp lý`, mã khác → `điều kiện khác chưa đạt` (`ELECTIVE_CREDITS` và hai mã tín chỉ dưới đây không tính ở bước này). `TOTAL_CREDITS`, `COMPULSORY_CREDITS` `FAIL` chỉ thành `chưa đủ tín chỉ tích lũy` khi `blocking` còn rỗng.

`pending`, theo thứ tự: `chờ điểm N học phần` (N = `pendingResultCourses` > 0) → `chờ xác nhận <tên>` cho `PHYSICAL_EDUCATION` (`Giáo dục thể chất`), `NATIONAL_DEFENSE` (`GDQP-AN`), `FOREIGN_LANGUAGE` (`ngoại ngữ`), `DISCIPLINE`, `LEGAL` (`điều kiện`) có `PENDING` → một mục `cần kiểm tra điều kiện` khi có `result === "NOT_AVAILABLE"`.

`blockerSummary`: ghép `blocking` rồi `pending`; hai mục đầu nối bằng `; `, còn lại thành ` và N mục khác`; viết hoa chữ đầu; rỗng thì `—`.

- [ ] **Step 1: Viết test**

```ts
const course = (code: string, courseCode: string, semesterNo: number, extra: object = {}) =>
  ({ code, courseCode, courseName: `Học phần ${courseCode}`, semesterNo, ...extra });
const elective = { code: "MISSING_ELECTIVE_CREDITS" };
const text = (reasons: object[], missingElectiveCredits = 0, pendingResultCourses = 0) =>
  blockerSummary({ reasons: reasons as never, missingElectiveCredits, pendingResultCourses });

test("the column names what blocks first, two items at most", () => {
  assert.equal(text([{ ...course("MISSING_REQUIRED_COURSE", "D", 9), courseName: "Đồ án tốt nghiệp" }, elective], 4),
    "Đồ án tốt nghiệp; thiếu 4 tín chỉ tự chọn");
  assert.equal(text([course("MISSING_REQUIRED_COURSE", "A", 9), course("FAILED_COURSE", "B", 7, { isMandatory: true }), elective], 4, 1),
    "Học phần B; Học phần A và 2 mục khác");
});
test("a student only waiting for grades is not told credits are missing", () => {
  assert.equal(text([course("PENDING_REQUIRED_COURSE", "A", 9), { code: "PENDING_ELECTIVE_CREDITS" }], 3, 2), "Chờ điểm 2 học phần");
});
test("a retaken course and a failed elective do not block by name", () => {
  assert.equal(text([course("FAILED_COURSE", "A", 7, { isMandatory: true }), course("PENDING_REQUIRED_COURSE", "A", 7)], 0, 1), "Chờ điểm 1 học phần");
  assert.equal(text([course("FAILED_COURSE", "E", 7, { isMandatory: false })]), "—");
});
test("the elective lines of an older result count once", () => {
  assert.equal(text([elective, elective, { code: "ELECTIVE_CREDITS", result: "FAIL" }], 4), "Thiếu 4 tín chỉ tự chọn");
});
test("other conditions are named, credit totals only when nothing else explains them", () => {
  assert.equal(text([{ code: "NATIONAL_DEFENSE", result: "FAIL" }, { code: "TOTAL_CREDITS", result: "FAIL" }]), "Chưa đạt GDQP-AN");
  assert.equal(text([{ code: "TOTAL_CREDITS", result: "FAIL" }]), "Chưa đủ tín chỉ tích lũy");
  assert.equal(text([{ code: "PHYSICAL_EDUCATION", result: "PENDING" }]), "Chờ xác nhận Giáo dục thể chất");
  assert.equal(text([{ code: "UNKNOWN_REQUIREMENT", result: "NOT_AVAILABLE" }]), "Cần kiểm tra điều kiện");
  assert.equal(blockerSummary({ reasons: null }), "—");
});
```

  Trong `graduation-headline.test.ts` đổi chữ mong đợi thành `Chỉ chờ điểm · còn thiếu 18 tín chỉ`.
- [ ] **Step 2:** Chạy hai tệp. Expected: FAIL.
- [ ] **Step 3:** Viết hai hàm; đổi nhãn `PENDING_GRADE` trong `graduation-headline.ts` thành `Chỉ chờ điểm`.
- [ ] **Step 4:** Chạy lại. Expected: PASS.

### Task 4: Danh sách chỉ còn khóa cuối

**Files:**
- Modify: `apps/frontend/app/(dashboard)/graduation-forecast/page.tsx`, `apps/frontend/lib/graduation-run-view.ts`
- Test: `apps/frontend/tests/final-cohort-view.test.ts` (mới), `apps/frontend/tests/thesis-view.test.ts:33-37`

**Interfaces:**
- Consumes: `studyTimeline`, `blockerSummary` (Task 3), `withTerm`.
- Produces:
  - `finalCohortRuns<T extends { cohortCode?: string | null; assessmentAcademicYear?: string | null; assessmentTermCode?: string | null }>(runs: T[]): T[]` (giữ thứ tự)
  - `runForClass<T extends { id: string }>(runs: T[], classes: Array<{ classId: string | null; evaluationId: string }>, classId: string, current: T | null): T | null`
  - Trong trang: `SCREEN_TABS` có `graduation` "Danh sách", `blocking` "Môn còn vướng", `thesis` "Làm đồ án"; `classFilter` là trạng thái dùng chung cho hai tab đầu (Task 5).

- [ ] **Step 1: Viết test**

```ts
const run = (cohortCode: string, assessmentAcademicYear = "2026-2027", assessmentTermCode = "HK01") =>
  ({ id: cohortCode, cohortCode, assessmentAcademicYear, assessmentTermCode });

test("only the final cohort and overdue cohorts are listed", () => {
  assert.deepEqual(finalCohortRuns([run("K47"), run("K46"), run("K45")]).map(item => item.id), ["K46", "K45"]);
  assert.deepEqual(finalCohortRuns([run("K46", "2025-2026", "HK02")]), []);
});
test("choosing a class moves to the run that holds it, otherwise the run stays", () => {
  const [a, b] = [{ id: "a" }, { id: "b" }];
  const classes = [{ classId: "c2", evaluationId: "b" }];
  assert.equal(runForClass([a, b], classes, "c2", a), b);
  assert.equal(runForClass([a, b], classes, "all", a), a);
  assert.equal(runForClass([a], classes, "c2", a), a);
  assert.equal(runForClass([a, b], [{ classId: "c2", evaluationId: "a" }, ...classes], "c2", b), b);
});
test("the graduation screen is the final-cohort screen", () => {
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  assert.match(page, /\{ id: "graduation", label: "Danh sách" \},\s*\{ id: "blocking", label: "Môn còn vướng" \},\s*\{ id: "thesis", label: "Làm đồ án" \}/);
  assert.match(page, /finalCohortRuns\(runs\)/);
  assert.match(page, /Chưa có khóa năm cuối ở kỳ này/);
  assert.match(page, /Còn vướng gì/);
  assert.match(page, /blockerSummary\(student\)/);
  assert.doesNotMatch(page, /Sinh viên năm 2 - 4|HP đang học|Đang hoàn thiện|Tổng sinh viên|handleCategoryChange/);
});
```

  Sửa `thesis-view.test.ts` cho nhãn tab đầu thành `Danh sách`.
- [ ] **Step 2:** Chạy hai tệp. Expected: FAIL.
- [ ] **Step 3:** Viết `finalCohortRuns`, `runForClass` (đợt đang chọn có lớp đó thì giữ; không thì đợt đầu tiên trong danh sách có lớp đó; không đợt nào có thì giữ).
- [ ] **Step 4:** Sửa trang:
  - bỏ `batchCategory`, `cohortFilter`, các nút nhóm, hàng lọc khóa và `getCohortStudyYearInfo`; thẻ chương trình lấy từ `finalCohortRuns(runs)`; đợt chọn ban đầu là phần tử đầu, không có thì không chọn đợt nào;
  - có đợt nhưng không có khóa cuối: khung "Chưa có khóa năm cuối ở kỳ này" kèm liên kết "Xem Tiến độ đào tạo" (`withTerm("/training-progress", term.value)`, chỉ khi `can("progress.read")`);
  - thẻ đếm: Đủ yêu cầu, Chỉ chờ điểm, Còn thiếu; Chờ bổ sung điều kiện và Cần kiểm tra điều kiện chỉ khi khác 0; bấm thẻ đang chọn thì về "Tất cả"; ô chọn trạng thái liệt kê đúng các mục đó cộng "Tất cả";
  - mọi chữ "Đang hoàn thiện" trong trang (nhãn trạng thái, thẻ, ô chọn, chú thích) thành "Chỉ chờ điểm";
  - cột "HP đang học" thành "Còn vướng gì" (`blockerSummary(student)`, căn trái, rộng tối thiểu đủ đọc);
  - tiêu đề: `advisorPageTitle("Xét tốt nghiệp", …)`, Khoa "Xét tốt nghiệp Khoa", còn lại "Xét tốt nghiệp"; mô tả "Sinh viên khóa cuối ở kỳ đang xem: ai đủ yêu cầu, ai còn vướng gì."; đầu bảng "Danh sách xét: {khóa} • {chương trình}"; tiêu đề khối chọn "Chọn chương trình";
  - `changeTab` giữ `?tab=blocking` và `?tab=thesis`; ở tab `blocking` không dựng bảng danh sách (nội dung do Task 5 gắn vào).
  - Giữ nguyên các dòng mà `load-failures.test.ts`, `graduation-rank-view.test.ts`, `small-screen-fixes.test.ts`, `thesis-view.test.ts` đang kiểm (cột hạng, `uncounted`, `{shownRun && (`, điều kiện tải đợt).
- [ ] **Step 5:** Chạy toàn bộ test frontend. Expected: PASS.

### Task 5: Tab "Môn còn vướng"

**Files:**
- Create: `apps/frontend/components/graduation/BlockingCourses.tsx`, `apps/frontend/lib/graduation-blocking-view.ts`
- Modify: `apps/frontend/app/(dashboard)/graduation-forecast/page.tsx`
- Test: `apps/frontend/tests/graduation-blocking-view.test.ts` (mới)

**Interfaces:**
- Consumes: API và kiểu `BlockingRow`, `classes` của Task 2; `runForClass`, `classFilter` (Task 4).
- Produces:
  - `blockingUrl(termId: string | null | undefined, classId: string, format?: "xlsx"): string`
  - `<BlockingCourses term={TermOption | null} classId={string} onClassChange={(classId: string, classes) => void} />`

- [ ] **Step 1: Viết test**

```ts
test("the blocking address carries only the filters that are set", () => {
  assert.equal(blockingUrl(null, "all"), "/api/v1/graduation-evaluations/blocking-courses");
  assert.equal(blockingUrl("t1", "c1"), "/api/v1/graduation-evaluations/blocking-courses?assessmentAcademicTermId=t1&classId=c1");
  assert.equal(blockingUrl("t1", "all", "xlsx"), "/api/v1/graduation-evaluations/blocking-courses/export?assessmentAcademicTermId=t1&format=xlsx");
});
test("a failed or stale blocking list shows no earlier figures", () => {
  const list = read("components/graduation/BlockingCourses.tsx");
  assert.match(list, /const current = loaded\?\.key === requestKey \? loaded : null;/);
  assert.match(list, /controller\.abort\(\)/);
  for (const message of ["Thử lại", "Chưa có đợt xét tốt nghiệp ở", "Chưa có khóa năm cuối ở kỳ này", "Không còn học phần hay nhóm tự chọn nào bị vướng.",
    "Chưa đạt, chưa đăng ký lại", "Đang học lại hoặc chờ điểm"]) assert.ok(list.includes(message), message);
  assert.match(list, /aria-expanded=/);
  assert.match(list, /can\("graduation\.export"\)/);
  assert.match(read("app/(dashboard)/graduation-forecast/page.tsx"), /<BlockingCourses key=\{chosen\?\.id \?\? "latest"\}/);
});
```

- [ ] **Step 2:** Chạy. Expected: FAIL.
- [ ] **Step 3:** Viết `blockingUrl`; viết thành phần theo mẫu tải của `ThesisList.tsx`: ô chọn lớp (từ `classes`, gộp các mục cùng `classId` và cộng `count`), nút "Xuất Excel", một bảng với cột "Học phần / yêu cầu" (mã và tên, học kỳ CTĐT), "Chưa đạt, chưa đăng ký lại", "Đang học lại hoặc chờ điểm"; bấm dòng mở ngay bên dưới danh sách sinh viên (họ tên, MSSV, lớp, tình trạng); bảng `whitespace-nowrap` trong khung cuộn ngang.
- [ ] **Step 4:** Gắn vào trang: `onClassChange` đặt `classFilter`, về trang 1, và `setSelectedRun(runForClass(finalRuns, classes, classId, selectedRun))` mà không xóa lớp vừa chọn. Kỳ hè và `!termReady` giữ cách xử lý hiện có.
- [ ] **Step 5:** Chạy toàn bộ test frontend. Expected: PASS.

### Task 6: Chi tiết gọn và "Xem tiến độ"

**Files:**
- Create: `apps/frontend/lib/graduation-detail-view.ts`, `apps/frontend/components/graduation/GraduationStudentSummary.tsx`, `…/GraduationTranscript.tsx`, `apps/frontend/components/training-progress/LinkedStudentProgress.tsx`
- Modify: `apps/frontend/components/graduation/ForecastDetail.tsx` (chuyển khối bảng điểm, dòng 635-676 và 1678-1846, sang `GraduationTranscript`), `apps/frontend/app/(dashboard)/graduation-forecast/page.tsx` (cửa sổ chi tiết), `apps/frontend/app/(dashboard)/training-progress/page.tsx`, `apps/frontend/lib/student-progress-context.ts`
- Test: `apps/frontend/tests/graduation-detail-view.test.ts` (mới), `apps/frontend/tests/student-progress-context.test.ts`

**Interfaces:**
- Consumes: kiểu `Forecast`, `StudentInfo`, `AdditionalRequirement`, `StudentGrade` của `ForecastDetail`; `graduationBlockers` (Task 3); `forecastHeadline`, `rankText`, `withTerm`.
- Produces:
  - `missingCourseRows(courses: Course[]): Array<{ courseCode: string; courseName: string; credits: number; semesterNo: number | null; state: string }>` (nhận `forecast.missingRequiredCourses`; học kỳ là `schedule.semesterNo` nếu có, không thì `semesterNo`; người đang học lại đã mang `state` là `no_score`)
  - `openConditions(requirements: AdditionalRequirement[]): Array<{ ruleCode: string; name: string; state: string; reason: string | null }>`
  - `creditsText(completed: number | null | undefined, required: number | null | undefined): string`
  - `linkedStudentId(search: string): string | null` và `progressHref(studentId: string, termValue: string | null): string` (trong `student-progress-context.ts`)
  - `<GraduationTranscript grades={StudentGrade[]} />`, `<GraduationStudentSummary forecast student requirements progressHref={string | null} />`

- [ ] **Step 1: Viết test**

```ts
const course = (courseCode: string, semesterNo: number | null, state: string) =>
  ({ courseId: courseCode, courseCode, courseName: courseCode, credits: 3, requirementType: "Bắt buộc", state, semesterNo, schedule: null }) as never;

test("missing courses are ordered by semester, unknown ones last", () => {
  const rows = missingCourseRows([course("B", null, "not_completed"), course("A", 9, "failed"), course("C", 7, "no_score")]);
  assert.deepEqual(rows.map(row => [row.courseCode, row.state]),
    [["C", "Đang học hoặc chờ điểm"], ["A", "Chưa đạt"], ["B", "Chưa học"]]);
});
test("only conditions still open are listed", () => {
  const rule = (ruleCode: string, result: string) => ({ ruleCode, ruleName: ruleCode, category: "OUTPUT", result });
  assert.deepEqual(openConditions([rule("TOTAL_CREDITS", "PENDING"), rule("CUMULATIVE_GPA", "PASS"), rule("PROGRAM_COMPLETION", "FAIL"),
    rule("WHOLE_COURSE_TRAINING", "FAIL"), rule("LEGAL", "NOT_AVAILABLE")]).map(item => [item.ruleCode, item.state]),
    [["TOTAL_CREDITS", "Đang chờ"], ["LEGAL", "Chưa thể đánh giá"]]);
});
test("unknown credits are not zero", () => {
  assert.equal(creditsText(null, 150), "Chưa xác định");
  assert.equal(creditsText(130, 150), "130 / 150 TC");
  assert.equal(creditsText(130, null), "130 TC");
});
test("the detail is short and leads to the progress screen", () => {
  const summary = read("components/graduation/GraduationStudentSummary.tsx");
  for (const used of ["forecastHeadline(", "missingCourseRows(", "openConditions(", "PendingRegistrations", "Hạng dự kiến", "Xem tiến độ"]) assert.ok(summary.includes(used), used);
  assert.doesNotMatch(summary, /requiredCoursesBreakdown|electiveOptions/);
  const page = read("app/(dashboard)/graduation-forecast/page.tsx");
  assert.match(page, /<GraduationStudentSummary/);
  assert.match(page, /<GraduationTranscript/);
  assert.doesNotMatch(page, /<ForecastDetail/);
  assert.match(read("components/graduation/ForecastDetail.tsx"), /<GraduationTranscript grades=\{grades\}/);
});
```

```ts
// student-progress-context.test.ts
const id = "11111111-1111-4111-8111-111111111111";
assert.equal(linkedStudentId(`?student=${id}&term=2026-2027-HK01`), id);
for (const search of ["", "?student=abc", "?student=", `?student=${id}/x`]) assert.equal(linkedStudentId(search), null);
assert.equal(progressHref(id, "2026-2027-HK01"), `/training-progress?student=${id}&term=2026-2027-HK01`);
assert.equal(progressHref(id, null), `/training-progress?student=${id}`);
assert.match(read("app/(dashboard)/training-progress/page.tsx"), /<LinkedStudentProgress/);
```

- [ ] **Step 2:** Chạy hai tệp. Expected: FAIL.
- [ ] **Step 3:** Viết các hàm thuần. `openConditions` bỏ dòng `PASS`, `PROGRAM_COMPLETION`, `WHOLE_COURSE_TRAINING`, `WHOLE_COURSE_TRAINING_CONFIG`; `FAIL` là "Chưa đạt", `PENDING` là "Đang chờ", `NOT_AVAILABLE` là "Chưa thể đánh giá".
- [ ] **Step 4:** Chuyển bảng điểm (trạng thái lọc và JSX) sang `GraduationTranscript`, không đổi chữ hay cách lọc; `ForecastDetail` gọi nó.
- [ ] **Step 5:** Viết `GraduationStudentSummary`, theo thứ tự: câu kết luận (`actionCount` = số mục `blocking`, `isOngoing: false`); tín chỉ tích lũy (`creditsText` của `forecast.summary`; giữ cách `ForecastDetail` quyết định khi nào chưa có dữ liệu tín chỉ), GPA, hạng dự kiến (chỉ khi có); đăng ký đang chờ; điều kiện chưa đạt và đang chờ; "Còn thiếu N tín chỉ tự chọn" kèm các nhóm `remainingCredits > 0`; bảng học phần bắt buộc còn thiếu; liên kết "Xem tiến độ" khi `progressHref` khác `null`. Phần nào không có mục thì bỏ cả khối.
- [ ] **Step 6:** Cửa sổ ở trang: hai nút "Điều kiện" và "Bảng điểm" dùng `studentModalTab`; "Bảng điểm" dựng `GraduationTranscript` với `grades` đã lọc như hiện nay. `progressHref` chỉ truyền khi `can("progress.read")`.
- [ ] **Step 7:** Viết `LinkedStudentProgress` (đọc `useSearchParams`, mở `Modal` tiêu đề "Tiến độ học tập" chứa `StudentProgressDetail` với `showStudentHeader`, `academicTermId` của kỳ đang chọn; đóng thì `router.replace` bỏ riêng tham số `student`); gắn trong `TermProgress` khi `term.ready`.
- [ ] **Step 8:** Chạy toàn bộ test frontend. Test cũ đọc phần đã chuyển khỏi `ForecastDetail` thì trỏ sang tệp mới, giữ nguyên điều đang kiểm. Expected: PASS.

### Task 7: Thẻ Tổng quan và tên "Xét tốt nghiệp"

**Files:**
- Modify (frontend): `lib/dashboard-cards.ts`, `app/(dashboard)/dashboard/page.tsx:420-440`, `components/Sidebar.tsx:133`, `components/Breadcrumb.tsx:20`, `app/(dashboard)/graduation-forecast/layout.tsx`, `app/(dashboard)/rbac/page.tsx` (dòng 241, 243, 378-394), `lib/data-sync.ts:25`, `components/settings/DataSyncPanel.tsx:141`, `components/training-progress/CompletionProgressTab.tsx:564`, `components/warnings/WarningStudentDetailModal.tsx`, `components/warnings/WarningVerification.tsx`
- Modify (backend): `lib/auth/data-scope.ts:350`, `lib/services/academic-warning-evidence.ts:79,132-134`, `app/api/v1/graduation-evaluations/[evaluationId]/route.ts:13`, `…/[evaluationId]/export/route.ts:50`
- Test: `apps/frontend/tests/dashboard-cards.test.ts`, `apps/frontend/tests/graduation-name.test.ts` (mới)

**Interfaces:**
- Consumes: `metrics.graduationForecastRate` của Task 1.
- Produces: `CardView` thêm `unit?: string`; `forecastCardView` trả số đủ yêu cầu.

- [ ] **Step 1: Viết test** — thay hai test thẻ có số trong `dashboard-cards.test.ts`:

```ts
const forecast = (extra: object) => forecastCardView({ metrics: { graduationForecastRate:
  { status: "available", value: 73, eligible: 0, pendingGrade: 76, incomplete: 28, conditional: 0, cannotDetermine: 0, ...extra } } });

test("the forecast card leads with the students who meet every requirement", () => {
  assert.deepEqual(forecast({}), { value: "0", unit: "đủ yêu cầu", caption: "76 chỉ chờ điểm · 28 còn thiếu" });
  assert.equal(forecast({ conditional: 2, cannotDetermine: 1 }).caption, "76 chỉ chờ điểm · 28 còn thiếu · 2 chờ bổ sung · 1 cần kiểm tra");
});
```

```ts
// graduation-name.test.ts
test("no screen still calls the page a forecast", () => {
  for (const root of ["app", "components", "lib"]) {
    for (const file of fs.readdirSync(root, { recursive: true, encoding: "utf8" }).filter(name => /\.tsx?$/.test(name))) {
      assert.doesNotMatch(fs.readFileSync(`${root}/${file}`, "utf8"), /dự kiến tốt nghiệp|dự báo tốt nghiệp/i, `${root}/${file}`);
    }
  }
});
```

- [ ] **Step 2:** Chạy hai tệp. Expected: FAIL, liệt kê tệp còn chữ cũ.
- [ ] **Step 3:** Sửa `forecastCardView` (bỏ `scopeLabel` ở kiểu `Metric` và ở `dashboard/page.tsx:35`); thẻ Tổng quan hiện `unit` cạnh số lớn, tiêu đề "Xét tốt nghiệp", gợi ý "Nhấn để xem Xét tốt nghiệp".
- [ ] **Step 4:** Đổi chữ ở các tệp trên thành "Xét tốt nghiệp" (câu thường: "xét tốt nghiệp", ví dụ "Chưa tải được chi tiết xét tốt nghiệp."; "Xem danh sách xét tốt nghiệp"; "kết quả xét tốt nghiệp"). Không đổi `graduation-export.ts`, `evaluationName`, `prisma/seed.ts`.
- [ ] **Step 5:** Chạy toàn bộ test hai phần. Expected: PASS.

### Task 8: Kiểm toàn bộ, đối chiếu trên bản sao, báo cáo

**Files:**
- Modify: `docs/USER_GUIDE.md` (phần tốt nghiệp), `docs/superpowers/plans/2026-11-28-sua-theo-danh-gia-vai.md` (trạng thái đợt K)
- Create: `docs/reports/KET_QUA_SUA_DOT_K_<ngày>.md`

- [ ] **Step 1:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` cho cả backend và frontend; hoàn nguyên `next-env.d.ts`. Expected: test đạt, không lỗi lint mới.
- [ ] **Step 2:** Chạy bản mới trên bản sao, `node plan-k-snapshot.js after-k`, so với `baseline-k`. Expected: chỉ số của thẻ tốt nghiệp đổi; số đợt xét, trạng thái, cảnh báo, can thiệp giữ nguyên.
- [ ] **Step 3:** Đối chiếu nghiệm thu bằng API và `blocking.txt`, kỳ HK01 2026-2027: thẻ Tổng quan "0 đủ yêu cầu · 76 chỉ chờ điểm · 28 còn thiếu"; hai thẻ chương trình K46 cộng đúng 104 = 0 + 76 + 28; `blocking-courses` khớp cả hai số của từng mã với `blocking.txt` (gồm 15 / 89, 9 / 0, 6 / 98). Tệp Excel mở được, số dòng bằng tổng sinh viên trong các yêu cầu.
- [ ] **Step 4:** Xem giao diện ở 1440 và 375 px: ba tab; chọn lớp ở Môn còn vướng rồi về Danh sách; chi tiết một sinh viên còn thiếu và một chỉ chờ điểm; "Xem tiến độ" mở đúng người, đóng cửa sổ thì trang còn dùng được; cố vấn mở `?student=` của sinh viên ngoài lớp thì chỉ thấy lời báo của máy chủ; vai cố vấn lớp chưa tới năm cuối và vai Khoa; một kỳ không có khóa cuối; cửa sổ tốt nghiệp ở trang Cảnh báo vẫn mở được. Ảnh dùng trong báo cáo không có tên hay mã sinh viên.
- [ ] **Step 5:** Tắt máy chủ kiểm, xóa bản sao, dừng cụm CSDL. Ghi báo cáo (đã sửa, số trước sau, chưa kiểm).
