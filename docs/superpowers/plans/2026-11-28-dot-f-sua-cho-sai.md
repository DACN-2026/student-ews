# Đợt F — Sửa chỗ hệ thống nói sai: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tám chỗ chữ hoặc logic đang nói sai, tự mâu thuẫn hay lặp được sửa; mốc buộc thôi học theo Thông báo 1270 được áp dụng làm quy tắc hiện hành.

**Architecture:** Phần quyết định "nói gì" tách thành hàm thuần trong `apps/frontend/lib` để test được. Backend đổi mã trạng thái công nhận mặc định, tên sinh viên dự phòng ở danh sách hồ sơ can thiệp, và một hàm chọn mốc buộc thôi học dùng chung cho đánh giá, thẻ chuỗi cảnh báo và tín hiệu sớm.

**Tech Stack:** Next.js 16.3.4, React 19, Prisma, PostgreSQL, `node:test` qua `tsx`.

**Spec:** `docs/reports/DANH_GIA_THEO_VAI_2026-11-28.md` mục 3 (dòng 1, 2, 3, 5, 6, 7, 8, 12); Task 8 theo `docs/1270_TB-DHDL Thong bao xu ly hoc vu hoc ky II_2024-2025.pdf` mục 2.2; phạm vi theo `docs/superpowers/plans/2026-11-28-sua-theo-danh-gia-vai.md`.

## Cần bạn quyết trước khi làm

Câu 0 và 1 trong kế hoạch tổng. Đang viết theo đề xuất: commit đợt E trước; coi trạng thái `1` là đã công nhận (Task 2). Nếu giữ khoá tiêu chí rèn luyện, Task 2 đổi thành chỉ sửa hai câu trong `ConductSourceNotice.tsx`.

Task 8 đã được người dùng đưa vào kế hoạch ngày 28/11/2026. Hai giả định đi kèm, đổi được trước khi làm: mốc áp dụng từ HK2 2024–2025 trở đi; áp dụng cho mọi khóa chính quy, gồm cả khóa không nêu trong Thông báo (dữ liệu hiện có K46–K49). Thẻ chuỗi cảnh báo và tín hiệu sớm không đọc hình thức đào tạo nên luôn theo mốc của kỳ; dữ liệu hiện toàn hệ chính quy.

## Global Constraints

- Dữ liệu nào không có trong APIdog thì không hiện mục đó.
- Không đổi cấu trúc CSDL, quyền, seed; không sửa kết quả của các đợt đánh giá đã lưu. Chỉ Task 8 đổi kết luận, và chỉ ở phần tính khi đọc (thẻ chuỗi, tín hiệu sớm) cùng các lần tính mới.
- Mốc buộc thôi học: TB 1270 mục 2.2 (từ 02 học kỳ liên tiếp). Không thêm tiêu chí quá thời gian học. Hệ thống chỉ ghi "thuộc diện", không ghi "bị buộc thôi học".
- Không ghi vào CSDL `cntt-portal`; chỉ kiểm trên bản sao.
- Không đưa tên, mã, số điện thoại sinh viên vào tệp commit hay báo cáo. Test dùng dữ liệu bịa.
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js. Sau build hoặc typecheck, hoàn nguyên hai tệp `next-env.d.ts`.
- Không commit, gộp, chạy cho đến khi người dùng yêu cầu. Vì vậy các task không có bước commit.
- Test backend (trong `apps/backend`): `npm test -- tests/<tệp>`. Test frontend (trong `apps/frontend`): `node --require ../../scripts/node-platform-shim.cjs --import tsx --test tests/<tệp>`.

## Review Focus

1. Chi tiết tốt nghiệp mở không có trạng thái xét → không bao giờ ghi "Đạt" (Task 1).
2. Chính sách cũ lưu danh sách mã công nhận rỗng → tiêu chí bật được nhưng không tự bật (Task 2).
3. Quy tắc học vụ có dữ liệu đã thay đổi → vẫn hiện lời "đã thay đổi" (Task 3).
4. Hồ sơ mất kết quả cảnh báo → cố vấn và Khoa vẫn không thấy, phạm vi không nới (Task 4).
5. Không có tín hiệu "nợ nhiều tín chỉ" → dòng dự báo nợ vẫn hiện (Task 6).
6. Chỉ đạt mốc nhờ kỳ "dự kiến" → ghi "dự kiến", không ghi như đã có quyết định (Task 8).
7. Thiếu bản ghi đăng ký nhưng chưa xác nhận bằng 0 → không ghi "thuộc diện" (Task 8).
8. Kỳ trước HK2 2024–2025, và hệ không chính quy khi đánh giá → vẫn mốc 3; mục cứu xét của TB 1270 không lan sang kỳ khác (Task 8).

---

### Task 0: Chụp số trước khi sửa

**Files:**
- Create (không commit, thư mục Git bỏ qua): kết quả `.codex-qa/qa-20261126/baseline-f/*.json`

**Interfaces:**
- Produces: số của các API `academic-warnings/interventions/summary`, `…/interventions?view=current|closable|all|history&pageSize=1` (chỉ `total`), `academic-warnings/signals` (chỉ `codeCounts`, `total`), `dashboard/summary` (chỉ `metrics`). Task 9 chạy lại và so.

- [ ] **Step 1:** Dựng bản sao (`node prepare.cjs real`), chạy bản dựng hiện tại, chép `plan-e-snapshot.js` thành `plan-f-snapshot.js` và thêm các API trên.
- [ ] **Step 2:** Chạy `node plan-f-snapshot.js baseline-f`. Expected: mỗi API trả 200, tệp không chứa tên hay mã sinh viên.

### Task 1: Câu kết luận trên chi tiết tốt nghiệp (dòng 1)

**Files:**
- Create: `apps/frontend/lib/graduation-headline.ts`
- Modify: `apps/frontend/components/graduation/ForecastDetail.tsx:686-696`
- Test: `apps/frontend/tests/graduation-headline.test.ts`

**Interfaces:**
- Produces: `forecastHeadline(input: { actionCount: number; isOngoing: boolean; finalStatus?: string | null; remainingCredits: number | null }): { text: string; tone: "action" | "ok" | "pending" }`

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { forecastHeadline } from "../lib/graduation-headline";

const final = { actionCount: 0, isOngoing: false, remainingCredits: 18 };

test("only a saved eligible result says the programme is met", () => {
  assert.deepEqual(forecastHeadline({ ...final, finalStatus: "EXPECTED_ELIGIBLE", remainingCredits: 0 }),
    { text: "Đạt yêu cầu chương trình", tone: "ok" });
});

test("a final-year student with credits to come is not told the programme is met", () => {
  assert.deepEqual(forecastHeadline({ ...final, finalStatus: "PENDING_GRADE" }),
    { text: "Đang hoàn thiện, chờ điểm · còn thiếu 18 tín chỉ", tone: "pending" });
  assert.equal(forecastHeadline({ ...final, finalStatus: "NOT_ELIGIBLE", remainingCredits: null }).text, "Còn thiếu");
  assert.equal(forecastHeadline({ ...final, finalStatus: "PENDING_REQUIREMENT", remainingCredits: 0 }).text, "Chờ bổ sung điều kiện");
});

test("an unknown or absent status asks for a check", () => {
  for (const finalStatus of [undefined, null, "SOMETHING_NEW"]) {
    assert.equal(forecastHeadline({ ...final, finalStatus, remainingCredits: 0 }).text, "Cần kiểm tra điều kiện");
  }
});

test("open actions and ongoing students keep their wording", () => {
  assert.deepEqual(forecastHeadline({ ...final, actionCount: 3, finalStatus: "PENDING_GRADE" }),
    { text: "Có 3 yêu cầu cần xử lý", tone: "action" });
  assert.deepEqual(forecastHeadline({ ...final, isOngoing: true }),
    { text: "Không có yêu cầu tồn đọng từ kỳ trước", tone: "ok" });
});

test("the detail screen uses the shared headline", () => {
  const detail = fs.readFileSync("components/graduation/ForecastDetail.tsx", "utf8");
  assert.match(detail, /forecastHeadline\(/);
  assert.doesNotMatch(detail, /Đạt yêu cầu chương trình/);
});
```

- [ ] **Step 2:** Chạy test. Expected: FAIL, không tìm thấy `../lib/graduation-headline`.
- [ ] **Step 3:** Viết `forecastHeadline`. Thứ tự: có mục cần xử lý → đang học → `EXPECTED_ELIGIBLE` → nhãn theo trạng thái (cùng chữ với bảng ở `graduation-forecast/page.tsx`); thêm " · còn thiếu N tín chỉ" khi `remainingCredits > 0`.
- [ ] **Step 4:** Thay khối điều kiện trong `ForecastDetail.tsx` bằng một `TextLabel` lấy chữ và màu theo `tone` (`action` hổ phách, `ok` xanh lá, `pending` xanh da trời); truyền `finalStatus || student?.finalStatus`, `summary.remainingCredits`.
- [ ] **Step 5:** Chạy test. Expected: PASS.

### Task 2: Điểm rèn luyện đã công nhận (dòng 2)

**Files:**
- Modify: `apps/backend/lib/services/early-warning-settings.ts`
- Test: `apps/backend/tests/early-warning.test.ts` (sửa khối dòng 94-99, thêm một test)

**Interfaces:**
- Produces: `export const SCHOOL_RECOGNIZED_CONDUCT_STATUS = "1"`. `parseEarlyWarningSettings` trả `recognizedConductStatusIds` không bao giờ rỗng.

- [ ] **Step 1:** Bỏ `{ conductScoreBelow: 50 }` khỏi danh sách phải ném lỗi và thêm:

```ts
test("recognised conduct is the School status unless a policy names others, and nothing turns on by itself", () => {
  const stored = parseEarlyWarningSettings({ recognizedConductStatusIds: [] });
  assert.deepEqual(stored.recognizedConductStatusIds, ["1"]);
  assert.equal(stored.conductScoreBelow, null);
  assert.equal(stored.conductScoreDrop, null);
  assert.equal(parseEarlyWarningSettings({ conductScoreBelow: 50 }).conductScoreBelow, 50);
  assert.deepEqual(parseEarlyWarningSettings({ recognizedConductStatusIds: ["recognized"] }).recognizedConductStatusIds, ["recognized"]);
});
```

- [ ] **Step 2:** `npm test -- tests/early-warning.test.ts`. Expected: FAIL ở test mới.
- [ ] **Step 3:** Đặt mặc định `[SCHOOL_RECOGNIZED_CONDUCT_STATUS]` trong `DEFAULT_EARLY_WARNING_SETTINGS` và khi danh sách gửi vào rỗng; trả bản sao mảng để không sửa chung hằng số; bỏ lỗi "Cần cấu hình mã trạng thái" vì không còn xảy ra.
- [ ] **Step 4:** `npm test -- tests/early-warning.test.ts`. Expected: PASS. Mã băm chính sách chỉ tính lúc tạo (`academic-warnings.ts:885, 982`), không so lại, nên đợt đã lưu không bị đánh dấu "đã thay đổi".

### Task 3: Câu giải thích ở thẻ học vụ (dòng 3)

**Files:**
- Create: `apps/frontend/lib/warning-standing-note.ts`
- Modify: `apps/frontend/components/warnings/WarningVerification.tsx:191-197`
- Test: `apps/frontend/tests/warning-standing-note.test.ts`

**Interfaces:**
- Produces: `standingEvidenceNote(ruleCode: string, changed: boolean): string | null` (`null` khi quy tắc không dùng phép đối chiếu `standing`).

- [ ] **Step 1: Viết test**

```ts
import assert from "node:assert/strict";
import test from "node:test";
import { standingEvidenceNote } from "../lib/warning-standing-note";

test("only non-registration rules talk about non-registration", () => {
  assert.match(standingEvidenceNote("EARLY_NO_REGISTRATION", false)!, /không đăng ký/);
  assert.match(standingEvidenceNote("EARLY_MISSING_TERM_DATA", false)!, /không đăng ký/);
  for (const code of ["ACADEMIC_WARNING_SEQUENCE_REVIEW", "ACADEMIC_WARNING_DECISION", "ACADEMIC_STUDY_DURATION_REVIEW"]) {
    assert.equal(standingEvidenceNote(code, false),
      "Đối chiếu kết quả học vụ và quyết định có hiệu lực trong kỳ xét. Số liệu trùng khớp chưa phải quyết định của Trường.");
  }
});

test("changed data is reported for every standing rule, and other rules get nothing", () => {
  assert.match(standingEvidenceNote("ACADEMIC_WARNING_DECISION", true)!, /đã thay đổi/);
  assert.equal(standingEvidenceNote("QD600_TERM_GPA", false), null);
});
```

- [ ] **Step 2:** Chạy test. Expected: FAIL, chưa có tệp.
- [ ] **Step 3:** Viết hàm: áp dụng khi mã chứa `NO_REGISTRATION`, bằng `EARLY_MISSING_TERM_DATA`, hoặc bắt đầu `ACADEMIC_`; hai câu cũ (đã thay đổi, không đăng ký) giữ nguyên chữ.
- [ ] **Step 4:** `WarningReasonEvidence` gọi hàm này thay cho điều kiện và chuỗi viết trực tiếp.
- [ ] **Step 5:** Chạy test. Expected: PASS.

### Task 4: Hồ sơ mất kết quả cảnh báo vẫn có tên (dòng 5)

**Files:**
- Modify: `apps/backend/lib/services/intervention-cases.ts` (`scopedQueueRows`, dòng 158-268)
- Test: `apps/backend/tests/intervention-cases.test.ts`

**Interfaces:**
- Produces: dạng `student` của một dòng không đổi; khi không có kết quả, `studentCode`, `fullName`, `classCode` lấy từ bảng `students`.

- [ ] **Step 1: Viết test**

```ts
test("history keeps the student's name when the saved warning result is gone, without widening anyone's scope", async () => {
  const state = createMemoryState();
  const restore = installMemoryDatabase(state);
  try {
    addRun(state, "lost", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("lost");
    Object.assign(state.cases[0], { status: "RESOLVED", resolvedAt: new Date("2026-09-30") });
    state.results.length = 0;
    state.assignments.push({ userId: IDS.advisor, classId: IDS.classA, status: "active", revokedAt: null });
    const lookup = mockMethod(prisma.student, "findMany", async ({ select }: any) => select?.sFullName
      ? [{ id: IDS.studentA, sStudentId: "SV-1", sFullName: "Student 1", sClassStudentId: "CLASS-A" }] : []);
    try {
      const filters = { page: 1, pageSize: 20, view: "history" as const };
      const [row] = (await InterventionCasesService.list(filters, adminActor)).items;
      assert.deepEqual([row.student.studentCode, row.student.fullName, row.student.classCode], ["SV-1", "Student 1", "CLASS-A"]);
      const advisor: Actor = { userId: IDS.advisor, username: "advisor", fullName: "Advisor",
        grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.read" }] };
      assert.equal((await InterventionCasesService.list(filters, advisor)).total, 0);
    } finally { lookup(); }
  } finally { restore(); }
});
```

- [ ] **Step 2:** `npm test -- tests/intervention-cases.test.ts`. Expected: FAIL, tên là `null`.
- [ ] **Step 3:** Trong `scopedQueueRows`, chỉ khi có hồ sơ thiếu kết quả mới đọc `students` (`id`, `sStudentId`, `sFullName`, `sClassStudentId`) và dùng làm giá trị dự phòng, gồm cả ô tìm kiếm. Điều kiện phạm vi giữ nguyên.
- [ ] **Step 4:** `npm test -- tests/intervention-cases.test.ts`. Expected: PASS.

### Task 5: Chữ về phạm vi và quyền sửa (dòng 6, 7)

**Files:**
- Modify: `apps/frontend/app/(dashboard)/dashboard/page.tsx:337,455`
- Modify: `apps/frontend/lib/user-role.ts:29`
- Modify: `apps/frontend/app/(dashboard)/students/page.tsx:54-60`
- Test: `apps/frontend/tests/screen-messages.test.ts`

**Interfaces:** không có.

| Chỗ | Chữ mới |
|---|---|
| Dưới "Phân bổ Học lực" | `Tỷ lệ xếp loại học lực trong phạm vi đang xem` |
| Ghi chú kỳ hè | `Các chỉ số là số liệu mô tả và có thể không đại diện cho cả phạm vi đang xem.` |
| Phụ đề Tổng quan Quản trị | `Theo dõi kết quả đào tạo, tiến độ và cảnh báo học vụ trong dữ liệu hiện có` |
| Tiêu đề trang Sinh viên (Quản trị) | `Hồ sơ Sinh viên` |
| Phụ đề trang Sinh viên (Khoa) | `Tra cứu hồ sơ sinh viên toàn Khoa` |
| Phụ đề trang Sinh viên (vai khác) | `Tra cứu hồ sơ, lớp sinh viên và bảng điểm theo dữ liệu của Trường` |

- [ ] **Step 1:** Thêm test đọc ba tệp: có đủ sáu chuỗi mới; không còn `toàn khoa`, `toàn trường` trong `dashboard/page.tsx` và `user-role.ts`; không còn `cập nhật thông tin nhân thân` trong trang Sinh viên.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Thay chữ theo bảng.
- [ ] **Step 4:** Chạy test. Expected: PASS.

### Task 6: Bỏ câu nợ lặp (dòng 8)

**Files:**
- Modify: `apps/frontend/lib/term-signals.ts` (`forecastLines`)
- Modify: `apps/frontend/components/warnings/StudentTermSignalsCard.tsx:29`
- Test: `apps/frontend/tests/term-signals.test.ts`

**Interfaces:**
- Produces: `forecastLines(forecast: TermForecast | null, signals?: TermSignal[]): string[]`

- [ ] **Step 1: Viết test**

```ts
test("the debt line is left out when the debt signal already says it", () => {
  const forecast = { registeredCredits: 17, failHalfFrom: 9, debtCredits: 18, debtOver24From: 7 };
  const debt = { code: "DEBT_NEAR_LIMIT", level: "NOTE" as const, text: "Đang nợ 18 tín chỉ; không đạt thêm 7 tín chỉ thì nợ trên 24" };
  assert.deepEqual(forecastLines(forecast, [debt]),
    ["Không đạt từ 9 tín chỉ trong kỳ này thì quá 50% khối lượng đăng ký (17 tín chỉ)."]);
  assert.equal(forecastLines(forecast, [{ ...debt, code: "UNDER_MIN" }]).length, 2);
});
```

- [ ] **Step 2:** Chạy test. Expected: FAIL (còn 2 dòng).
- [ ] **Step 3:** Thêm tham số `signals`; bỏ dòng nợ khi có `DEBT_NEAR_LIMIT` (cùng công thức `25 − nợ` ở `academic-timeline/term-signals.ts:122,167`). Thẻ truyền `view?.signals`.
- [ ] **Step 4:** Chạy test. Expected: PASS.

### Task 7: Tên bộ lọc mức cảnh báo (dòng 12)

**Files:**
- Modify: `apps/frontend/app/(dashboard)/reports/page.tsx:1374-1381,1600`
- Test: `apps/frontend/tests/screen-messages.test.ts`

**Interfaces:** không đổi giá trị gửi lên API.

| Giá trị | Nhãn mới | Thứ tự ở danh sách đang chờ |
|---|---|---|
| `HIGH_RISK_OR_VERIFY` | `Nguy cơ cao (gồm cần xác minh)` | 1 |
| `HIGH_RISK` | `Nguy cơ cao đã xác định` | 2 (ở tab Lịch sử giữ `Nguy cơ cao`) |
| `VERIFY_REQUIRED` | `Chỉ cần xác minh` | 3 (cả tab Lịch sử) |

- [ ] **Step 1:** Thêm test: trang có ba nhãn mới; không còn `Nguy cơ cao và cần xác minh` và `Cần xác minh (Nguy cơ cao)`.
- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Đổi nhãn và thứ tự theo bảng; các lựa chọn khác giữ nguyên.
- [ ] **Step 4:** Chạy test. Expected: PASS.

### Task 8: Mốc buộc thôi học theo Thông báo 1270

**Files:**
- Modify: `apps/backend/lib/academic-timeline/warning-sequence.ts`
- Modify: `apps/backend/lib/services/academic-standing-rules.ts` (dòng 228-269)
- Modify: `apps/backend/lib/services/student-warning-sequence.ts:41`
- Modify: `apps/backend/lib/academic-timeline/term-signals.ts` (`buildTermSignals`, `addRegistrationSignals`)
- Modify: `apps/frontend/lib/warning-sequence.ts`
- Modify: `docs/USER_GUIDE.md` (đoạn TB1270, quanh dòng 36)
- Test: `apps/backend/tests/warning-sequence.test.ts`, `academic-standing.test.ts`, `term-signals.test.ts`, `student-warning-sequence.test.ts`; `apps/frontend/tests/warning-sequence.test.ts`

**Interfaces:**
- Produces: `dismissalThreshold(term: { academicYearCode: string; termOrder: number }): 2 | 3` trong `warning-sequence.ts`: `2` từ HK2 2024-2025 trở đi, trước đó `3`.
- Produces: `WarningSequence.threshold: 2 | 3` (trả kèm trong kết quả, cả kiểu ở frontend). Nhãn căn cứ suy từ mốc: `2` → `TB 1270`, `3` → `QĐ 600`.

- [ ] **Step 1: Viết test backend.** Trong `warning-sequence.test.ts`:

```ts
test("the dismissal line follows TB1270 from HK2 2024-2025", () => {
  const line = (academicYearCode: string, termOrder: number) => dismissalThreshold({ academicYearCode, termOrder });
  assert.deepEqual([line("2023-2024", 2), line("2024-2025", 1), line("2024-2025", 2), line("2025-2026", 1)], [3, 3, 2, 2]);
  assert.equal(run({ endTermId: "25:1", threshold: 2 }).threshold, 2);
});
```

Trong `academic-standing.test.ts`, thay test "TB1270 thresholds apply only to…" (dòng 157-169) và đổi `[3, 3]` ở dòng 218 thành `[3, 2]`; thêm:

```ts
test("dismissal follows TB1270 from HK2 2024-2025 while its appeal review stays on that batch", () => {
  const warnings = [decision("Cảnh báo học tập", { id: "prior", termId: "2024-2025:1" }), decision("Cảnh báo học tập")];
  for (const [over, threshold, batch] of [
    [{}, 2, true], [{ cohortCode: "K49" }, 2, false], [{ assessmentTermId: "2025-2026:2" }, 2, false],
    [{ studyType: "Vừa làm vừa học" }, 3, false], [{ assessmentTermId: "2024-2025:1" }, 3, false],
  ] as const) {
    const assessed = assessAcademicStanding(source({ summaryPresent: true, registeredOfferings: 1, decisions: warnings, ...over }));
    assert.equal(assessed.rules.find(rule => rule.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")?.thresholdValue, threshold);
    assert.equal(assessed.notice1270Applicable, batch);
    assert.equal(assessed.rules.some(rule => rule.ruleCode === "ACADEMIC_APPEAL_ELIGIBILITY_REVIEW"), batch);
  }
});

test("a decided streak and a provisional one are worded differently", () => {
  assert.match(streakRule().explanation, /Thuộc diện buộc thôi học, cần xét\./);
  const once = { ...streakSource(), issuedWarningTermIds: ["2025-2026:1"],
    decisions: [decision("Cảnh báo học tập", { id: "b", termId: "2025-2026:1" })] };
  const text = assessAcademicStanding(once, { outcome: "BREACHED" }).rules
    .find(rule => rule.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")!.explanation;
  assert.match(text, /Dự kiến thuộc diện buộc thôi học nếu tính cả kỳ chưa có quyết định\./);
  assert.doesNotMatch(text, /Thuộc diện buộc thôi học, cần xét/);
});

test("two terms without registration are in the dismissal group only when both zeros are confirmed", () => {
  const twice = (over: object) => assessAcademicStanding(source({ summaryPresent: true, summaryRegisteredCredits: 0,
    previousSummaryPresent: true, previousRegisteredOfferings: 0, previousRegisteredCredits: 0, ...over })).rules
    .find(rule => rule.ruleCode === "EARLY_NO_REGISTRATION_CONSECUTIVE")!.explanation;
  assert.match(twice({}), /thuộc diện buộc thôi học theo TB 1270, cần xét/);
  assert.doesNotMatch(twice({ previousSummaryPresent: false }), /thuộc diện/);
});

test("the profile chain uses the same line as the assessment", () => {
  const view = buildStudentWarningSequence({ terms, closedTermId: "2025-2026:1", systemResult: null,
    issuedTermIds: new Set(["2024-2025:2", "2025-2026:1"]), studentDecisions: streakSource().decisions });
  assert.deepEqual([view.sequence?.threshold, view.sequence?.status], [2, "DISMISSAL_RISK"]);
});
```

Trong `student-warning-sequence.test.ts`, test "profile view combines decisions…" thêm `assert.equal(view.sequence?.threshold, 2);`.

Trong `term-signals.test.ts`: thêm `threshold: 2` vào `chain()`; hai test `CHAIN_ATTENTION` truyền `threshold: 3`; chữ phải khớp:

| Đầu vào | Chữ tín hiệu |
|---|---|
| `chain()` (2 quyết định + 1 dự kiến) | `Chuỗi cảnh báo: 2 lần theo quyết định + 1 dự kiến — thuộc diện buộc thôi học (TB 1270), cần xét` |
| `chain({ official: 1, level: 2 })` | `Chuỗi cảnh báo: 1 lần theo quyết định + 1 dự kiến — dự kiến thuộc diện buộc thôi học (TB 1270)` |
| `NO_REGISTRATION_TWO_TERMS` | câu hiện tại nối thêm ` — cần xác minh, có thể thuộc diện buộc thôi học (TB 1270)` |

- [ ] **Step 2:** Trong `apps/backend`: `npm test -- tests/warning-sequence.test.ts tests/academic-standing.test.ts tests/term-signals.test.ts tests/student-warning-sequence.test.ts`. Expected: FAIL, chưa có `dismissalThreshold`.
- [ ] **Step 3: Sửa backend.**
  - `dismissalThreshold` so `academicYearCode` rồi `termOrder`; `buildWarningSequence` trả thêm `threshold`.
  - `academic-standing-rules.ts`: `sequenceLimit` = `dismissalThreshold(assessment)` khi `studyType` là chính quy, ngược lại `3`. Biến `applicable` (đợt HK2 2024–2025, K45–K48) **chỉ còn** quyết định `notice1270Applicable`, `appealStatus` và quy tắc `ACADEMIC_APPEAL_ELIGIBILITY_REVIEW`.
  - Căn cứ của các quy tắc chuỗi, không đăng ký và sau cứu xét lấy theo mốc: mốc 2 → `TB1270-DHDL-2024-2025-HKII`, mốc 3 → như hiện nay. Câu căn cứ ở quy tắc chuỗi khi mốc 2: `TB 1270/TB-ĐHĐL (06/08/2025) nêu từ 2 học kỳ liên tiếp.`
  - Quy tắc chuỗi nối thêm khi `level >= sequenceLimit`: `Thuộc diện buộc thôi học, cần xét.` nếu `official >= sequenceLimit`, ngược lại `Dự kiến thuộc diện buộc thôi học nếu tính cả kỳ chưa có quyết định.`
  - Sau cứu xét, mốc 2: `Đã được cứu xét kỳ chính liền trước và tiếp tục thuộc diện buộc thôi học, cần đối chiếu hồ sơ với Phòng CTSV; cứu xét không được coi là miễn mọi nguy cơ ở kỳ sau.`
  - Không đăng ký hai kỳ, mốc 2 và `dataStatus` là `COMPLETE`: `Hai kỳ chính liền nhau không đăng ký học phần và chưa có quyết định nghỉ hợp lệ: thuộc diện buộc thôi học theo TB 1270, cần xét.` Trường hợp khác giữ chữ hiện tại.
  - `student-warning-sequence.ts`: `threshold: dismissalThreshold(end)`.
  - `term-signals.ts`: chữ theo bảng; quyết định "thuộc diện" hay "dự kiến" bằng `sequence.official >= sequence.threshold`.
- [ ] **Step 4:** Chạy lại lệnh ở Step 2. Expected: PASS.
- [ ] **Step 5: Viết test frontend** (`tests/warning-sequence.test.ts`): thêm `threshold: 2` vào dữ liệu mẫu, sửa kỳ vọng của test đầu và thêm:

```ts
test("the badge says whether the School's decisions alone reach the line", () => {
  const read = (sequence: object) => warningSequenceText(view({ status: "DISMISSAL_RISK", endTermOutcome: "BREACHED", ...sequence }));
  const decided = read({ official: 2, level: 2, threshold: 2 });
  assert.equal(decided.badge, "Thuộc diện buộc thôi học, cần xét");
  assert.ok(decided.notes.includes("Mốc đang áp dụng: từ 2 học kỳ liên tiếp (TB 1270)."));
  assert.equal(read({ official: 1, provisional: 1, level: 2, threshold: 2 }).badge, "Dự kiến thuộc diện buộc thôi học");
  assert.ok(read({ official: 3, level: 3, threshold: 3 }).notes.includes("Mốc đang áp dụng: từ 3 học kỳ liên tiếp (QĐ 600)."));
  const none = warningSequenceText(view({ endTermOutcome: "NOT_BREACHED", threshold: 2 }));
  assert.ok(!none.notes.some(note => note.startsWith("Mốc đang áp dụng")));
});
```

- [ ] **Step 6:** Trong `apps/frontend`: chạy `tests/warning-sequence.test.ts`. Expected: FAIL ở chữ huy hiệu.
- [ ] **Step 7:** Sửa `warningSequenceText`: huy hiệu `DISMISSAL_RISK` theo `official >= threshold` (không nối thêm "(tính cả dự kiến)"); dòng "Mốc đang áp dụng" chỉ khi có `official` hoặc `provisional`; huy hiệu "Cần chú ý" giữ nguyên.
- [ ] **Step 8:** Chạy lại. Expected: PASS.
- [ ] **Step 9:** Sửa đoạn TB1270 trong `docs/USER_GUIDE.md`: mốc buộc thôi học của Thông báo áp dụng từ HK2 2024–2025 trở đi cho mọi khóa chính quy; phần cứu xét vẫn chỉ cho đợt HK2 2024–2025, K45–K48; hệ thống không tự ra quyết định.

### Task 9: Kiểm cả đợt

**Files:**
- Create: `docs/reports/KET_QUA_SUA_DOT_F_2026-11-28.md`

- [ ] **Step 1:** Trong `apps/backend` và `apps/frontend`: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. Expected: không lỗi. Nếu build frontend hết bộ nhớ: `CIRCLE_NODE_TOTAL=2` và `-- --webpack`. Hoàn nguyên hai `next-env.d.ts`.
- [ ] **Step 2:** Chạy bản mới trên bản sao, `node plan-f-snapshot.js after-f` và so với `baseline-f`. Expected: mọi số giống nhau, trừ hai mã tín hiệu: `CHAIN_DISMISSAL` sau = `CHAIN_DISMISSAL` + `CHAIN_ATTENTION` trước; `CHAIN_ATTENTION` sau = 0.
- [ ] **Step 3:** Kiểm giao diện ở 1440 và 375 px: chi tiết tốt nghiệp của một sinh viên năm cuối đang chờ điểm; trang Cấu hình (hai tiêu chí bật được, đang tắt; **không bấm lưu**); thẻ chuỗi cảnh báo của một sinh viên đủ hai quyết định và một sinh viên có kỳ dự kiến; tab Lịch sử can thiệp (không còn dòng "—"); Tổng quan vai Cố vấn; hồ sơ có tín hiệu nợ; hai bộ lọc mức.
- [ ] **Step 4:** Ghi báo cáo (đã sửa gì, số người thuộc diện trước và sau, bằng chứng, điều chưa kiểm). Ghi rõ kết quả cảnh báo đã lưu chỉ đổi chữ khi tính lại (cập nhật dữ liệu hoặc lưu ngưỡng, do người dùng làm). Xoá bản sao CSDL.
