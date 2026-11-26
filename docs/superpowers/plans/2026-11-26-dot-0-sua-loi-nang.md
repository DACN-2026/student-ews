# Đợt 0 — Sửa lỗi nặng và chuỗi cảnh báo: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sửa E01, E02, E03, E06, lỗi chọn kỳ hè và E29, để giao diện không còn hiện số sai và hồ sơ sinh viên hiện đúng chuỗi cảnh báo.

**Architecture:** Phần tính được tách thành hàm thuần có test (backend `lib/`, frontend `lib/`), trang và service chỉ gọi lại. E29 dùng một bộ phân loại quyết định CommonJS (lệnh nạp và backend cùng gọi) và một bộ đếm chuỗi trong `lib/academic-timeline/`, tính khi đọc, không thêm bảng.

**Tech Stack:** Next.js 16.3.4, React 19, TypeScript, Prisma, PostgreSQL, `node:test` qua `tsx`.

**Spec:** `docs/superpowers/specs/2026-11-26-dong-thoi-gian-hoc-vu-design.md` (mục 4.1, 4.2, 7, 9). Mã lỗi: `docs/reports/KET_QUA_KIEM_THU_2026-11-26.md`.

## Global Constraints

- Không đổi ngưỡng Điều 18. Không sửa đợt đánh giá đã lưu; tính lại luôn tạo đợt mới.
- Không thêm bảng, không migration. Không chạy lệnh ghi vào CSDL `cntt-portal`; chỉ ghi vào bản sao kiểm thử.
- "Chưa đánh giá", "Chưa có đợt", "Chưa đủ căn cứ" không bao giờ hiện thành 0.
- Kết quả hệ thống tính luôn ghi "Dự kiến, chưa phải quyết định".
- Chữ trên giao diện bằng tiếng Việt, đúng nguyên văn trong kế hoạch này.
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js (`AGENTS.md`).
- Làm trên nhánh `claude/system-testing-plan-2c403d` trong worktree. Không push.
- Commit đứng tên Cookie, không thêm dòng `Co-Authored-By` hay "Generated with":
  `GIT_COMMITTER_NAME=Cookie1109 GIT_COMMITTER_EMAIL=2312708@dlu.edu.vn git commit --author="Cookie1109 <2312708@dlu.edu.vn>" -m "<thông điệp>"`
- Lệnh test backend (trong `apps/backend`): `node scripts/run-tests.cjs <tệp...>`. Tệp test mới phải thêm vào danh sách trong `scripts/run-tests.cjs`.
- Lệnh test frontend (trong `apps/frontend`): `node --require ../../scripts/node-platform-shim.cjs --import tsx --test tests/<tệp>`.

## Quy tắc chốt thêm khi lập kế hoạch (spec chưa nói rõ, cần người duyệt biết)

1. Kỳ nghỉ được duyệt: chuỗi **bỏ qua và nối tiếp**. Cứu xét: **giữ số lần, gắn nhãn "đã cứu xét"** (đề xuất ở spec mục 10, coi là đã duyệt cùng thiết kế).
2. Kỳ chính đã chốt gần nhất chưa ban hành mà hệ thống tính **không chạm** tiêu chí: chuỗi hiện tại là 0, nhưng vẫn hiện số lần theo quyết định đã có.
3. "Kỳ đã chốt" = kỳ chính trước kỳ hiện tại và đã có GPA kỳ trong dữ liệu. "Kết quả hệ thống tính" = kết quả chính thức hoàn tất mới nhất của sinh viên ở kỳ đó.
4. Hồ sơ sinh viên dùng mốc 3. Mốc 2 theo TB1270 chỉ áp dụng khi đợt đánh giá là HK02 2024–2025, như mã hiện có.
5. Còn kỳ chính chưa ban hành nằm giữa quyết định gần nhất và kỳ đang xét: không nối hai đoạn, ghi "chưa đủ căn cứ".

## Review Focus

1. Một phần sinh viên đã đánh giá, phần còn lại chưa → thẻ hiện số kèm "N chưa đánh giá" (Task 3, 4).
2. Chọn kỳ hè không có kỳ chính liền trước trong dữ liệu → lời giải thích, không lỗi (Task 3).
3. Quyết định đã xoá `[Xóa quyết định …]` và dòng chỉ cứu xét → không tính lần cảnh báo (Task 5).
4. Sinh viên không có kết quả đợt ở kỳ chưa ban hành (đã rời trường, ngoài phạm vi) → "Chưa đủ căn cứ", không phải 0 (Task 6, 9).
5. Đợt đã lưu trước thay đổi không bị báo "dữ liệu đã đổi" chỉ vì có trường mới (Task 7).

---

### Task 1: E01 — hộp thoại "Chạy đánh giá đợt mới"

**Files:**
- Create: `apps/frontend/lib/graduation-run-options.ts`
- Modify: `apps/frontend/app/(dashboard)/graduation-forecast/page.tsx` (`openRunModal` ~299–309; 4 ô chọn ~1165–1235)
- Test: `apps/frontend/tests/graduation-run-options.test.ts`

**Interfaces — Produces:**
- `RunCohort {id, cohortCode, cohortName}`, `RunProgram {id, programCode, programName}`, `RunTerm {id, termCode, termName, isCurrent?, isSummer?}`, `RunYear {id, yearCode, isCurrent?, terms: RunTerm[]}`
- `cohortOptionLabel(c)`, `programOptionLabel(p)`, `termOptionLabel(t)` → `string`
- `defaultTermId(year?: RunYear): string`
- `graduationRunDefaults(cohorts, programs, years): {cohortId, programId, yearId, termId}`

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { cohortOptionLabel, programOptionLabel, termOptionLabel, graduationRunDefaults } from "../lib/graduation-run-options";

const cohort = { id: "c", cohortCode: "K48", cohortName: "Khóa 48" };
const program = { id: "p", programCode: "CQ22CT", programName: "Công nghệ thông tin" };
const term = (id: string, over = {}) => ({ id, termCode: "HK01", termName: "Học kỳ 1", isCurrent: false, isSummer: false, ...over });

test("graduation run options read the API field names", () => {
  assert.equal(cohortOptionLabel(cohort), "K48 - Khóa 48");
  assert.equal(programOptionLabel(program), "CQ22CT - Công nghệ thông tin");
  assert.equal(termOptionLabel(term("t")), "HK01 - Học kỳ 1");
});

test("defaults pick the current year and term, otherwise the first main term", () => {
  const old = { id: "y25", yearCode: "2025-2026", terms: [term("old-summer", { isSummer: true }), term("old-main")] };
  const current = { id: "y26", yearCode: "2026-2027", isCurrent: true, terms: [term("a"), term("b", { isCurrent: true })] };
  assert.deepEqual(graduationRunDefaults([cohort], [program], [old, current]), { cohortId: "c", programId: "p", yearId: "y26", termId: "b" });
  assert.equal(graduationRunDefaults([cohort], [program], [old]).termId, "old-main");
  assert.deepEqual(graduationRunDefaults([], [], []), { cohortId: "", programId: "", yearId: "", termId: "" });
});
```

- [ ] **Step 2:** Chạy `... --test tests/graduation-run-options.test.ts`. Mong đợi: FAIL (không tìm thấy mô-đun).
- [ ] **Step 3:** Viết `graduation-run-options.ts`. Trang: `openRunModal` dùng `graduationRunDefaults`; đổi năm học thì `setSelectedTerm(defaultTermId(năm mới))`; 4 ô chọn dùng 3 hàm nhãn và `y.yearCode`.
- [ ] **Step 4:** Chạy lại test (PASS) và `npm run typecheck` trong `apps/frontend` (0 lỗi).
- [ ] **Step 5:** Commit `Sua E01: o chon dot xet tot nghiep doc dung ten truong`.

---

### Task 2: E06 — loại môn và giờ học ở chi tiết CTĐT

**Files:**
- Create: `apps/frontend/lib/course-requirement.ts`
- Modify: `apps/frontend/app/(dashboard)/academics/training-programs/[id]/page.tsx` (biểu mẫu ~75–160, lọc ~255–262, thống kê ~290–297, ô chọn ~481–488, dòng bảng ~570–582, ô nhập ~780–822)
- Test: `apps/frontend/tests/course-requirement.test.ts`

**Interfaces — Produces:**
- `requirementKind(value?: string | null): "mandatory" | "elective" | "unknown"`
- `requirementLabel(value?: string | null): string`
- `formatCourseHours(theory?: number | null, practice?: number | null): string`

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { formatCourseHours, requirementKind, requirementLabel } from "../lib/course-requirement";

test("both source spellings of a requirement type mean the same thing", () => {
  for (const v of ["Bắt Buộc", "bắt buộc", "mandatory", "compulsory"]) assert.equal(requirementKind(v), "mandatory");
  for (const v of ["Tự Chọn", "elective", "optional"]) assert.equal(requirementKind(v), "elective");
  assert.equal(requirementKind(""), "unknown");
  assert.equal(requirementLabel("mandatory"), "Bắt buộc");
  assert.equal(requirementLabel("elective"), "Tự chọn");
  assert.equal(requirementLabel("Đồ án"), "Đồ án");
  assert.equal(requirementLabel(null), "Chưa rõ");
});

test("missing hours are shown as missing, never filled in", () => {
  assert.equal(formatCourseHours(null, null), "—");
  assert.equal(formatCourseHours(null, 30), "— / 30h");
  assert.equal(formatCourseHours(45, 0), "45h / 0h");
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Viết lib rồi dùng trong trang:
  - Ô lọc có giá trị `all | mandatory | elective`, so bằng `requirementKind`.
  - Số môn và tín chỉ bắt buộc, tự chọn đếm theo `requirementKind`; loại `unknown` không tính vào bên nào (tự chọn không còn là "tổng trừ bắt buộc").
  - Nhãn, màu và ô giờ dùng `requirementLabel`, `requirementKind`, `formatCourseHours`.
  - Biểu mẫu: `theoryHours`, `practiceHours` kiểu `number | null`, mặc định `null`, ô trống gửi `null`; mở sửa thì đổi `mandatory`/`elective` thành "Bắt Buộc"/"Tự Chọn", giá trị `unknown` giữ nguyên.
- [ ] **Step 4:** Test PASS, `npm run typecheck` 0 lỗi.
- [ ] **Step 5:** Commit `Sua E06: hien dung loai hoc phan va gio hoc`.

---

### Task 3: E02, E03, kỳ hè — số liệu tổng quan ở backend

**Files:**
- Create: `apps/backend/lib/services/dashboard-period.ts`
- Modify: `apps/backend/lib/services/dashboard.ts` (`unavailableMetric` ~47; trước lệnh gọi báo cáo cảnh báo ~204; khối tốt nghiệp ~684–745; đối tượng trả về ~756–970)
- Test: `apps/backend/tests/dashboard-period.test.ts`; sửa `apps/backend/scripts/run-tests.cjs`

**Interfaces — Produces** (Task 4 đọc các trường này từ API):
- `SummerAnchor { academicTermId, academicYear, termCode, label }`
- `summerScope(termId: string, terms, years): null | { anchor: SummerAnchor | null; reason: string }` — `terms` có `{id, academicYearId, sTermOrder, sTermCode, sIsSummer}`, `years` có `{id, sYearCode}`; kỳ neo là kỳ chính liền trước (`buildAcademicTermLinks`).
- `warningStudentsMetric({red, yellow, evaluated, scoped})`
- `graduationForecastCounts(rows: {finalStatus, cohortId}[], cohortCodes: Map<string,string>, hasCohortFilter: boolean): null | {total, onTime, conditional, incomplete, cannotDetermine, scopeLabel?}` — giữ nguyên cách lọc khóa tốt nghiệp hiện có.

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { graduationForecastCounts, summerScope, warningStudentsMetric } from "../lib/services/dashboard-period";
import { DashboardService } from "../lib/services/dashboard";
import { ReportsService } from "../lib/services/reports";
import { prisma } from "../lib/prisma";

const years = [{ id: "y25", sYearCode: "2024-2025" }];
const terms = [1, 2, 3].map(order => ({ id: `hk${order}`, academicYearId: "y25", sTermOrder: order, sTermCode: `HK0${order}`, sIsSummer: order === 3 }));

test("a summer term points at the preceding main term", () => {
  assert.equal(summerScope("hk2", terms, years), null);
  assert.deepEqual(summerScope("hk3", terms, years), { reason: "Xét theo kỳ chính HK02 2024-2025",
    anchor: { academicTermId: "hk2", academicYear: "2024-2025", termCode: "HK02", label: "HK02 2024-2025" } });
  assert.deepEqual(summerScope("hk3", [terms[2]], years), { reason: "Kỳ hè không xét cảnh báo", anchor: null });
});

test("E03: nobody evaluated is not zero warnings", () => {
  assert.deepEqual(warningStudentsMetric({ red: 0, yellow: 0, evaluated: 0, scoped: 622 }), { value: null, status: "unavailable", reason: "Chưa đánh giá" });
  assert.deepEqual(warningStudentsMetric({ red: 2, yellow: 3, evaluated: 600, scoped: 622 }),
    { value: 5, numerator: 5, denominator: 622, status: "available", evaluated: 600, unassessed: 22 });
  assert.equal(warningStudentsMetric({ red: 0, yellow: 0, evaluated: 10, scoped: 10 }).value, 0);
});

test("E02: no graduation evaluation gives no forecast", () => {
  const codes = new Map([["a", "K46"], ["b", "K48"]]);
  const rows = [{ finalStatus: "EXPECTED_ELIGIBLE", cohortId: "a" }, { finalStatus: "NOT_ELIGIBLE", cohortId: "b" }];
  assert.equal(graduationForecastCounts([], codes, false), null);
  assert.deepEqual(graduationForecastCounts(rows, codes, false),
    { total: 1, onTime: 1, conditional: 0, incomplete: 0, cannotDetermine: 0, scopeLabel: "Khóa tốt nghiệp" });
  assert.equal(graduationForecastCounts(rows, codes, true)?.total, 2);
});

test("selecting a summer term never asks the warning report for that term", async context => {
  const cleanup: Array<() => void> = [];
  const mock = (target: object, key: string, value: unknown) => { const record = target as Record<string, unknown>, old = record[key]; record[key] = value; cleanup.push(() => { record[key] = old; }); };
  context.after(() => cleanup.reverse().forEach(restore => restore()));
  mock(prisma.academicTerm, "findFirst", async () => ({ ...terms[2] }));
  mock(prisma.academicTerm, "findMany", async () => terms);
  mock(prisma.academicYear, "findFirst", async () => years[0]);
  mock(prisma.academicYear, "findMany", async () => years);
  mock(prisma.student, "findMany", async () => []);
  mock(ReportsService, "academicWarningStudents", async () => { throw new Error("REPORT_CALLED"); });
  await DashboardService.getSummary({ academicTermId: "hk3" }).catch(error => assert.doesNotMatch(String(error.message), /REPORT_CALLED/));
});
```

- [ ] **Step 2:** Chạy `node scripts/run-tests.cjs tests/dashboard-period.test.ts`. Mong đợi: FAIL.
- [ ] **Step 3:** Viết `dashboard-period.ts` và nối vào `getSummary`:
  - Kỳ chọn là kỳ hè: không gọi `ReportsService.academicWarningStudents` (dùng đối tượng rỗng sẵn có).
  - `metrics.warningStudents` và `metrics.graduationForecastRate`: kỳ hè → `unavailable` với `reason` của `summerScope`; hết quyền cảnh báo → giữ như cũ; còn lại theo hai hàm trên, tốt nghiệp rỗng → `reason: "Chưa có đợt"`. Metric tốt nghiệp có dữ liệu mang thêm `scopeLabel`.
  - **Xoá nhánh dự phòng gán `scheduleAll` cho tốt nghiệp.** `graduationForecast` và `dataContext.graduationForecast` không có số khi không có đợt (`graduationForecast: null`; context chỉ còn `academicTermId`, `reason`, `anchor`).
  - Kỳ hè: `dataContext.warnings = {code: "summer_term", label: reason, anchor}`, `academicWarnings: null`, `summerContext.anchor`.
  - Kỳ hè hoặc `evaluated === 0`: bỏ `counts.red/yellow/green/evaluated/unassessed`; `topClasses` và `warningByClass` là `[]`.
- [ ] **Step 4:** Chạy `node scripts/run-tests.cjs tests/dashboard-period.test.ts tests/dashboard-historical-scope.test.ts` (PASS) và `npm run typecheck` (0 lỗi).
- [ ] **Step 5:** Commit `Sua E02, E03 va ky he o du lieu tong quan`.

---

### Task 4: E02, E03, kỳ hè — thẻ tổng quan ở giao diện

**Files:**
- Create: `apps/frontend/lib/dashboard-cards.ts`
- Modify: `apps/frontend/app/(dashboard)/dashboard/page.tsx` (~183–200, banner hè ~400–412, thẻ ~478–512)
- Test: `apps/frontend/tests/dashboard-cards.test.ts`

**Interfaces:**
- Consumes: `metrics.warningStudents`, `metrics.graduationForecastRate`, `counts`, `dataContext.warnings.anchor`, `summerContext.anchor` (Task 3).
- Produces: `CardView {value: string; caption: string; anchor?: {academicYear, termCode, label}}`, `warningCardView(summary)`, `forecastCardView(summary)`.

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { forecastCardView, warningCardView } from "../lib/dashboard-cards";

const anchor = { academicYear: "2024-2025", termCode: "HK02", label: "HK02 2024-2025", academicTermId: "t" };

test("unassessed and summer periods show a reason, not zero", () => {
  assert.deepEqual(warningCardView({ metrics: { warningStudents: { status: "unavailable", value: null, reason: "Chưa đánh giá" } } }),
    { value: "—", caption: "Chưa đánh giá" });
  const summer = warningCardView({ metrics: { warningStudents: { status: "unavailable", value: null, reason: "Xét theo kỳ chính HK02 2024-2025" } }, summerContext: { anchor } });
  assert.equal(summer.anchor?.termCode, "HK02");
  assert.deepEqual(forecastCardView({ metrics: { graduationForecastRate: { status: "unavailable", value: null, reason: "Chưa có đợt" } } }),
    { value: "—", caption: "Chưa có đợt" });
  assert.equal(warningCardView(null).value, "—");
});

test("evaluated periods keep their numbers and say how many are missing", () => {
  assert.deepEqual(warningCardView({ metrics: { warningStudents: { status: "available", value: 5, unassessed: 22 } }, counts: { red: 2, yellow: 3 } }),
    { value: "5", caption: "2 Đỏ · 3 Vàng · 22 chưa đánh giá" });
  assert.deepEqual(forecastCardView({ metrics: { graduationForecastRate: { status: "available", value: 73.0769, numerator: 76, denominator: 104, scopeLabel: "Khóa tốt nghiệp" } } }),
    { value: "73.1%", caption: "76/104 SV · Khóa tốt nghiệp" });
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Viết lib. Trang dùng `CardView` cho hai thẻ; có `anchor` thì hiện nút `Xem {label}` đặt bộ lọc `academicYear`, `termCode` (thẻ tốt nghiệp: nút chặn sự kiện bấm của thẻ). Banner kỳ hè thêm câu "Cảnh báo và tốt nghiệp xét theo kỳ chính {label}." kèm cùng nút. Thanh lỗi và nút "Thử lại" giữ nguyên.
- [ ] **Step 4:** Test PASS, `npm run typecheck` 0 lỗi.
- [ ] **Step 5:** Commit `Hien trang thai chua danh gia, chua co dot va ky he tren tong quan`.

---

### Task 5: E29a — một bộ phân loại quyết định và cờ cảnh báo

**Files:**
- Create: `apps/backend/lib/academic-decision-classifier.cjs`, `apps/backend/scripts/backfill-warning-flags.cjs`
- Modify: `apps/backend/lib/services/academic-standing-rules.ts` (~39–66), `apps/backend/scripts/import-apidog-data.cjs` (~1019–1034), `apps/backend/package.json` (script `db:backfill-warning-flags`)
- Test: `apps/backend/tests/decision-classifier.test.ts`; sửa `scripts/run-tests.cjs`

**Interfaces — Produces:**
- `classifyDecision({name, typeName, fullText}): "ACADEMIC_WARNING" | "REPRIEVE" | "APPROVED_LEAVE" | "RETURNED" | "LEFT_PROGRAM" | "TRANSFER_IN" | "CLASS_CHANGE" | "MAJOR_CHANGE" | "ADMISSION" | "DISCIPLINE" | "REVOKED" | "OTHER"`
- `isRevokedDecision({name?, typeName?, fullText?}): boolean`
- `isOfficialWarningDecision({number, signedAt, name, typeName, fullText, review?}): boolean` — `signedAt` là chuỗi ISO hoặc `null`.
- `planWarningFlagChanges(rows): {set: string[]; clear: string[]}` — mỗi dòng `{id, sDecisionNumber, sSignDate, sDecisionName, sFullText, typeName, sourcePayload, isAcademicWarning}`.
- `standingDecisionEffect`, `isRevokedStandingDecision` giữ chữ ký, gọi bộ phân loại.

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { classifyDecision, isOfficialWarningDecision } from "../lib/academic-decision-classifier.cjs";
import { standingDecisionEffect } from "../lib/services/academic-standing-rules";
import { planWarningFlagChanges } from "../scripts/backfill-warning-flags.cjs";

const d = (fullText: string, typeName = "Quyết định khác", name = typeName) => ({ number: "1/QĐ", signedAt: "2026-02-01", name, typeName, fullText });

test("source decision texts map to one category", () => {
  const cases: Array<[ReturnType<typeof d>, string]> = [
    [d("Cảnh báo học vụ(HK1, 2025-2026)"), "ACADEMIC_WARNING"],
    [d("Cảnh báo học vụ(HK 2, 2024-2025 - Cứu xét HKI, 2025-2026)"), "ACADEMIC_WARNING"],
    [d("Cảnh báo học vụ(Cứu xét HK2, 2025-2026)"), "REPRIEVE"],
    [d("[Xóa quyết định 931/QĐ-ĐHĐL_08082023]", "Quyết định khác", "Nghỉ học tạm thời"), "REVOKED"],
    [d("Chuyển Lớp (CTK45 -> CTK45B)", "Chuyển khóa ngành"), "CLASS_CHANGE"],
    [d("Chuyển ngành (HNK45 -> CTK45B)", "Chuyển khóa ngành"), "MAJOR_CHANGE"],
    [d("Trúng tuyển"), "ADMISSION"],
    [d("Xin thôi học", "Thôi học"), "LEFT_PROGRAM"],
    [d("Chuyển trường đến (CTK45A -> CTK45A)", "Tiếp nhận Chuyển trường"), "TRANSFER_IN"],
    [d("Tiếp nhận học lại (CTK45C -> CTK45C)", "Tiếp nhận Nghỉ học tạm thời"), "RETURNED"],
    [d("Nghỉ học tạm thời(NH 2025-2026) (Nghỉ 2 học kỳ)", "Nghỉ học tạm thời"), "APPROVED_LEAVE"],
  ];
  for (const [decision, category] of cases) assert.equal(classifyDecision(decision), category, decision.fullText);
});

test("only a live, signed, non-appeal warning is an official warning", () => {
  const warning = d("Cảnh báo học vụ(HK1, 2025-2026)");
  assert.equal(isOfficialWarningDecision(warning), true);
  assert.equal(isOfficialWarningDecision({ ...warning, signedAt: null }), false);
  assert.equal(isOfficialWarningDecision(d("Cảnh báo học vụ(Cứu xét HK2, 2025-2026)")), false);
  assert.equal(standingDecisionEffect({ id: "x", termId: "t", ...d("Cảnh báo học vụ(Cứu xét HK2, 2025-2026)") }), "REPRIEVE");
});

test("backfill changes only wrong flags", () => {
  const row = (id: string, sFullText: string, isAcademicWarning: boolean) => ({ id, sDecisionNumber: "1", sSignDate: new Date("2026-02-01"),
    sDecisionName: "Quyết định khác", sFullText, typeName: "Quyết định khác", sourcePayload: {}, isAcademicWarning });
  assert.deepEqual(planWarningFlagChanges([
    row("a", "Cảnh báo học vụ(HK1, 2025-2026)", false), row("b", "Trúng tuyển", true),
    row("c", "Cảnh báo học vụ(HK1, 2025-2026)", true), row("e", "Cảnh báo học vụ(Cứu xét HK2, 2025-2026)", false),
  ]), { set: ["a"], clear: ["b"] });
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Viết bộ phân loại: chuyển nguyên logic nhận diện hiện có (chuẩn hoá chữ, thu hồi, thứ tự chuyển trường đến → tên → tiêu đề trước dấu "(") sang CJS. Thêm: tiêu đề cảnh báo mà phần trước "cứu xét" không nhắc học kỳ nào → `REPRIEVE`; tiêu đề `trúng tuyển`, `chuyển lớp`, `chuyển ngành`, `kỷ luật` → loại tương ứng (xét tiêu đề trước tên loại, vì loại "Chuyển khóa ngành" gồm cả chuyển lớp). `standingDecisionEffect` giữ điều kiện số quyết định, ngày ký và xác minh tay, rồi chỉ trả về 5 hiệu lực đang dùng.
- [ ] **Step 4:** Lệnh nạp đặt `isAcademicWarning` bằng `isOfficialWarningDecision`. Lệnh điền lại: đọc quyết định chưa xoá, tôn trọng `sourcePayload.academicStandingReview.effect`, mặc định chạy thử in `Đặt cờ: N · Bỏ cờ: M (chạy thử, chưa ghi)`, chỉ ghi khi có `--apply` (một giao dịch, chỉ đổi cột cờ); đọc `DATABASE_URL` như lệnh nạp; xuất `planWarningFlagChanges`, chỉ chạy khi `require.main === module`.
- [ ] **Step 5:** Chạy `node scripts/run-tests.cjs tests/decision-classifier.test.ts tests/academic-standing.test.ts tests/decision-recording-period.test.ts tests/student-study-suspension.test.ts tests/student-class-departure.test.ts` (PASS) và `npm run typecheck`.
- [ ] **Step 6:** Commit `Sua E29: mot bo phan loai quyet dinh va danh dau canh bao dung`.

---

### Task 6: E29b — bộ đếm chuỗi cảnh báo

**Files:**
- Create: `apps/backend/lib/academic-timeline/warning-sequence.ts`
- Test: `apps/backend/tests/warning-sequence.test.ts`; sửa `scripts/run-tests.cjs`

**Interfaces — Produces:**

```ts
export type RegulatoryOutcome = "BREACHED" | "NOT_BREACHED" | "UNRESOLVED";
export type SequenceTerm = AcademicTermLinkInput & { label: string };
export type WarningSequenceInput = { terms: SequenceTerm[]; endTermId: string;
  officialTermIds: ReadonlySet<string>; issuedTermIds: ReadonlySet<string>;
  leaveTermIds: ReadonlySet<string>; appealedTermIds: ReadonlySet<string>;
  endTermOutcome?: RegulatoryOutcome; threshold: 2 | 3 };
export type WarningSequence = { official: number; provisional: 0 | 1; level: number;
  status: "NONE" | "ATTENTION" | "DISMISSAL_RISK"; insufficientTermIds: string[];
  lastIssuedTermId: string | null; endTermOutcome: RegulatoryOutcome | null;
  terms: Array<{ termId: string; label: string; kind: "DECISION" | "PROVISIONAL" | "LEAVE"; appealed: boolean }> };
export function buildWarningSequence(input: WarningSequenceInput): WarningSequence;
```

Thuật toán (chỉ kỳ chính đến hết `endTermId`, xếp theo thời gian):
- `official`: đi lùi từ kỳ đã ban hành gần nhất; kỳ có cảnh báo thì đếm; kỳ nghỉ không cảnh báo thì bỏ qua (chỉ ghi vào `terms` khi nằm giữa hai kỳ được đếm hoặc sau kỳ đếm mới nhất); kỳ khác thì dừng.
- Các kỳ sau kỳ đã ban hành gần nhất là "chưa ban hành". `between` = những kỳ đó trừ kỳ cuối và trừ kỳ nghỉ. Chưa có kỳ ban hành nào thì `official = 0`, `between` rỗng và chỉ xét kỳ cuối. Kỳ cuối đang nghỉ: không có kết quả (`endTermOutcome: null`). Ngược lại kết quả = `endTermOutcome ?? "UNRESOLVED"`; `BREACHED` → `provisional = 1`.
- `insufficientTermIds` = `between`, cộng kỳ cuối nếu `UNRESOLVED`.
- `level` = 0 nếu `NOT_BREACHED`; nếu `between` khác rỗng thì `provisional`; còn lại `official + provisional`.
- `status`: `level >= threshold` → `DISMISSAL_RISK`; `level >= 2` → `ATTENTION`; còn lại `NONE`.

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { buildWarningSequence, type WarningSequenceInput } from "../lib/academic-timeline/warning-sequence";

const ids = ["23:1", "23:2", "24:1", "24:2", "25:1", "25:2"];
const terms = [...ids.map(id => { const [y, order] = id.split(":"); return { id, label: id, academicYearId: y, academicYearCode: `20${y}-20${Number(y) + 1}`, termOrder: Number(order), isSummer: false }; }),
  { id: "24:3", label: "24:3", academicYearId: "24", academicYearCode: "2024-2025", termOrder: 3, isSummer: true }];
const set = (...v: string[]) => new Set(v);
const run = (over: Partial<WarningSequenceInput> = {}) => buildWarningSequence({ terms, endTermId: "25:2",
  officialTermIds: set("24:2", "25:1"), issuedTermIds: set("23:1", "23:2", "24:1", "24:2", "25:1"),
  leaveTermIds: set(), appealedTermIds: set(), threshold: 3, ...over });
const pick = ({ official, provisional, level, status }: ReturnType<typeof run>) => [official, provisional, level, status];

test("official streak plus one provisional term", () => {
  assert.deepEqual(pick(run({ endTermOutcome: "BREACHED" })), [2, 1, 3, "DISMISSAL_RISK"]);
  assert.deepEqual(pick(run({ endTermOutcome: "NOT_BREACHED" })), [2, 0, 0, "NONE"]);
  const unknown = run();
  assert.deepEqual(pick(unknown), [2, 0, 2, "ATTENTION"]);
  assert.deepEqual(unknown.insufficientTermIds, ["25:2"]);
});

test("an issued end term follows decisions only", () => {
  assert.deepEqual(pick(run({ endTermId: "25:1", endTermOutcome: "BREACHED" })), [2, 0, 2, "ATTENTION"]);
  assert.deepEqual(pick(run({ endTermId: "25:1", threshold: 2 })), [2, 0, 2, "DISMISSAL_RISK"]);
});

test("approved leave is skipped, summer ignored, appeals only labelled", () => {
  const withLeave = run({ officialTermIds: set("24:1", "25:1"), leaveTermIds: set("24:2", "23:2"), appealedTermIds: set("25:1"), endTermId: "25:1" });
  assert.equal(withLeave.official, 2);
  assert.deepEqual(withLeave.terms.map(t => [t.termId, t.kind, t.appealed]),
    [["24:1", "DECISION", false], ["24:2", "LEAVE", false], ["25:1", "DECISION", true]]);
});

test("gaps and leave at the end do not invent a streak", () => {
  const gap = run({ officialTermIds: set("24:1", "24:2"), issuedTermIds: set("24:1", "24:2"), endTermOutcome: "BREACHED" });
  assert.deepEqual([gap.official, gap.provisional, gap.level], [2, 1, 1]);
  assert.deepEqual(gap.insufficientTermIds, ["25:1"]);
  const away = run({ leaveTermIds: set("25:2") });
  assert.deepEqual([away.level, away.endTermOutcome, away.insufficientTermIds.length], [2, null, 0]);
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Viết `buildWarningSequence` theo thuật toán trên (xếp bằng `compareAcademicTerms`; không import `academic-standing-rules` để tránh vòng lặp).
- [ ] **Step 4:** Test PASS, `npm run typecheck`.
- [ ] **Step 5:** Commit `Them bo dem chuoi canh bao lien tiep`.

---

### Task 7: E29c — đợt đánh giá mới dùng bộ đếm

**Files:**
- Modify: `apps/backend/lib/services/academic-standing-rules.ts` (`StandingSources`, `StandingAssessment`, ~145–245), `academic-standing.ts` (`loadAcademicStandingSources`), `academic-warning-qd600-rules.ts` (dòng 17 và ~690), `academic-warning-evidence.ts` (~99–110), `apps/frontend/lib/warning-rule-details.ts` (~55)
- Test: `apps/backend/tests/academic-standing.test.ts`

**Interfaces:**
- Consumes: `buildWarningSequence`, `RegulatoryOutcome` (Task 6); `regulatoryAssessment(rules)`.
- Produces:
  - `studentWarningTermSets(decisions: StandingDecision[], terms: StandingTerm[], now?: Date): {official: Set<string>; appealed: Set<string>; leave: Set<string>}` — `official`: kỳ chính của quyết định cảnh báo đã ký; `appealed`: kỳ của `REPRIEVE` và `reprieveTermIds`; `leave`: kỳ từ lúc nghỉ đến trước kỳ trở lại (`resolveStudySuspensions`) và `appliesToTermIds`.
  - `StandingSources.issuedWarningTermIds?: string[]`; `StandingAssessment.warningSequence: WarningSequence | null`
  - `assessAcademicStanding(source, current?: {outcome: RegulatoryOutcome})`
  - `comparableStandingSources(recorded: Record<string, unknown>, live: object): object` trong `academic-warning-evidence.ts`

- [ ] **Step 1: Thêm test** (dùng `source`, `decision` và các import sẵn có của tệp; thêm import `comparableStandingSources`)

```ts
const streakSource = () => source({ assessmentTermId: "2025-2026:2", previousTermId: "2025-2026:1", registeredOfferings: 1, summaryPresent: true,
  issuedWarningTermIds: ["2024-2025:2", "2025-2026:1"],
  decisions: [decision("Cảnh báo học tập", { id: "a", termId: "2024-2025:2" }), decision("Cảnh báo học tập", { id: "b", termId: "2025-2026:1" })] });
const streakRule = (current?: { outcome: "BREACHED" | "NOT_BREACHED" | "UNRESOLVED" }) =>
  assessAcademicStanding(streakSource(), current).rules.find(rule => rule.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")!;

test("a run on an unissued term adds one provisional warning to the official streak", () => {
  assert.deepEqual([streakRule({ outcome: "BREACHED" }).observedValue, streakRule({ outcome: "BREACHED" }).thresholdValue], [3, 3]);
  assert.match(streakRule({ outcome: "BREACHED" }).explanation, /2 lần theo quyết định \+ 1 dự kiến/);
  assert.equal(streakRule({ outcome: "NOT_BREACHED" }).isThresholdBreached, false);
  assert.equal(assessAcademicStanding(streakSource(), { outcome: "NOT_BREACHED" }).consecutiveOfficialWarnings, 2);
  assert.equal(streakRule().observedValue, 2, "without a finalized result the decided streak stays visible");
});

test("the article 18 evaluation feeds its own result into the streak", () => {
  const result = evaluateQd600Article18({ policyDefinition: createQd600PolicyDefinition(),
    capabilities: createAcademicWarningCapabilitySnapshot({ debtVerified: true }),
    capabilityData: createQd600StudentCapabilityData({ assessmentTermId: "2025-2026:2", attempts: [], cumulativeCredits: null, isFirstMainSemester: false }),
    termGpa4: 0.5, cumulativeGpa4: null, termKind: "MAIN", academicStandingSources: streakSource() });
  assert.equal(result.rules.find(rule => rule.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")?.observedValue, 3);
});

test("a saved run is not reported as changed only because issued terms were added later", () => {
  const live = { assessmentTermId: "t", issuedWarningTermIds: ["a"] };
  assert.deepEqual(comparableStandingSources({ assessmentTermId: "t" }, live), { assessmentTermId: "t" });
  assert.deepEqual(comparableStandingSources({ assessmentTermId: "t", issuedWarningTermIds: [] }, live), live);
});
```

- [ ] **Step 2:** Chạy `node scripts/run-tests.cjs tests/academic-standing.test.ts`. Mong đợi: 3 test mới FAIL, test cũ PASS.
- [ ] **Step 3:** Trong `assessAcademicStanding`: kỳ đã ban hành = `issuedWarningTermIds` hợp với `official` của chính sinh viên; kỳ cuối là kỳ xét khi có `current` hoặc kỳ xét đã ban hành, nếu không thì kỳ đã ban hành gần nhất trước đó (không có thì kỳ xét). `consecutiveOfficialWarnings = sequence.official`; theo dõi sau cứu xét dùng `sequence.level`. Quy tắc `ACADEMIC_WARNING_SEQUENCE_REVIEW`: `observedValue = level` (`null` khi `level === 0` và còn kỳ thiếu căn cứ), kích hoạt khi `level >= 2`, mở đầu giải thích `Chuỗi cảnh báo: {official} lần theo quyết định` + ` + 1 dự kiến (hệ thống tính, chưa phải quyết định)` khi có, sau đó giữ hai câu căn cứ hiện có.
- [ ] **Step 4:** `loadAcademicStandingSources` tải thêm mọi quyết định chưa xoá có "cảnh báo" trong `sFullText` hoặc `sDecisionName` (không phân biệt hoa thường) để lập `issuedWarningTermIds`. `evaluateQd600Article18` truyền `{outcome: regulatoryAssessment(rules)}`, không truyền khi `input.provisional`. Đối chiếu bằng chứng dùng `comparableStandingSources`. Tăng `QD600_RULE_ENGINE_VERSION` thành `...-v27`. Nhãn frontend đổi thành "Chuỗi cảnh báo học tập liên tiếp".
- [ ] **Step 5:** Chạy toàn bộ `npm test` trong `apps/backend` (0 fail), test frontend (0 fail), `npm run typecheck` cả hai.
- [ ] **Step 6:** Commit `Dem chuoi canh bao theo quyet dinh va ket qua du kien trong dot danh gia`.

---

### Task 8: E29d — API chuỗi cảnh báo của sinh viên

**Files:**
- Create: `apps/backend/lib/services/student-warning-sequence.ts`, `apps/backend/app/api/v1/academic-warnings/students/[studentId]/sequence/route.ts`
- Modify: `apps/backend/tests/fixtures/api-operations.json` (thêm `"GET /academic-warnings/students/{param}/sequence"` đúng thứ tự)
- Test: `apps/backend/tests/student-warning-sequence.test.ts`; sửa `scripts/run-tests.cjs`

**Interfaces:**
- Consumes: `studentWarningTermSets`, `StandingTerm`, `StandingDecision` (Task 7), `buildWarningSequence` (Task 6), `regulatoryAssessment`.
- Produces:

```ts
export type StudentWarningSequenceView = { sequence: WarningSequence | null;
  lastIssuedTermLabel: string | null; evaluatedTermLabel: string | null;
  insufficientTermLabels: string[]; appealedTermLabels: string[];
  systemResult: { runId: string; completedAt: string | null } | null };
export function latestClosedMainTermId(terms: Array<StandingTerm & { isCurrent: boolean }>, gradedTermIds: ReadonlySet<string>): string | null;
export function buildStudentWarningSequence(input: { terms: StandingTerm[]; studentDecisions: StandingDecision[];
  issuedTermIds: ReadonlySet<string>; closedTermId: string | null;
  systemResult: { runId: string; completedAt: string | null; outcome: RegulatoryOutcome } | null }): StudentWarningSequenceView;
export function loadStudentWarningSequence(studentId: string): Promise<StudentWarningSequenceView>;
```

Nhãn kỳ khi đọc từ CSDL là `{mã kỳ} {năm học}` (ví dụ `HK01 2025-2026`). `evaluatedTermLabel` chỉ có khi kỳ cuối chưa ban hành. `appealedTermLabels`: kỳ cứu xét từ kỳ đầu chuỗi (chuỗi rỗng thì kỳ cuối) đến kỳ cuối.

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { buildStudentWarningSequence, latestClosedMainTermId } from "../lib/services/student-warning-sequence";

const terms = ["2024-2025:2", "2025-2026:1", "2025-2026:2", "2026-2027:1"].map(id => { const [year, order] = id.split(":");
  return { id, label: id, academicYearId: year, academicYearCode: year, termOrder: Number(order), isSummer: false, isCurrent: id === "2026-2027:1" }; });
const warning = (id: string, fullText: string) => ({ id, termId: "2025-2026:2", number: id, signedAt: "2026-02-01", name: "Quyết định khác", typeName: "Quyết định khác", fullText });
const decisions = [warning("a", "Cảnh báo học vụ(HK 2, 2024-2025)"), warning("b", "Cảnh báo học vụ(HK1, 2025-2026)")];
const issuedTermIds = new Set(["2024-2025:2", "2025-2026:1"]);

test("the closed term is the latest graded main term before the current one", () => {
  assert.equal(latestClosedMainTermId(terms, new Set(["2025-2026:1", "2025-2026:2", "2026-2027:1"])), "2025-2026:2");
  assert.equal(latestClosedMainTermId(terms, new Set()), null);
});

test("profile view combines decisions with the latest system result", () => {
  const view = buildStudentWarningSequence({ terms, studentDecisions: decisions, issuedTermIds, closedTermId: "2025-2026:2",
    systemResult: { runId: "r", completedAt: null, outcome: "BREACHED" } });
  assert.deepEqual([view.sequence?.official, view.sequence?.provisional, view.sequence?.level], [2, 1, 3]);
  assert.equal(view.lastIssuedTermLabel, "2025-2026:1");
  assert.equal(view.evaluatedTermLabel, "2025-2026:2");
});

test("no system result is insufficient and keeps the decided count", () => {
  const view = buildStudentWarningSequence({ terms, studentDecisions: decisions, issuedTermIds, closedTermId: "2025-2026:2", systemResult: null });
  assert.equal(view.sequence?.official, 2);
  assert.deepEqual(view.insufficientTermLabels, ["2025-2026:2"]);
  assert.equal(buildStudentWarningSequence({ terms, studentDecisions: [], issuedTermIds: new Set(), closedTermId: null, systemResult: null }).sequence, null);
});
```

- [ ] **Step 2:** Chạy test và `node scripts/run-tests.cjs tests/backend.test.ts` sau khi thêm dòng fixture. Mong đợi: FAIL.
- [ ] **Step 3:** Viết service: `endTermId` = kỳ muộn hơn giữa `closedTermId` và kỳ đã ban hành gần nhất; mốc 3. `loadStudentWarningSequence` đọc kỳ và năm học, quyết định của sinh viên (kèm xác minh tay), kỳ đã ban hành như Task 7, GPA kỳ để tìm kỳ đã chốt, và kết quả của sinh viên trong đợt `completed`, `OFFICIAL` mới nhất ở kỳ cuối. Chỉ đọc.
- [ ] **Step 4:** Route `GET` theo mẫu `.../standing/route.ts`: `requireStudentPermission(request, studentId, "academic_warning.read")`, 404 khi không có sinh viên, lỗi trả "Không thể tải chuỗi cảnh báo.".
- [ ] **Step 5:** Test và `npm run typecheck` PASS. Commit `Them API chuoi canh bao cua sinh vien`.

---

### Task 9: E29e — chuỗi cảnh báo ở đầu hồ sơ sinh viên

**Files:**
- Create: `apps/frontend/lib/warning-sequence.ts`, `apps/frontend/components/warnings/StudentWarningSequenceCard.tsx`
- Modify: `apps/frontend/app/(dashboard)/students/[id]/page.tsx` (ngay sau thẻ đầu hồ sơ, chỉ khi `canReadWarnings`)
- Test: `apps/frontend/tests/warning-sequence.test.ts`

**Interfaces:**
- Consumes: `GET /api/v1/academic-warnings/students/{studentId}/sequence` → `StudentWarningSequenceView` (Task 8).
- Produces: `warningSequenceText(view): { headline: string; badge: string | null; notes: string[] }`; component mặc định `StudentWarningSequenceCard({ studentId })`.

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { warningSequenceText } from "../lib/warning-sequence";

const view = (sequence: object | null, over = {}) => ({ sequence: sequence && { official: 0, provisional: 0, level: 0, status: "NONE", endTermOutcome: null, terms: [], ...sequence },
  lastIssuedTermLabel: "HK01 2025-2026", evaluatedTermLabel: "HK02 2025-2026", insufficientTermLabels: [], appealedTermLabels: [], systemResult: null, ...over });

test("decided and provisional warnings stay distinguishable", () => {
  const text = warningSequenceText(view({ official: 2, provisional: 1, level: 3, status: "DISMISSAL_RISK", endTermOutcome: "BREACHED" }));
  assert.equal(text.headline, "2 lần theo quyết định + 1 dự kiến");
  assert.equal(text.badge, "Nguy cơ buộc thôi học (tính cả dự kiến)");
  assert.ok(text.notes.includes("HK02 2025-2026: hệ thống tính chạm tiêu chí Điều 18. Dự kiến, chưa phải quyết định."));
});

test("a term without breach keeps history and says the current streak is zero", () => {
  const text = warningSequenceText(view({ official: 2, endTermOutcome: "NOT_BREACHED" }));
  assert.equal(text.headline, "2 lần theo quyết định");
  assert.equal(text.badge, null);
  assert.ok(text.notes.includes("HK02 2025-2026: hệ thống tính không chạm tiêu chí Điều 18, chưa có quyết định. Chuỗi hiện tại: 0."));
});

test("missing evidence is never shown as zero", () => {
  assert.equal(warningSequenceText(view(null)).headline, "Chưa đủ căn cứ");
  const unknown = warningSequenceText(view({ endTermOutcome: "UNRESOLVED" }, { insufficientTermLabels: ["HK02 2025-2026"] }));
  assert.equal(unknown.headline, "Chưa đủ căn cứ");
  assert.ok(unknown.notes.includes("HK02 2025-2026: chưa đủ căn cứ."));
  assert.equal(warningSequenceText(view({ endTermOutcome: "NOT_BREACHED" })).headline, "Không có cảnh báo liên tiếp");
  assert.ok(warningSequenceText(view({ official: 1, level: 1 }, { appealedTermLabels: ["HK01 2025-2026"] })).notes.includes("Đã cứu xét: HK01 2025-2026."));
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Viết `warningSequenceText`:
  - `headline`: có `official` và `provisional` → "N lần theo quyết định + 1 dự kiến"; chỉ `official` → "N lần theo quyết định"; chỉ dự kiến → "1 dự kiến"; không có gì mà `sequence` rỗng hoặc còn kỳ thiếu căn cứ → "Chưa đủ căn cứ"; còn lại "Không có cảnh báo liên tiếp".
  - `badge`: `ATTENTION` → "Cần chú ý", `DISMISSAL_RISK` → "Nguy cơ buộc thôi học"; có dự kiến thì thêm " (tính cả dự kiến)".
  - `notes`: `official > 0` thì "Quyết định gần nhất tính đến {lastIssuedTermLabel}."; các câu trong test; nhiều kỳ nối bằng ", ".
- [ ] **Step 4:** Component: tiêu đề "Chuỗi cảnh báo học tập"; trạng thái đang tải; lỗi hiện "Chưa tải được chuỗi cảnh báo." kèm nút "Thử lại"; huỷ yêu cầu khi đổi sinh viên.
- [ ] **Step 5:** Test và `npm run typecheck` PASS. Commit `Hien chuoi canh bao tren ho so sinh vien`.

---

### Task 10: Kiểm lại trên bản sao dữ liệu và cập nhật tài liệu

**Files:**
- Modify: `docs/reports/KET_QUA_KIEM_THU_2026-11-26.md` (thêm mục "Kiểm lại sau đợt 0"), `docs/superpowers/specs/2026-11-26-dong-thoi-gian-hoc-vu-design.md` (trạng thái: đã duyệt; mục 10 câu 2, 3 đã chốt)
- Môi trường: `.codex-qa/qa-20261126` (ngoài git; `env.cjs`, `serve.cjs`; `real` = bản sao `cntt-portal`)

- [ ] **Step 1:** Trong `apps/backend` và `apps/frontend`: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. Mong đợi: 0 fail, 0 lỗi.
- [ ] **Step 2:** Chép các tệp trong `git diff --name-only 17e7b9c..HEAD -- apps` sang `.codex-qa/qa-20261126/runtime/`, khởi động cụm `pgreal`, build trong runtime.
- [ ] **Step 3:** Lệnh điền lại cờ trên bản sao: chạy thử in `Đặt cờ: 169 · Bỏ cờ: 0`; chạy `--apply`; chạy thử lần nữa in `Đặt cờ: 0 · Bỏ cờ: 0`. Truy vấn: 169 dòng có cờ, 2 dòng chỉ cứu xét không có.
- [ ] **Step 4:** Lấy bằng SQL độc lập các sinh viên có `FullText` khớp cả `^Cảnh báo học vụ\(HK ?2, (NH )?2024-2025` và `^Cảnh báo học vụ\(HK ?1, (NH )?2025-2026`. Gọi API chuỗi cho từng người: tất cả `official >= 2`, trong đó có đủ 30 sinh viên đang theo dõi ở E29. Ghi số `BREACHED`, `NOT_BREACHED`, `UNRESOLVED`, so với 18 người chạm tiêu chí đã báo; chênh lệch phải giải thích.
- [ ] **Step 5:** Trên giao diện: hộp thoại tốt nghiệp (E01); tổng quan 2025–2026 HK02, 2026–2027, HK01 2023–2024, một kỳ hè và nút "Xem …" (E02, E03, kỳ hè); CTĐT `CQ22CT-PM`, `CQ25CT` (E06); một hồ sơ trong nhóm 30 (E29). Lưu ảnh vào `docs/reports/evidence-qa-20261126/dot0-*.jpg`.
- [ ] **Step 6:** Dừng máy chủ và cụm CSDL. Ghi kết quả vào báo cáo, kèm lưu ý cho người vận hành: chạy `npm run db:backfill-warning-flags` (xem thử) rồi thêm `-- --apply` trên CSDL thật; đợt đã lưu vẫn là bản cũ cho đến khi chạy đánh giá lại.
- [ ] **Step 7:** Commit `Ghi ket qua kiem lai dot 0`.
