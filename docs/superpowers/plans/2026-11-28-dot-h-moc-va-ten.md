# Đợt H — Mốc và tên: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ô chọn kỳ ghi rõ kỳ đang hiện; hai cách tính "năm" được gọi tên; danh sách cảnh báo chỉ lọc kỳ có kết quả, bớt cột trống và xếp theo số lý do trong cùng mức.

**Architecture:** Mỗi trang giữ cách chọn kỳ mặc định hiện nay và đưa tên kỳ đó cho `TermSelect`. Máy chủ chỉ đổi ba chỗ: câu của thẻ tốt nghiệp, danh sách kỳ của bộ lọc cảnh báo và thứ tự danh sách cần can thiệp. Còn lại là chữ và cột trên giao diện. Không đổi cấu trúc CSDL, quyền hay cách tính.

**Tech Stack:** Next.js 16.3.4, React 19, Prisma, PostgreSQL, `node:test` qua `tsx`.

**Spec:** dòng H và quyết định số 3 trong `docs/superpowers/plans/2026-11-28-sua-theo-danh-gia-vai.md`; mục 3 dòng 9, 10, 13 trong `docs/reports/DANH_GIA_THEO_VAI_2026-11-28.md`.

## Số đo ngày 28/11/2026 (bản gốc, phiên chỉ đọc, chỉ đếm)

Đếm bằng truy vấn trực tiếp nên có thể lệch vài hồ sơ so với màn hình.

| Số | Giá trị |
|---|---|
| Kỳ mà "Mới nhất" đang chỉ | Tổng quan, Cảnh báo: HK02 2025-2026. Tiến độ: trước HK01 2026-2027. Xét tốt nghiệp: HK01 2026-2027 |
| Kỳ chính trong ô lọc của danh sách cảnh báo | 10, trong đó 8 có kết quả (HK01 và HK02 2026-2027 không có) |
| Hồ sơ mới nhất của sinh viên đang ở mức cảnh báo | 326: Nguy cơ cao 180 (1–9 lý do), Cần chú ý 146 (1–5 lý do) |
| Trong đó có ngày theo dõi tiếp | 23 |
| Thời điểm "Cập nhật" khác nhau (tính đến phút) | 4 |
| Trong các đợt xét HK01 2026-2027 | K46 (khóa cuối) 104 sinh viên; năm thứ 4 theo tín chỉ tích lũy 100 (99 K46, 1 K47) |

## Cần bạn xem trước khi làm

| # | Việc | Kế hoạch làm | Cách khác |
|---|---|---|---|
| 1 | "Mới nhất" mỗi trang một kỳ (quyết định số 3) | Giữ kỳ mặc định từng trang; mục đầu của ô chọn ghi "Mới nhất · Học kỳ 2 · 2025–2026" | Ép mọi trang về một kỳ |
| 2 | Bấm thẻ Tiến độ trên Tổng quan (kế hoạch tổng chưa nói) | Mở trang Tiến độ đúng kỳ thẻ đang đếm, để hai số cùng mốc | Mở "Mới nhất" như hiện nay, số khác vì mốc khác |
| 3 | Hai cách tính "năm" | Tab Làm đồ án và tệp xuất ghi "năm thứ 4 theo tín chỉ tích lũy (từ 105 tín chỉ)"; mô tả trang ghi khóa cuối tính từ học kỳ thứ 9 theo năm nhập học | Chỉ sửa tab Làm đồ án |
| 4 | "Theo dõi tiếp" | Bỏ cột; hồ sơ nào có ngày thì ghi dưới "Trạng thái xử lý" | Giữ cột, chỉ hiện khi danh sách đang lọc có ngày |
| 5 | Xếp trong cùng mức | Số lý do đang hiện ở cột "Lý do" (gồm gần ngưỡng), nhiều trước; rồi lớp, tên | Chỉ đếm lý do vượt ngưỡng |
| 6 | Ô lọc kỳ | Kỳ có lượt đánh giá hoàn tất (8 kỳ); ở Lịch sử đổi "Học kỳ hoàn tất" thành "Học kỳ đánh giá" vì ô này lọc theo kỳ đánh giá | Chỉ liệt kê kỳ đang có hồ sơ trong danh sách (2 kỳ) |

## Global Constraints

- Không đổi cấu trúc CSDL, quyền, seed; không đổi cách tính cảnh báo, tiến độ, xét tốt nghiệp, cách mở và đóng hồ sơ.
- Mỗi trang giữ cách chọn kỳ mặc định hiện nay; kỳ chọn vẫn nằm ở `?term=`.
- Tên mức cảnh báo, bộ lọc khác và phạm vi theo vai giữ nguyên.
- Dữ liệu nào không có trong APIdog thì không hiện.
- Không ghi vào CSDL `cntt-portal`; chỉ kiểm trên bản sao, rồi xoá bản sao.
- Không đưa tên, mã, số điện thoại sinh viên hay nội dung ghi chú vào tệp commit hoặc báo cáo. Test dùng dữ liệu bịa.
- Chữ trên màn hình không nhỏ hơn 12 px; ở 375 px trang không tràn ngang.
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js. Sau build hoặc typecheck, hoàn nguyên hai tệp `next-env.d.ts`.
- Không commit, gộp, chạy cho đến khi người dùng yêu cầu. Vì vậy các task không có bước commit.
- Test backend (trong `apps/backend`): `npm test -- tests/<tệp>`. Test frontend (trong `apps/frontend`): `npm test`.

## Review Focus

1. Đổi từ một kỳ đã chọn về "Mới nhất" khi dữ liệu chưa tải xong hoặc tải lỗi → ô chọn không được ghi kỳ cũ là kỳ mới nhất (Task 1).
2. Vai không đọc được cảnh báo, hoặc phạm vi chưa có kết quả → Tổng quan ghi đúng kỳ đang đếm, hoặc chỉ ghi "Mới nhất" (Task 1, 5).
3. Chọn một kỳ chưa đánh giá ở tab tổng quan Cảnh báo → ô lọc của danh sách vẫn đủ 8 kỳ có kết quả (Task 4).
4. Nhiều hồ sơ cùng mức, cùng số lý do nằm vắt qua hai trang → thứ tự ổn định, không ai lặp hay mất (Task 4, 5).
5. Tên dài ("Mới nhất · trước Học kỳ 1 · 2026–2027", nhãn mới trong tệp Excel) → không tràn ở 375 px, không bị cắt trong tệp (Task 5).

---

### Task 1: Ô chọn kỳ ghi kỳ đang hiện

**Files:**
- Modify: `apps/frontend/lib/term-choice.ts`, `components/TermSelect.tsx`, `lib/dashboard-cards.ts`, `lib/assessment-period-view.ts`, `components/graduation/ThesisList.tsx`, `components/graduation/BlockingCourses.tsx`, bốn trang `app/(dashboard)/{dashboard,reports,training-progress,graduation-forecast}/page.tsx`
- Test: `apps/frontend/tests/term-choice.test.ts`, `dashboard-cards.test.ts`, `assessment-period-view.test.ts`

**Interfaces:**
- Produces:
  - `termName(term: Pick<TermOption, "academicYear" | "termCode">): string` — `Học kỳ 2 · 2025–2026`; `HK03` là `Học kỳ hè · 2025–2026`
  - `latestOptionLabel(shown: Pick<TermOption, "academicYear" | "termCode"> | null | undefined, before?: boolean): string` — `Mới nhất`, `Mới nhất · <tên>` hoặc `Mới nhất · trước <tên>`
  - `TermSelect` thêm prop `latestLabel?: string` (mặc định `Mới nhất`); các mục kỳ dùng `termName`
  - `dashboardLatestTerm(summary: DashboardCardSource, loadedFor: string | null, chosen: string): { academicYear: string; termCode: string } | null` — lấy `summary.currentTerm`, chỉ khi `chosen === ""`, `loadedFor === ""` và có `academicYear`; `DashboardCardSource` thêm `currentTerm?: { academicYear: string | null; termCode: string } | null`
  - `graduationShownTerm(shown: RunTerm | null, runs: RunTerm[], options: TermOption[]): TermOption | null` — kỳ của đợt đang xem, không có thì `latestRunTerm(runs, options)`
  - `ThesisList` và `BlockingCourses` thêm prop `onLatestTerm?: (termId: string | null) => void`, gọi với `termId` máy chủ trả về khi dữ liệu tải với `term === null` (hai tab này để máy chủ chọn kỳ)

- [ ] **Step 1: Viết test**

```ts
test("the latest option names the term the page is showing", () => {
  assert.equal(latestOptionLabel(options[1]), "Mới nhất · Học kỳ 2 · 2025–2026");
  assert.equal(latestOptionLabel(options[0], true), "Mới nhất · trước Học kỳ 1 · 2026–2027");
  assert.equal(termName(options[3]), "Học kỳ hè · 2025–2026");
  assert.equal(latestOptionLabel(null), "Mới nhất");
  assert.equal(latestOptionLabel(undefined, true), "Mới nhất");
  const html = renderToStaticMarkup(createElement(TermSelect, { id: "t", label: "Học kỳ", options, value: "", state: "ready",
    onChange() {}, onRetry() {}, latestLabel: "Mới nhất · Học kỳ 2 · 2025–2026" }));
  assert.match(html, /<option value=""[^>]*>Mới nhất · Học kỳ 2 · 2025–2026<\/option>/);
});

test("every page with the selector tells it which term is the latest", () => {
  for (const page of ["dashboard", "reports", "training-progress", "graduation-forecast"]) {
    assert.match(fs.readFileSync(`app/(dashboard)/${page}/page.tsx`, "utf8"), /latestLabel=/, page);
  }
});

test("the blocking and thesis tabs report the term the server picked", () => {
  for (const file of ["components/graduation/ThesisList.tsx", "components/graduation/BlockingCourses.tsx", "app/(dashboard)/graduation-forecast/page.tsx"]) {
    assert.match(fs.readFileSync(file, "utf8"), /onLatestTerm/, file);
  }
});
```

```ts
// dashboard-cards.test.ts
test("the dashboard names a latest term only from figures loaded for it", () => {
  const summary = { currentTerm: { academicYear: "2025-2026", termCode: "HK02" } };
  assert.deepEqual(dashboardLatestTerm(summary, "", ""), summary.currentTerm);
  assert.equal(dashboardLatestTerm(summary, "2024-2025-HK01", ""), null);
  assert.equal(dashboardLatestTerm(summary, "", "2024-2025-HK01"), null);
  assert.equal(dashboardLatestTerm(summary, null, ""), null);
  assert.equal(dashboardLatestTerm({ currentTerm: { academicYear: null, termCode: "HK02" } }, "", ""), null);
  assert.equal(dashboardLatestTerm(null, "", ""), null);
});

// assessment-period-view.test.ts
test("the graduation page names the run on screen, else the newest run", () => {
  const term = (academicYear: string, termCode: string) => ({ id: `${academicYear}${termCode}`, academicYear, termCode, isSummer: false, isCurrent: false, anchor: null });
  const options = [term("2026-2027", "HK01"), term("2025-2026", "HK02")];
  const run = (assessmentAcademicYear: string, assessmentTermCode: string) => ({ assessmentAcademicYear, assessmentTermCode });
  const runs = [run("2025-2026", "HK02"), run("2026-2027", "HK01")];
  assert.equal(graduationShownTerm(runs[0], runs, options), options[1]);
  assert.equal(graduationShownTerm(null, runs, options), options[0]);
  assert.equal(graduationShownTerm(null, [], options), null);
});
```

- [ ] **Step 2:** `npm test` trong `apps/frontend`. Expected: các test mới FAIL (thiếu hàm và prop).
- [ ] **Step 3:** Viết các hàm và prop, rồi nối vào bốn trang. Chỉ đưa `latestLabel` khi đang ở "Mới nhất" và dữ liệu trên màn hình đúng là của lựa chọn đó; còn lại để mặc định.
  - Tổng quan: lưu lựa chọn mà `summaryData` được tải cho (`""` hoặc `?term=`) cùng lúc với dữ liệu; dùng `dashboardLatestTerm`.
  - Cảnh báo: `report.latestPeriod` khi không chọn kỳ, `!awaitingTerm && !otherTermShown`.
  - Tiến độ: `latestOptionLabel(kỳ đang học, true)`; dòng chữ `progressPeriodLabel` cạnh ô chọn chỉ còn khi đã chọn kỳ.
  - Xét tốt nghiệp: tab danh sách dùng `graduationShownTerm(shownRun, runs, term.options)` khi `!awaitingTerm && !loading`. Tab Môn còn vướng và Làm đồ án dùng `termId` nhận qua `onLatestTerm`, giữ riêng cho từng tab, tìm trong `term.options` (mở thẳng tab Làm đồ án không tải danh sách đợt xét).
- [ ] **Step 4:** `npm test`, `npm run typecheck`. Expected: PASS.

### Task 2: Thẻ trên Tổng quan nói rõ kỳ

**Files:**
- Modify: `apps/backend/lib/services/dashboard-period.ts`, `lib/services/dashboard.ts`; `apps/frontend/lib/dashboard-cards.ts`, `app/(dashboard)/dashboard/page.tsx`
- Test: `apps/backend/tests/dashboard-period.test.ts`, `apps/frontend/tests/dashboard-cards.test.ts`

**Interfaces:**
- Consumes: `dashboardLatestTerm` (Task 1), `formatTermParam`, `withTerm`.
- Produces:
  - `graduationForecastReason(counts, summerReason?: string, termLabel?: string)` — không có đợt và có `termLabel`: `Chưa có đợt xét ở <termLabel>`; không có `termLabel`: `Chưa có đợt` như cũ
  - `progressCardTerm(chosen: string, latest: { academicYear: string; termCode: string } | null): string` — `chosen` nếu có, không thì tham số của `latest`, không có nữa thì `""`

- [ ] **Step 1: Viết test**

```ts
// dashboard-period.test.ts
assert.equal(graduationForecastReason(null, undefined, "HK02 2025-2026"), "Chưa có đợt xét ở HK02 2025-2026");
assert.equal(graduationForecastReason(null, "Xét theo kỳ chính HK02 2024-2025", "HK03 2024-2025"), "Xét theo kỳ chính HK02 2024-2025");
assert.equal(graduationForecastReason(graduationForecastCounts(rows, () => false), undefined, "HK02 2025-2026"), "Chưa có khóa năm cuối ở kỳ này");

// dashboard-cards.test.ts
test("the progress card opens the term it counted", () => {
  const latest = { academicYear: "2025-2026", termCode: "HK02" };
  assert.equal(progressCardTerm("", latest), "2025-2026-HK02");
  assert.equal(progressCardTerm("2024-2025-HK01", latest), "2024-2025-HK01");
  assert.equal(progressCardTerm("", null), "");
});
```

- [ ] **Step 2:** Chạy hai tệp test. Expected: FAIL.
- [ ] **Step 3:** Viết hai hàm. `dashboard.ts` truyền nhãn của kỳ đang xem (`termAnchor(...)?.label`). Thẻ Tiến độ dùng `withTerm("/training-progress", progressCardTerm(term.value, latest))` cho cả bấm và phím. Thẻ tốt nghiệp giữ đường dẫn hiện nay.
- [ ] **Step 4:** Chạy lại. Expected: PASS.

### Task 3: Gọi tên hai cách tính "năm"

**Files:**
- Modify: `apps/backend/lib/services/thesis-eligibility.ts`; `apps/frontend/components/graduation/ThesisList.tsx`, `app/(dashboard)/graduation-forecast/page.tsx`
- Test: `apps/backend/tests/thesis-eligibility.test.ts` (sửa hai khẳng định ở dòng 125 và 131), `apps/frontend/tests/thesis-view.test.ts`

Chữ cố định:

| Chỗ | Chữ |
|---|---|
| Mô tả trang, tab Làm đồ án | `Ai được làm đồ án tốt nghiệp ở kỳ đang xem, ai chưa đăng ký.` |
| Mô tả trang, hai tab còn lại | `Sinh viên khóa cuối ở kỳ đang xem (từ học kỳ thứ 9 theo năm nhập học): ai đủ yêu cầu, ai còn vướng gì.` |
| Dòng dưới tiêu đề danh sách đồ án | `Sinh viên năm thứ 4 theo tín chỉ tích lũy (từ 105 tín chỉ) • Điều kiện: GPA tích lũy từ 2,00 (Điều 12.3a Quy chế 600)` |
| Danh sách đồ án trống | `Không có sinh viên năm thứ 4 theo tín chỉ tích lũy trong học kỳ này.` |
| `subtitle` của tệp xuất | `<kỳ> \| Điều 12.3a Quy chế 600: năm thứ 4 theo tín chỉ tích lũy (từ 105 tín chỉ), GPA tích lũy từ 2,00` |
| Dòng tổng đầu tiên của tệp xuất | `Sinh viên năm thứ 4 theo tín chỉ tích lũy` |

- [ ] **Step 1:** Sửa hai khẳng định của `thesis-eligibility.test.ts` theo bảng; thêm vào `thesis-view.test.ts` khẳng định đọc mã nguồn: `ThesisList.tsx` có `theo tín chỉ tích lũy (từ 105 tín chỉ)`, trang tốt nghiệp có cả hai câu mô tả.
- [ ] **Step 2:** Chạy hai tệp test. Expected: FAIL.
- [ ] **Step 3:** Đổi chữ; mô tả trang chọn theo `thesisTab`.
- [ ] **Step 4:** Chạy lại. Expected: PASS.

### Task 4: Danh sách cảnh báo

**Files:**
- Modify: `apps/backend/lib/services/reports.ts` (`filterOptions`, khoảng dòng 554), `lib/services/intervention-cases.ts` (`explainQueueRows`, `list`); `apps/frontend/lib/intervention-queue.ts`, `app/(dashboard)/reports/page.tsx`
- Test: `apps/backend/tests/warning-report-coverage.test.ts`, `intervention-cases.test.ts`; `apps/frontend/tests/intervention-queue.test.ts`

**Interfaces:**
- Produces:
  - `filterOptions.terms`: chỉ các kỳ chính (trong năm học đang lọc, nếu có) có lượt `completed`, `runMode: "OFFICIAL"`; không phụ thuộc kỳ đang xem ở tab tổng quan
  - `explainQueueRows(rows, titles?: Map<string, string[]>)`
  - `followUpText(nextFollowUpAt: string | null): string | null` — `Theo dõi tiếp: dd/mm/yyyy`

- [ ] **Step 1: Test bộ lọc kỳ.** Trong test hiện có, thêm vào mock `academicTerm.findMany` kỳ `{ id: "empty-term", academicYearId: "year", sTermCode: "HK01", sTermOrder: 1, sIsSummer: false }`; cho mock `academicWarningRun.findMany` trả `[{ assessmentAcademicTermId: "term" }]` khi truy vấn có `select` (các truy vấn khác giữ khẳng định `omit.sourceSnapshot`). Thêm:

```ts
assert.deepEqual(overview.filterOptions.terms.map(term => term.value), ["term"]);
const unevaluated = await ReportsService.academicWarningStudents({ academicTermId: "empty-term" }, scope);
assert.deepEqual(unevaluated.filterOptions.terms.map(term => term.value), ["term"]);
```

- [ ] **Step 2: Test thứ tự**

```ts
test("within one level the queue puts more reasons first, then class and name", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const studentC = "77777777-7777-4777-8777-777777777777";
  try {
    addRun(state, "weight", [
      { studentId: IDS.studentA, status: "HIGH_RISK", code: "SV001" },
      { studentId: IDS.studentB, status: "HIGH_RISK", code: "SV002" },
      { studentId: studentC, status: "HIGH_RISK", code: "SV003" },
    ]);
    await InterventionCasesService.syncInterventionCasesForRun("weight");
    const reason = (index: number, title: string, details: object = { isThresholdBreached: true }) =>
      state.reasons.push({ studentResultId: `weight-result-${index}`, reasonCode: title, severity: "high", title, details });
    reason(0, "A");
    reason(1, "A"); reason(1, "B", { isNearThreshold: true });
    reason(2, "A"); reason(2, "Quiet", { isThresholdBreached: false });
    const codes = [];
    for (const page of [1, 2, 3]) codes.push((await InterventionCasesService.list({ page, pageSize: 1 }, adminActor)).items[0].student.studentCode);
    assert.deepEqual(codes, ["SV002", "SV001", "SV003"]);
  } finally { cleanup(); }
});
```

- [ ] **Step 3: Test giao diện**

```ts
test("the queue shows a follow-up date only on a case that has one", () => {
  assert.equal(followUpText(null), null);
  assert.equal(followUpText("2026-10-12T05:00:00Z"), "Theo dõi tiếp: 12/10/2026");
  const reports = fs.readFileSync("app/(dashboard)/reports/page.tsx", "utf8");
  assert.doesNotMatch(reports, /title: "Cập nhật"|title: "Theo dõi tiếp"|Học kỳ hoàn tất/);
  assert.match(reports, /followUpText\(/);
});
```

- [ ] **Step 4:** Chạy ba tệp test. Expected: FAIL.
- [ ] **Step 5:** Viết mã. Chế độ `current`: nạp lý do một lần cho mọi dòng đã lọc, xếp theo mức, rồi số tiêu đề giảm dần, rồi `compareStudentOrder`; dùng lại kết quả đó cho trang. Chế độ khác giữ thứ tự và chỉ nạp lý do cho trang. Trên trang: bỏ hai cột; dưới trạng thái hiện `followUpText`, chữ `text-xs`, đỏ khi `overdue`; đổi `aria-label` của ô kỳ ở Lịch sử thành `Học kỳ đánh giá`.
- [ ] **Step 6:** Chạy lại ba tệp test, rồi `tests/backend.test.ts`. Expected: PASS, kể cả test cũ về thứ tự và trang của danh sách.

### Task 5: Kiểm tổng, kiểm trên bản sao, ghi kết quả

**Files:**
- Create (không commit, thư mục Git bỏ qua): `.codex-qa/qa-20261126/plan-h-api.js`, `plan-h-ui.js`
- Create: `docs/reports/KET_QUA_SUA_DOT_H_2026-11-28.md`
- Modify: `docs/USER_GUIDE.md` (mục "2. Theo dõi dashboard và báo cáo"), `docs/superpowers/plans/2026-11-28-sua-theo-danh-gia-vai.md` (dòng H)

- [ ] **Step 1:** Trong cả hai ứng dụng chạy `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. Expected: không test nào trượt (trước đợt: backend 686 đạt và 1 bỏ qua, giao diện 230 đạt), lint 0 lỗi, build đạt. Hoàn nguyên `next-env.d.ts`.
- [ ] **Step 2:** Tạo bản sao (`node prepare.cjs real`), chạy bản dựng mới (cổng 3221, 3220, 3297), nguồn dữ liệu tắt. `plan-h-api.js` bằng tài khoản Quản trị trên bản sao: danh sách kỳ của bộ lọc; lấy mọi trang danh sách cần can thiệp. Expected: 8 kỳ; tổng như trước đợt; không hồ sơ nào lặp; trong mỗi mức số lý do không tăng.
- [ ] **Step 3:** `plan-h-ui.js` ở 1440 và 375 px: (a) bốn trang ở "Mới nhất" (trang xét tốt nghiệp đủ ba tab, cả khi mở thẳng từng tab), ghi lại chữ trong ô chọn và kỳ của số liệu; (b) chọn một kỳ rồi về "Mới nhất" trên Tổng quan và Cảnh báo; (c) bấm thẻ Tiến độ, so số trên thẻ với số trên trang; (d) thẻ tốt nghiệp và nút xem kỳ; (e) tab Làm đồ án và tab danh sách, ghi hai tổng; (f) danh sách cảnh báo: cột, dòng theo dõi tiếp, ô lọc kỳ. Expected: ô chọn khớp số liệu; số ở (c) bằng nhau (khác thì tìm nguyên nhân, ghi quyết định vào sổ, không sửa cách tính); không tràn ngang, không lỗi tải.
- [ ] **Step 4:** Xem (a) và (b) bằng vai Cố vấn học tập và vai Công tác sinh viên. Expected: ô chọn ghi đúng kỳ vai đó đang xem hoặc chỉ ghi "Mới nhất".
- [ ] **Step 5:** Xuất Excel và PDF danh sách đồ án trên bản sao. Expected: nhãn mới đọc được trọn vẹn.
- [ ] **Step 6:** Viết báo cáo (đã đổi, số trước và sau, bằng chứng, chưa kiểm); thêm vào hướng dẫn: mục đầu của ô chọn ghi kỳ đang hiện, hai cách tính năm, thứ tự và cột mới của danh sách cảnh báo; cập nhật trạng thái dòng H. Sau lượt rà và sửa: xoá bản sao, tắt máy chủ và cụm CSDL kiểm.

## Không làm trong đợt này

- Chữ "Đợt tiến độ chuẩn", "Năm 4 - HK1" trong chi tiết tiến độ: thuộc việc viết lại chữ kỹ thuật (đợt J).
- Bố cục danh sách trên điện thoại và danh sách việc của cố vấn (đợt I).
- Không đổi kỳ mặc định của trang nào.
