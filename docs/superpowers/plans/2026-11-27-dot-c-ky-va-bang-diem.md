# Đợt C — Bộ chọn học kỳ dùng chung và bảng điểm theo học kỳ đã học: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tổng quan, Tiến độ, Cảnh báo và Tốt nghiệp chọn học kỳ cùng một cách và giữ lựa chọn khi đổi trang; hồ sơ sinh viên có bảng điểm theo học kỳ đã học, đủ mọi lượt kể cả kỳ hè.

**Architecture:** Kỳ đang chọn nằm trên địa chỉ trang (`?term=2025-2026-HK02`); danh sách kỳ lấy từ `/api/v1/academic-context`. Backend tính lúc đọc, không thêm bảng, không lưu thêm gì: tiến độ nhận `academicTermId`, bảng điểm mới có một đường đọc riêng dựng từ lượt học, tổng kết kỳ và quyết định đã đồng bộ.

**Tech Stack:** Next.js 16.3.4, React 19, Prisma, PostgreSQL, `node:test` qua `tsx`.

**Spec:** `docs/superpowers/specs/2026-11-26-dong-thoi-gian-hoc-vu-design.md` mục 4 và 7; phạm vi theo `docs/superpowers/plans/2026-11-27-sua-phan-con-lai.md` (đợt C).

## Cần bạn quyết trước khi làm

Kế hoạch đang viết theo cột "Đề xuất". Bạn đổi câu nào thì sửa nhiệm vụ ghi ở cuối dòng.

| # | Câu hỏi | Đề xuất | Cách khác | Nhiệm vụ |
|---|---|---|---|---|
| 1 | Khi chưa chọn kỳ, các trang hiện kỳ nào? | Mỗi trang giữ mặc định hiện tại và ghi rõ mốc. Ví dụ (đo ngày 26/11) Tổng quan đọc đến hết HK02 2025-2026 được 294 người, Tiến độ đọc trước HK01 2026-2027 được 300 người | Mọi trang mặc định kỳ chính đã kết thúc gần nhất: số khớp ngay, nhưng trang Tốt nghiệp sẽ báo "Chưa có đợt" vì chỉ HK01 2026-2027 có đợt xét | 4–6 |
| 2 | Tổng quan hiện có hai ô "Năm học" và "Học kỳ". Thay bằng một ô chung? | Thay. Mất lựa chọn lọc "cả năm học" | Giữ hai ô ở Tổng quan, ba trang kia dùng ô chung | 4 |
| 3 | Tab "6. Đăng ký học phần" trong hồ sơ trùng bảng điểm mới, cột "Thời gian ghi nhận" là ngày tải dữ liệu. Bỏ? | Bỏ | Giữ nguyên | 9 |

## Khác thiết kế

- Mục 4 của thiết kế vẽ một mô-đun dòng thời gian mà ba chức năng cùng đọc. Đợt này chỉ dựng phần bảng điểm cần; ba chức năng giữ cách tính hiện có và được đối chiếu "khớp ở cùng kỳ" ở Task 10.
- Bảng điểm chỉ gắn nhãn "Cảnh báo: dự kiến"; giải thích đã có ở thẻ chuỗi cảnh báo đầu hồ sơ, không lặp lại.

## Global Constraints

- Dữ liệu nào không có trong APIdog thì không hiện mục đó. Giá trị thiếu ở một kỳ thì bỏ ô đó, không hiện 0.
- Không đổi cấu trúc CSDL; không thêm bước tính khi đồng bộ.
- Không ghi vào CSDL `cntt-portal`; chỉ kiểm trên bản sao. Người dùng tự chạy cập nhật và đánh giá thật.
- Kỳ đã qua chưa đánh giá cảnh báo: "Chưa đánh giá". Không có đợt xét tốt nghiệp: "Chưa có đợt". Không tính bù đợt tốt nghiệp cho kỳ cũ.
- Kỳ hè: chỉ hiện số liệu mô tả; cảnh báo và tốt nghiệp ghi "xét theo kỳ chính …" kèm đường chuyển sang kỳ đó. Không gọi API cảnh báo hoặc tốt nghiệp cho kỳ hè.
- Kỳ sau kỳ đang học không có trong danh sách chọn.
- Tải lỗi: hiện thông báo và nút "Thử lại", không hiện số 0 hay "không có dữ liệu".
- Vắng thi hiện đúng câu "Vắng thi — Trường ghi không đạt".
- Không làm ở đợt này (thuộc đợt D): giới hạn 12/16 tín chỉ kỳ hè, danh sách "đã cải thiện sau hè", tín hiệu trong kỳ.
- Không đưa tên, mã, số điện thoại sinh viên vào tệp commit hay báo cáo.
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js (nhất là `use-search-params.md`: phải bọc `<Suspense>`). Sau build hoặc typecheck, hoàn nguyên hai tệp `next-env.d.ts`.
- Không commit, gộp, chạy cho đến khi người dùng yêu cầu.
- Test backend (trong `apps/backend`): `npm test -- tests/<tệp>`; tệp mới phải thêm vào danh sách trong `scripts/run-tests.cjs`. Test frontend (trong `apps/frontend`): `node --require ../../scripts/node-platform-shim.cjs --import tsx --test tests/<tệp>`.

## Review Focus

1. Địa chỉ có kỳ sai hoặc kỳ tương lai (`?term=abc`, `?term=2026-2027-HK02`) → trang dùng mặc định, không lỗi, không gọi API với kỳ đó (Task 3).
2. Danh sách kỳ tải lỗi trong khi địa chỉ đã có kỳ → báo lỗi kèm "Thử lại", không hiện số mặc định dưới tên kỳ đó (Task 3).
3. Chọn kỳ cũ ở trang Tiến độ khi có khoá nhập học sau kỳ đó → khoá đó không có trong danh sách, trang không lỗi (Task 2).
4. Một học phần đăng ký hai lần trong cùng kỳ (có 4 trường hợp thật) → hiện đủ hai dòng, cùng số lần học (Task 7).
5. Người không có quyền xem quyết định hoặc cảnh báo mở bảng điểm → không có phần đó, bảng điểm vẫn hiện (Task 7, 8).

---

### Task 0: Chụp kết quả trước khi sửa

**Files:**
- Create (không commit, thư mục đã bị Git bỏ qua): `.codex-qa/qa-20261126/plan-c-snapshot.js`, kết quả `.codex-qa/qa-20261126/baseline-c/*.json`

**Interfaces:**
- Produces: `node plan-c-snapshot.js <thư mục ra>` ghi một tệp JSON cho mỗi lượt gọi, chỉ giữ số tổng (không tên, không mã). Task 10 chạy lại và so.

- [ ] **Step 1:** Tạo bản sao kiểm thử (`node .codex-qa/qa-20261126/prepare.cjs real`, `ux-accounts.cjs`), build mã tại `f0d1da8`, bật `qa-backend`, `qa-accounts`.
- [ ] **Step 2:** Viết script đăng nhập như `plan-ab-api.js` (mật khẩu lấy từ máy chủ nội bộ, không in) và lưu:
  - `/api/v1/dashboard/summary` không lọc, và với từng kỳ từ HK01 2022-2023 đến HK01 2026-2027;
  - `/api/v1/training-progress/overview?mode=summary`;
  - `/api/v1/reports/academic-warnings` không lọc và theo từng kỳ chính (giữ `counts`, `latestPeriod`);
  - `/api/v1/graduation-evaluations?pageSize=100&status=completed&latestPerScope=true` (giữ kỳ và các số đếm của mỗi đợt).
- [ ] **Step 3:** Chạy. Đạt khi mọi lượt trả 200 (kỳ hè của báo cáo cảnh báo được phép 422) và thư mục `baseline-c` có đủ tệp.

---

### Task 1: Danh sách kỳ để chọn

**Files:**
- Create: `apps/backend/lib/academic-timeline/term-options.ts`
- Modify: `apps/backend/lib/services/training-programs.ts` (cạnh `getCurrentAcademicContext`), `apps/backend/app/api/v1/academic-context/route.ts`, `apps/backend/lib/auth/api-permissions.ts`
- Test: `apps/backend/tests/term-options.test.ts` (thêm vào `scripts/run-tests.cjs`)

**Interfaces:**
- Produces:
  - `type TermOption = { id: string; academicYear: string; termCode: string; isSummer: boolean; isCurrent: boolean; anchor: SummerAnchor | null }` (`SummerAnchor` từ `lib/services/dashboard-period.ts`)
  - `buildTermOptions(terms: Array<{ id: string; academicYearId: string; sTermCode: string; sTermOrder: number; sIsSummer: boolean; isCurrent: boolean; startDate?: Date | null; endDate?: Date | null }>, years: Array<{ id: string; sYearCode: string }>): TermOption[]`
  - `TrainingProgramsService.getTermOptions(): Promise<TermOption[]>` (bỏ kỳ đã xoá)
  - `GET /api/v1/academic-context` trả `{ ...context, terms: TermOption[] }`; khi `context` là `null` vẫn trả `null`.

- [ ] **Step 1: Viết test**
  - `"term options stop at the current term, newest year first"`: dữ liệu giả hai năm, HK01 năm sau là kỳ hiện tại → không có HK02, HK03 năm sau; thứ tự: năm mới trước, trong năm HK02, HK01, HK03.
  - `"a summer option points at the main term before it"`: `anchor` của HK03 2025-2026 là HK02 2025-2026; `anchor` của kỳ chính là `null`.
  - `"without a current term every term is offered"`.
  - `"academic context is open to the four pages that pick a term"`: `requiredPermission("/api/v1/academic-context", "GET")` deepEqual `["progress.read", "student.read", "academic_warning.read", "graduation.read"]`.
- [ ] **Step 2:** `npm test -- tests/term-options.test.ts` → trượt vì chưa có module.
- [ ] **Step 3:** Cài đặt. Cắt kỳ tương lai bằng `compareAcademicTerms(term, current) <= 0`; `anchor` bằng `summerScope(...)?.anchor ?? null`.
- [ ] **Step 4:** Test đạt; `npm test` toàn bộ backend đạt.

---

### Task 2: Tiến độ theo kỳ đã chọn

**Files:**
- Create: `apps/backend/lib/services/progress-period.ts`
- Modify: `apps/backend/lib/services/dashboard-period.ts`, `apps/backend/lib/services/dashboard.ts` (chỗ dựng `progressAssessment`), `apps/backend/app/api/v1/training-progress/overview/route.ts`, `apps/backend/app/api/v1/students/[id]/training-progress/route.ts`
- Test: `apps/backend/tests/dashboard-period.test.ts`

**Interfaces:**
- Consumes: `TrainingProgramsService.getTermOptions()`, `classesAdmittedAfter`.
- Produces:
  - `progressAssessmentFor(term: { sTermCode: string; sTermOrder: number; isCurrent: boolean }, academicYear: string): { academicYear: string; termCode: string; termOrder: number; boundary: "END_OF_TERM" } | undefined`
  - `excludeClasses(scope: Prisma.StudentWhereInput, classIds: string[]): Prisma.StudentWhereInput` (trong `dashboard-period.ts`)
  - `loadProgressPeriod(academicTermId: string): Promise<{ assessment: ReturnType<typeof progressAssessmentFor>; admittedLaterClassIds: string[] }>`
  - `GET /api/v1/training-progress/overview?academicTermId=<uuid>`
  - `GET /api/v1/students/{id}/training-progress?academicTermId=<uuid>`

- [ ] **Step 1: Viết test**
  - `"a past term is read to its end, the current term as today"`: kỳ đã qua → `boundary: "END_OF_TERM"`; kỳ `isCurrent` → `undefined`. Thêm một ca kỳ hè đã qua → `END_OF_TERM`.
  - `"classes admitted after the term are left out, students without a class stay"`: `excludeClasses(scope, [])` trả đúng `scope`; với `["K49A"]` trả `{ AND: [scope, { OR: [{ sClassStudentId: null }, { sClassStudentId: { notIn: ["K49A"] } }] }] }`.
- [ ] **Step 2:** `npm test -- tests/dashboard-period.test.ts` → trượt.
- [ ] **Step 3:** Cài hai hàm; Tổng quan dùng `progressAssessmentFor` thay biểu thức tại chỗ.
- [ ] **Step 4:** `loadProgressPeriod`: mã không phải UUID → `ApiError("Mã học kỳ không hợp lệ.", "INVALID_REQUEST", 400)`; không có trong `getTermOptions()` (kể cả kỳ tương lai) → `ApiError("Không tìm thấy học kỳ.", "NOT_FOUND", 404)`.
- [ ] **Step 5:** Hai route. Overview: truyền `assessment`, bọc `scopeWhere` bằng `excludeClasses`, đổi `catch` sang `apiErrorResponse`. Route sinh viên: có cả `warningResultId` và `academicTermId` → 400 "Chỉ chọn một trong hai: kết quả cảnh báo hoặc học kỳ."; kết quả `null` khi đang xét theo kỳ → 404 "Sinh viên chưa nhập học ở kỳ này."
- [ ] **Step 6:** `npm test` toàn bộ backend đạt.

---

### Task 3: Bộ chọn kỳ dùng chung

**Files:**
- Create: `apps/frontend/lib/term-choice.ts`, `apps/frontend/lib/use-term-choice.ts`, `apps/frontend/components/TermSelect.tsx`
- Modify: `apps/frontend/components/Sidebar.tsx`
- Test: `apps/frontend/tests/term-choice.test.ts`

**Interfaces:**
- Consumes: `GET /api/v1/academic-context` → `terms: TermOption[]` (Task 1).
- Produces (`lib/term-choice.ts`):
  - `type TermOption` (cùng trường như Task 1), `type TermState = "loading" | "ready" | "failed"`
  - `formatTermParam(term: Pick<TermOption, "academicYear" | "termCode">): string` → `"2025-2026-HK02"`
  - `parseTermParam(value: string | null): { academicYear: string; termCode: string } | null` theo `/^(\d{4}-\d{4})-(HK0[1-3])$/`
  - `resolveTermChoice(value: string | null, options: TermOption[]): TermOption | null`
  - `canLoadPage(value: string | null, state: TermState): boolean` — không có kỳ hợp lệ về dạng trên địa chỉ thì `true` ngay; có thì chỉ `true` khi `ready`
  - `withTerm(href: string, value: string | null): string` — gắn `term` chỉ cho `/dashboard`, `/training-progress`, `/graduation-forecast`, `/reports`; `value` không hợp lệ thì trả `href`
  - `termTitle(term: Pick<TermOption, "academicYear" | "termCode">): string` → `"HK02 2025-2026"`
- Produces (`lib/use-term-choice.ts`): `useTermChoice(): { options: TermOption[]; value: string; selected: TermOption | null; state: TermState; ready: boolean; select(value: string): void; retry(): void }` — `ready = canLoadPage(...)`; `select` dùng `router.replace(url, { scroll: false })`, giữ tham số khác.
- Produces: `<TermSelect id label options value state onChange onRetry />`.

- [ ] **Step 1: Viết test**
  - `"a term parameter round-trips"`; `parseTermParam("abc")`, `("2025-2026-HK04")`, `(null)` → `null`.
  - `"an unknown or future term falls back to the default"`: `resolveTermChoice("2026-2027-HK02", options)` → `null`.
  - `"a page waits for the term list only when the address names a term"`: `canLoadPage(null, "loading") === true`; `canLoadPage("2025-2026-HK02", "loading") === false`; `(…, "failed") === false`; `(…, "ready") === true`; `canLoadPage("abc", "failed") === true`.
  - `"only the four assessment pages carry the term"`: `withTerm("/training-progress", "2025-2026-HK02") === "/training-progress?term=2025-2026-HK02"`; `withTerm("/students", …) === "/students"`.
  - `"the selector lists newest first with plain term names"`: `renderToStaticMarkup(<TermSelect …>)` có `<option value="">Mới nhất</option>`, `optgroup label="2025–2026"`, "Học kỳ 2", "Học kỳ 1", "Học kỳ hè" theo thứ tự; trạng thái `failed` có "Chưa tải được danh sách học kỳ." và nút "Thử lại".
- [ ] **Step 2:** Chạy test → trượt.
- [ ] **Step 3:** Cài ba tệp. Trong `Sidebar.tsx`, tách liên kết thành thành phần đọc `useSearchParams` để dùng `withTerm`, bọc `<Suspense>` với fallback là liên kết không tham số.
- [ ] **Step 4:** Test đạt.

---

### Task 4: Tổng quan dùng bộ chọn chung

**Files:**
- Modify: `apps/frontend/app/(dashboard)/dashboard/page.tsx`

**Interfaces:**
- Consumes: `useTermChoice`, `TermSelect`, `withTerm`, `formatTermParam`. API giữ nguyên (`academicYear`, `termCode`).

- [ ] **Step 1:** Bỏ `academicYear`, `termCode` khỏi `FilterState`, danh sách `academicYears` và hai ô chọn; thêm một `TermSelect`. Tham số gửi API lấy từ `choice.selected`; không gọi khi `!choice.ready`.
- [ ] **Step 2:** `anchorButton` gọi `choice.select(formatTermParam(anchor))`; nút đặt lại bộ lọc gọi `choice.select("")`; hai `router.push` sang Tiến độ và Tốt nghiệp bọc `withTerm(…, choice.value)`.
- [ ] **Step 3:** Bọc trang trong `<Suspense>`. Chạy `npm test` và `npm run typecheck` ở frontend → đạt (sửa test cũ nào bám vào hai ô đã bỏ).

---

### Task 5: Tiến độ dùng bộ chọn chung

**Files:**
- Modify: `apps/frontend/lib/term-choice.ts`, `apps/frontend/lib/student-progress-context.ts`, `apps/frontend/app/(dashboard)/training-progress/page.tsx`, `apps/frontend/components/training-progress/StudentProgressLookupTab.tsx`, `apps/frontend/components/training-progress/StudentProgressDetail.tsx`
- Test: `apps/frontend/tests/term-choice.test.ts`, `apps/frontend/tests/student-progress-context.test.ts`

**Interfaces:**
- Consumes: Task 2, 3.
- Produces:
  - `progressPeriodLabel(selected: TermOption | null, options: TermOption[]): string`
  - `studentProgressEndpoint(studentId: string, warningResultId?: string, academicTermId?: string): string`
  - `StudentProgressLookupTab({ term }: { term: TermOption | null })`; `StudentProgressDetail` thêm prop `academicTermId?: string`

- [ ] **Step 1: Viết test**
  - Nhãn: chọn kỳ đã qua → `"Tính đến hết HK02 2025-2026"`; không chọn hoặc chọn kỳ hiện tại → `"Trước HK01 2026-2027 (kỳ đang học)"`; không có danh sách → `""`.
  - Địa chỉ: `studentProgressEndpoint("A", undefined, "t1")` kết thúc bằng `/training-progress?academicTermId=t1`; có `warningResultId` thì bỏ qua `academicTermId`.
- [ ] **Step 2:** Chạy → trượt. **Step 3:** Cài đặt.
- [ ] **Step 4:** Trang: `TermSelect` và dòng nhãn trên danh sách; đợi `ready`. Tab tra cứu: thêm `academicTermId` vào tham số cả hai lượt gọi (`fetchOverview`, `loadSummary`) và vào khoá `summaryScope`, về trang 1 khi đổi kỳ; hộp chi tiết truyền `academicTermId`.
- [ ] **Step 5:** `npm test`, `npm run typecheck` frontend đạt.

---

### Task 6: Cảnh báo và Tốt nghiệp dùng bộ chọn chung

**Files:**
- Create: `apps/frontend/lib/assessment-period-view.ts`
- Modify: `apps/frontend/app/(dashboard)/reports/page.tsx`, `apps/frontend/app/(dashboard)/graduation-forecast/page.tsx`
- Test: `apps/frontend/tests/assessment-period-view.test.ts`

**Interfaces:**
- Consumes: `TermOption`, `useTermChoice`, `TermSelect`.
- Produces:
  - `warningPeriodView(selected: TermOption | null, evaluated: number | null): { kind: "SUMMER"; anchor: TermOption["anchor"] } | { kind: "UNEVALUATED"; message: string } | { kind: "RESULTS" }`
  - `graduationListUrl(selected: TermOption | null): string`
  - `latestRunTerm(runs: Array<{ assessmentAcademicYear?: string | null; assessmentTermCode?: string | null }>, options: TermOption[]): TermOption | null`

- [ ] **Step 1: Viết test**
  - Kỳ hè → `SUMMER` kèm `anchor`; kỳ chính đã chọn với `evaluated === 0` → `UNEVALUATED`, `message` là `"Chưa đánh giá"`; `evaluated === null` (chưa tải) hoặc không chọn kỳ → `RESULTS`.
  - `graduationListUrl(null)` bằng `"/api/v1/graduation-evaluations?pageSize=100&status=completed&latestPerScope=true"`; có kỳ thì thêm `&assessmentAcademicTermId=<id>`.
  - `latestRunTerm` trả kỳ đứng đầu `options` trong số các kỳ có đợt; không có đợt → `null`.
- [ ] **Step 2:** Chạy → trượt. **Step 3:** Cài ba hàm.
- [ ] **Step 4:** Trang Cảnh báo: thay ô `#report-term` bằng `TermSelect id="report-term"`; `const selectedTermId = choice.selected?.id ?? ""` (giữ tên biến). `SUMMER`: không gọi báo cáo, không cho xuất, hiện "Học kỳ hè không xét cảnh báo. Xét theo kỳ chính {termTitle}." với nút chuyển kỳ. `UNEVALUATED`: các ô số hiện "Chưa đánh giá". Hai tab hàng đợi và lịch sử giữ bộ lọc kỳ riêng.
- [ ] **Step 5:** Trang Tốt nghiệp: thêm `TermSelect`; tải bằng `graduationListUrl`; đổi kỳ thì bỏ đợt và sinh viên đang chọn. Kỳ hè: "Học kỳ hè không xét tốt nghiệp. Xét theo kỳ chính {termTitle}." với nút chuyển. Danh sách rỗng khi đã chọn kỳ: "Chưa có đợt xét tốt nghiệp ở {termTitle}." và nút "Xem {kỳ gần nhất có đợt}" (gọi thêm danh sách không lọc để tìm bằng `latestRunTerm`).
- [ ] **Step 6:** Bọc hai trang trong `<Suspense>`; `npm test`, `npm run typecheck` frontend đạt.

---

### Task 7: Dữ liệu bảng điểm theo học kỳ đã học

**Files:**
- Create: `apps/backend/lib/academic-timeline/term-history.ts`, `apps/backend/lib/services/student-term-history.ts`, `apps/backend/app/api/v1/students/[id]/timeline/route.ts`
- Modify: `apps/backend/lib/auth/api-permissions.ts`, `apps/backend/tests/fixtures/api-operations.json`
- Test: `apps/backend/tests/term-history.test.ts` (thêm vào `scripts/run-tests.cjs`)

**Interfaces:**
- Consumes: `buildAcademicTermLinks`, `compareAcademicTerms`, `normalizeProgramCourseCode`, `courseOutcome`, `classifyQd600YearLevel`, `loadAcademicDebt`, `standingDecisionRecords`, `studentWarningTermSets`, `loadStudentWarningSequence`, `GradesService.list(id, { view: "attempts" })`, `GradesService.summaries(id)`.
- Produces:

```ts
export type HistoryTerm = AcademicTermLinkInput & { academicYear: string; termCode: string; isCurrent: boolean };
export type HistoryAttempt = { offeringId: string; termId: string; programCode: string | null; courseCode: string; courseName: string;
  credits: number | null; score10: number | null; score4: number | null; mark: string | null; outcome: "passed" | "failed" | "pending" | "unknown" };
export type HistorySummary = { termId: string; programCode: string; registeredCredits: number | null; creditsEarned: number | null;
  gpa10: number | null; gpa4: number | null; cumulativeCredits: number | null; cumulativeGpa10: number | null; cumulativeGpa4: number | null; classificationName: string | null };
export type HistoryDecision = { id: string; termId: string; name: string; number: string; signedAt: string | null };
export type HistoryWarning = "DECISION" | "APPEALED" | "LEAVE" | "PROVISIONAL";
export type TermBlock = {
  term: { id: string; academicYear: string; termCode: string; isSummer: boolean; isCurrent: boolean };
  summary: HistorySummary | null;
  yearLevel: { level: 1 | 2 | 3 | 4; afterSummer: boolean } | null;
  warnings: HistoryWarning[] | null;
  decisions: HistoryDecision[] | null;
  attempts: Array<HistoryAttempt & { attemptNo: number }>;
  summers: TermBlock[];
  afterSummer: { cumulativeCredits: number | null; debtCredits: number | null } | null;
};
export function buildTermHistory(input: {
  terms: HistoryTerm[]; programCode: string | null; attempts: HistoryAttempt[]; summaries: HistorySummary[];
  decisions: HistoryDecision[] | null; warnings: Map<string, HistoryWarning[]> | null; debtAfterSummer: Map<string, number>;
}): TermBlock[];
export function loadStudentTermHistory(studentId: string, include: { decisions: boolean; warnings: boolean }):
  Promise<{ terms: TermBlock[]; unscoped: Awaited<ReturnType<typeof GradesService.summaries>>["unscopedGrades"] }>;
```

Quy tắc của `buildTermHistory`:
- Kỳ xuất hiện khi có lượt học, tổng kết hoặc quyết định. Mới nhất đứng đầu; lượt học trong kỳ xếp theo mã học phần.
- `attemptNo` = 1 + số kỳ **trước đó** có cùng học phần (so bằng `normalizeProgramCourseCode`). Hai lượt trong cùng một kỳ có cùng số.
- Kỳ hè nằm trong `summers` của kỳ chính liền trước (tạo khối kỳ chính rỗng nếu kỳ đó không có dữ liệu); không có kỳ chính trước thì đứng riêng.
- Tổng kết: lấy dòng đúng `programCode` của sinh viên, không có thì dòng đầu.
- `yearLevel` chỉ cho kỳ chính, theo `classifyQd600YearLevel` của tín chỉ tích lũy; có tổng kết kỳ hè ngay sau thì dùng số của kỳ hè và `afterSummer: true` (Đ15.8). Thiếu số thì `null`.
- `afterSummer` chỉ cho kỳ hè; từng giá trị thiếu là `null`, cả hai thiếu thì `afterSummer: null`.

- [ ] **Step 1: Viết test** (dữ liệu giả, một sinh viên)
  - `"summer attempts stay under the main term before them"`: lượt trượt ở HK03 nằm trong `summers[0].attempts` của khối HK02; không mất lượt nào (tổng số lượt đầu ra bằng đầu vào).
  - `"repeat attempts are numbered by term"`: F ở HK01, học lại HK03 → `attemptNo` 1 và 2; hai lượt cùng mã trong một kỳ → cùng số, cả hai còn.
  - `"year level uses the credits after summer"`: HK02 tích lũy 68, hè 72 → `{ level: 3, afterSummer: true }`; không có hè → `{ level: 2, afterSummer: false }`; tích lũy `null` → `null`.
  - `"permissions that are missing leave the parts out"`: `decisions: null, warnings: null` → mọi khối có `decisions === null`, `warnings === null`.
  - `"a term with only a decision still appears"`.
  - `"the current term is marked"`: khối của kỳ `isCurrent` có `term.isCurrent === true`.
  - Quyền: `requiredPermission("/api/v1/students/x/timeline", "GET") === "grade.read"`.
- [ ] **Step 2:** `npm test -- tests/term-history.test.ts` → trượt. **Step 3:** Cài hàm thuần. Test đạt.
- [ ] **Step 4:** Loader: tổng kết kỳ đọc thẳng từ `studentTermSummary` (`summaries()` không trả tín chỉ tích lũy, chỉ dùng cho `unscoped`); ghép lượt học vào kỳ theo `academicYear` + `termCode`; `mark = specialCode || letterGrade`; `outcome = courseOutcome(item)`. Nhãn cảnh báo (khi được phép): `official` → `DECISION`, `appealed` → `APPEALED`, `leave` → `LEAVE`, mục `PROVISIONAL` của `loadStudentWarningSequence` → `PROVISIONAL`. Nợ sau hè: `loadAcademicDebt([id], programId, summerTermId)`, **chỉ lấy khi `dataStatus === "COMPLETE"`** (dữ liệu thật: 179/180 lượt đủ).
- [ ] **Step 5:** Route: `requireStudentPermission(request, id, "grade.read")`; `include` theo `hasPermission(auth.actor, "decision.read")` và `"academic_warning.read"`; lỗi qua `apiErrorResponse`. Thêm `"GET /students/{param}/timeline"` vào `api-operations.json` (trước `training-progress`).
- [ ] **Step 6:** `npm test` toàn bộ backend đạt.

---

### Task 8: Tab Bảng điểm hai cách xem, "Vắng thi", GPA kỳ gần nhất

**Files:**
- Create: `apps/frontend/components/students/TermHistory.tsx`, `apps/frontend/components/students/TranscriptTab.tsx`
- Modify: `apps/frontend/lib/student-academic-display.ts`, `apps/frontend/components/training-progress/StudentProgressDetail.tsx`, `apps/frontend/app/(dashboard)/students/[id]/page.tsx`
- Delete: `apps/frontend/components/students/StudentTranscript.tsx`, `apps/frontend/lib/semester-grade-summary.ts`, `apps/backend/tests/semester-grade-summary.test.ts` (và dòng trong `run-tests.cjs`)
- Test: `apps/frontend/tests/student-academic-display.test.ts`

**Interfaces:**
- Consumes: đáp án của `GET /api/v1/students/{id}/timeline` (kiểu `TermBlock` của Task 7, khai báo lại trong `TermHistory.tsx`).
- Produces: `courseResultLabel(outcome: "passed" | "failed" | "pending" | "unknown", mark: string | null): string`; `<TermHistory terms unscoped />`; `<TranscriptTab studentId />`.

Bố cục "Theo học kỳ đã học" (kỳ mới nhất mở sẵn, kỳ khác thu gọn):

```
▾ 2025–2026 · HK2    GPA kỳ (hệ 4, hệ 10) · tích lũy (hệ 4, hệ 10) · TC đăng ký/đạt · Năm 3 (sau hè)    [Cảnh báo: dự kiến]
    Mã HP | Tên | TC | Điểm 10 | Điểm 4 | Chữ | Kết quả            (kèm "lần học thứ 2" khi lớn hơn 1)
    Quyết định trong kỳ: tên · số · ngày ký
    └ Học kỳ hè    GPA hè · TC đạt/đăng ký · "Sau hè: tích lũy 72 TC, nợ còn lại 4 TC"
Công nhận, chưa gắn học kỳ (chỉ khi có)
```

- [ ] **Step 1: Viết test**
  - `courseResultLabel`: `passed` → "Đạt", `failed` → "Không đạt", `pending` → "Chờ điểm", `unknown` → "Chưa rõ kết quả"; mark `VT`: `failed` → "Vắng thi — Trường ghi không đạt", `passed` → "Vắng thi — Trường ghi đạt", còn lại → "Vắng thi — chưa rõ kết quả".
  - Sửa test cũ: `courseFailureLabel` với `VT` khớp `/Vắng thi — Trường ghi không đạt/`.
  - `"the latest term with a GPA is a main term"`: `[HK02 có GPA, HK03 hè có GPA]` → `latestTermWithGpa` trả HK02.
  - `TermHistory` (thay test cũ của `StudentTranscript`): markup có lượt kỳ hè kèm "Học kỳ hè", "Sau hè: tích lũy 72 TC, nợ còn lại 4 TC", "lần học thứ 2", "Năm 3 (sau hè)", "Cảnh báo: dự kiến"; kỳ `isCurrent` có "Đang học"; với `warnings: null`, `decisions: null` thì không có "Cảnh báo" và "Quyết định trong kỳ"; `afterSummer.debtCredits: null` thì không có "nợ còn lại".
- [ ] **Step 2:** Chạy → trượt.
- [ ] **Step 3:** `courseResultLabel`; `courseFailureLabel` dùng nó cho `VT`; `latestTermWithGpa` thêm điều kiện không phải kỳ hè (kiểu `T` thêm `isSummer?: boolean`).
- [ ] **Step 4:** `TermHistory`. Nhãn cảnh báo: `DECISION` "Cảnh báo: quyết định", `APPEALED` "Đã được cứu xét", `LEAVE` "Nghỉ học có phép", `PROVISIONAL` "Cảnh báo: dự kiến".
- [ ] **Step 5:** `TranscriptTab`: hai nút `Theo học kỳ đã học` (mặc định) và `Theo chương trình đào tạo` (`aria-pressed`); tải `timeline` có trạng thái đang tải, lỗi và "Thử lại"; cách xem thứ hai là `StudentProgressDetail view="transcript"`.
- [ ] **Step 6:** `StudentProgressDetail`: bỏ prop `termGradeSummaries` và khối "Tổng kết học kỳ" (số đó thuộc kỳ lịch, không thuộc học kỳ chương trình); huy hiệu `FAILED` có chữ `VT` hiện "Vắng thi — Trường ghi không đạt". Trang hồ sơ: tab "3. Bảng điểm" chỉ hiện `<TranscriptTab key={studentId} studentId={studentId} />`, phần tải dữ liệu của trang giữ nguyên.
- [ ] **Step 7:** Xoá ba tệp thừa; `npm test` và `npm run typecheck` ở cả hai app đạt.

---

### Task 9: Bỏ tab "Đăng ký học phần" (theo câu 3)

**Files:**
- Modify: `apps/frontend/app/(dashboard)/students/[id]/page.tsx`
- Test: `apps/frontend/tests/student-academic-display.test.ts`

- [ ] **Step 1:** Test đọc mã trang: không còn `"registrations"`, có `"6. Cảnh báo học vụ"` → trượt.
- [ ] **Step 2:** Bỏ tab, kiểu, quyền, state, lượt tải và phần hiển thị; đổi "7. Cảnh báo học vụ" thành "6. Cảnh báo học vụ". API `registrations` giữ nguyên.
- [ ] **Step 3:** `npm test`, `npm run typecheck` frontend đạt.

---

### Task 10: Kiểm trên bản sao và ghi kết quả

**Files:**
- Create: `docs/reports/KET_QUA_SUA_DOT_C_2026-11-27.md`
- Modify: `docs/superpowers/plans/2026-11-27-sua-phan-con-lai.md` (dòng Tiến độ)

- [ ] **Step 1:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` ở gốc đều đạt; `git checkout -q -- apps/backend/next-env.d.ts apps/frontend/next-env.d.ts`.
- [ ] **Step 2:** Chạy lại bản sao; `node plan-c-snapshot.js after-c`; so với `baseline-c`. Đạt khi mọi số giống hệt. Khác thì tìm nguyên nhân trước khi đi tiếp.
- [ ] **Step 3: Khớp ở cùng kỳ** — với từng kỳ chính từ HK01 2022-2023 đến HK02 2025-2026 và HK01 2026-2027: số tiến độ của Tổng quan bằng `overview?mode=summary&academicTermId=`; số cảnh báo của Tổng quan bằng đỏ + vàng của báo cáo cảnh báo (hoặc cùng "Chưa đánh giá"); số tốt nghiệp của Tổng quan khớp các đợt của kỳ đó trong trang Tốt nghiệp, cùng phạm vi khóa (hoặc cùng "Chưa có đợt"). Không lệch mục nào.
- [ ] **Step 4: Hồ sơ thử kỳ hè** — chọn trên bản sao một sinh viên có lượt trượt kỳ hè: số lượt của `timeline` (gộp `summers`) bằng số dòng `grades?view=attempts` và bằng truy vấn đếm độc lập; lặp cho toàn bộ sinh viên có học hè (đếm, không ghi tên).
- [ ] **Step 5: Giao diện** (1440 và 375 px; admin và cố vấn): đổi kỳ ở một trang rồi sang trang khác vẫn giữ; tải lại trang giữ kỳ; kỳ hè, kỳ chưa đánh giá, địa chỉ sai; hai cách xem bảng điểm; không lỗi console, không tràn ngang.
- [ ] **Step 6:** Ghi báo cáo (số liệu, phần chưa kiểm được), sửa dòng tiến độ, dọn bản sao và máy chủ kiểm thử.
