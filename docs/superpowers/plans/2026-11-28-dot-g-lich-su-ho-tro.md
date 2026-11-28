# Đợt G — Lịch sử hỗ trợ: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tính lại cảnh báo không thêm dòng trùng; dòng trùng đã có hiện gộp kèm số lần; nhật ký của sinh viên có nhiều đợt hỗ trợ được chia rõ từng đợt.

**Architecture:** Máy chủ thôi ghi dòng "Phát hiện cảnh báo mới" khi học kỳ và mức không đổi, và trả thêm danh sách đợt hỗ trợ trong hồ sơ cảnh báo của sinh viên. Việc gộp và chia đợt là hàm thuần ở `apps/frontend/lib/warning-history.ts`; giao diện chỉ vẽ kết quả. Không xoá, không sửa dòng lịch sử đã lưu; không đổi cấu trúc CSDL.

**Tech Stack:** Next.js 16.3.4, React 19, Prisma, PostgreSQL, `node:test` qua `tsx`.

**Spec:** dòng G và quyết định số 2 trong `docs/superpowers/plans/2026-11-28-sua-theo-danh-gia-vai.md`; mục 3 dòng 4 và phần nhật ký hỗ trợ trong `docs/reports/DANH_GIA_THEO_VAI_2026-11-28.md`.

## Số đo ngày 28/11/2026 (bản gốc, phiên chỉ đọc, chỉ đếm)

| Số | Giá trị |
|---|---|
| Hồ sơ cảnh báo sớm | 414 |
| Dòng "Phát hiện cảnh báo mới" | 11.630; 378 hồ sơ có hơn một dòng; nhiều nhất 67 |
| Dòng phát hiện ghi từ 12/10 lặp lại đúng học kỳ và mức đã ghi | 3.100 trên 3.158 |
| Dòng "Thay đổi mức nguy cơ" | 3.744 |
| Sinh viên có hai đợt hỗ trợ | 3 (đợt cũ đã hoàn tất và có thao tác của người; đợt mới chưa có) |
| Dòng không còn lượt tính để biết học kỳ | 29 dòng phát hiện |

Dòng cũ lặp vì mỗi lần tính lại đều ghi thêm, trong đó có những lượt tính lại lần lượt 8 học kỳ (nên dòng trùng không nằm cạnh nhau). Mã hiện tại đã bỏ qua học kỳ cũ hơn, nhưng vẫn ghi thêm một dòng mỗi lần tính lại cùng học kỳ.

## Cần bạn xem trước khi làm

| # | Việc | Kế hoạch làm | Cách khác |
|---|---|---|---|
| 1 | Dòng phát hiện (quyết định số 2 của kế hoạch tổng) | Không ghi thêm khi cùng học kỳ, cùng mức; dòng cũ gộp lúc hiển thị, không xoá | Chỉ gộp lúc hiển thị |
| 2 | Dòng "Thay đổi mức nguy cơ" trùng (kế hoạch tổng chưa nói) | Gộp luôn khi cùng học kỳ, cùng "từ → đến": 3.744 còn 1.849 | Chỉ gộp dòng phát hiện |
| 3 | Phạm vi gộp | Mọi dòng trùng trong một đợt, kể cả không liền nhau: dòng phát hiện còn 1.362; mỗi hồ sơ nhiều nhất 23 dòng hệ thống (hiện 87), trung vị 7 (hiện 41) | Chỉ gộp dòng liền nhau: dòng phát hiện còn khoảng 5.100 |
| 4 | Dòng gộp hiện gì | Đứng ở lần mới nhất, số liệu của lần mới nhất, thêm "Ghi N lần, lần đầu <ngày giờ>" | Đứng ở lần đầu |
| 5 | Chia đợt | Chỉ khi sinh viên có từ hai đợt: đợt đang xem mở sẵn, đợt khác thu gọn. Một đợt thì giữ như hiện nay | Luôn ghi tiêu đề đợt |

## Global Constraints

- Không xoá, không sửa dòng trong `warning_action_events`; không đổi cấu trúc CSDL, quyền, seed.
- Không đổi cách tính cảnh báo, cách mở và đóng hồ sơ; hồ sơ vẫn nhận kết quả mới nhất (`latestWarningRunId`, `latestWarningResultId`, `latestBusinessStatus`, `lastDetectedAt`).
- Dữ liệu nào không có trong APIdog thì không hiện.
- Không ghi vào CSDL `cntt-portal`; chỉ kiểm trên bản sao, rồi xoá bản sao.
- Không đưa tên, mã, số điện thoại sinh viên hay nội dung ghi chú vào tệp commit hoặc báo cáo. Test dùng dữ liệu bịa.
- Chữ trên màn hình không nhỏ hơn 12 px; ở 375 px trang không tràn ngang.
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js. Sau build hoặc typecheck, hoàn nguyên hai tệp `next-env.d.ts`.
- Không commit, gộp, chạy cho đến khi người dùng yêu cầu. Vì vậy các task không có bước commit.
- Test backend (trong `apps/backend`): `npm test -- tests/<tệp>`. Test frontend (trong `apps/frontend`): `npm test`.

## Review Focus

1. Hồ sơ trỏ tới lượt tính không còn tồn tại → lần tính lại kế tiếp ghi một dòng, các lần sau không ghi; dòng cũ không rõ học kỳ không bị gộp (Task 1, 2).
2. Cùng học kỳ, mức đổi đi rồi đổi lại (Nguy cơ cao → Bình thường → Nguy cơ cao) → vẫn ghi đủ mỗi lần đổi mức (Task 1).
3. Đợt cũ có ghi chú, đợt mới chưa có → đợt mới nói rõ chưa có hoạt động; "Hoạt động gần nhất" không lấy của đợt cũ (Task 3).
4. Hai đợt cùng có dòng giống nhau → không gộp qua ranh giới đợt (Task 2).
5. Mở hồ sơ đã hoàn tất từ danh sách khi sinh viên đã có đợt mới → đợt đang mở là đợt hiện sẵn (Task 3).

---

### Task 1: Thôi ghi dòng phát hiện trùng

**Files:**
- Modify: `apps/backend/lib/services/intervention-cases.ts` (nhánh hồ sơ đang mở trong `syncPersistedResult`, khoảng dòng 454-501)
- Test: `apps/backend/tests/intervention-cases.test.ts`

**Interfaces:**
- Produces: không có chữ ký mới. Quy tắc: với hồ sơ đang mở, không thêm `WARNING_DETECTED` khi `previousRun` còn tồn tại, `previousRun.assessmentAcademicTermId === run.assessmentAcademicTermId` và `previousBusinessStatus === result.businessStatus`. Việc cập nhật hồ sơ, kết quả trả về `"updated"` và dòng `RISK_STATUS_CHANGED` giữ nguyên.

- [ ] **Step 1: Viết test** (đặt cạnh test "repeated sync is idempotent…")

```ts
test("recalculating the same semester at the same level adds no history line", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  try {
    addRun(state, "same-one", [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
    await InterventionCasesService.syncInterventionCasesForRun("same-one");
    const before = structuredClone(state.events);
    for (const id of ["same-two", "same-three"]) {
      addRun(state, id, [{ studentId: IDS.studentA, status: "HIGH_RISK" }]);
      assert.equal((await InterventionCasesService.syncInterventionCasesForRun(id)).updatedCases, 1);
    }
    assert.deepEqual(state.events, before);
    assert.equal(state.cases[0].latestWarningRunId, "same-three");
    assert.equal(state.cases[0].latestWarningResultId, "same-three-result-0");
    assert.equal(state.cases[0].lastDetectedAt, state.runs.get("same-three").completedAt);
  } finally { cleanup(); }
});

test("a new semester, a returning level or a lost previous run is still recorded", async () => {
  const state = createMemoryState();
  const cleanup = installMemoryDatabase(state);
  const detections = () => state.events.filter((event) => event.eventType === "WARNING_DETECTED").length;
  const sync = async (id: string, status: string, termId?: string) => {
    addRun(state, id, [{ studentId: IDS.studentA, status }]);
    if (termId) state.runs.get(id).assessmentAcademicTermId = termId;
    await InterventionCasesService.syncInterventionCasesForRun(id);
  };
  try {
    state.terms.push({ id: "next-term", sTermCode: "HK01", academicYearId: "next-year", sTermOrder: 1, sIsSummer: false });
    await sync("r1", "HIGH_RISK");
    await sync("r2", "NORMAL");
    await sync("r3", "HIGH_RISK");
    assert.equal(detections(), 2);
    assert.equal(state.events.filter((event) => event.eventType === "RISK_STATUS_CHANGED").length, 2);
    await sync("r4", "HIGH_RISK", "next-term");
    assert.equal(detections(), 3);
    state.runs.delete("r4");
    await sync("r5", "HIGH_RISK", "next-term");
    assert.equal(detections(), 4);
    await sync("r6", "HIGH_RISK", "next-term");
    assert.equal(detections(), 4);
  } finally { cleanup(); }
});
```

- [ ] **Step 2:** `npm test -- tests/intervention-cases.test.ts`. Expected: hai test mới FAIL vì thừa dòng phát hiện.
- [ ] **Step 3:** Thêm điều kiện trên vào chỗ `if (shouldCreate) events.push(...)`.
- [ ] **Step 4:** `npm test -- tests/intervention-cases.test.ts tests/backend.test.ts`. Expected: PASS, kể cả các test cũ đếm `WARNING_DETECTED`.

### Task 2: Gộp dòng trùng đã có khi hiển thị

**Files:**
- Modify: `apps/frontend/lib/warning-history.ts`
- Test: `apps/backend/tests/warning-history-display.test.ts` (tệp test hiện có của thư viện này)

**Interfaces:**
- Produces:
  - `type WarningHistoryEvent` thêm `repeat?: { count: number; firstAt: string }`
  - `mergeRepeatedWarningEvents(events: WarningHistoryEvent[]): WarningHistoryEvent[]` — mới nhất trước, không sửa đầu vào
  - `formatWarningHistoryEvent(event)` trả thêm `repeatNote: string`: `""` hoặc `Ghi <count> lần, lần đầu <formatHistoryDate(firstAt)>`

Quy tắc: chỉ gộp `WARNING_DETECTED` và `RISK_STATUS_CHANGED` có `warningContext`. Hai dòng trùng khi cùng `caseId`, loại, `termCode`, `academicYear`, và cùng `details.businessStatus` (dòng phát hiện) hoặc cùng cặp `details.from`, `details.to` (dòng đổi mức). Dòng giữ lại là dòng có `createdAt` mới nhất; chỉ nhóm từ hai dòng trở lên có `repeat`.

- [ ] **Step 1: Viết test**

```ts
const warn = (id: string, eventType: string, details: Record<string, unknown>, createdAt: string, extra: Partial<WarningHistoryEvent> = {}): WarningHistoryEvent =>
  ({ ...event(id, eventType, details), createdAt, warningContext: { termCode: "HK02", academicYear: "2025-2026", result: null }, ...extra });

test("repeated lines of one semester and level become one line with a count", () => {
  const high = { businessStatus: "HIGH_RISK" };
  const rows = [
    warn("a", "WARNING_DETECTED", high, "2026-10-07T05:00:00Z"),
    warn("c", "WARNING_DETECTED", high, "2026-10-11T05:00:00Z"),
    warn("b", "RISK_STATUS_CHANGED", { from: "HIGH_RISK", to: "MONITORING" }, "2026-10-09T05:00:00Z"),
    warn("d", "WARNING_DETECTED", high, "2026-10-12T05:00:00Z"),
    warn("e", "RISK_STATUS_CHANGED", { from: "HIGH_RISK", to: "MONITORING" }, "2026-10-08T05:00:00Z"),
  ];
  const before = JSON.stringify(rows);
  const merged = mergeRepeatedWarningEvents(rows);
  assert.deepEqual(merged.map((row) => [row.id, row.repeat?.count ?? 1]), [["d", 3], ["b", 2]]);
  assert.equal(merged[0].repeat?.firstAt, "2026-10-07T05:00:00Z");
  assert.match(formatWarningHistoryEvent(merged[0]).repeatNote, /^Ghi 3 lần, lần đầu .*07\/10\/2026/);
  assert.equal(formatWarningHistoryEvent(rows[0]).repeatNote, "");
  assert.equal(JSON.stringify(rows), before);
});

test("another level, semester, case, an unknown semester or a person's action is never merged", () => {
  const at = "2026-10-07T05:00:00Z";
  const high = { businessStatus: "HIGH_RISK" };
  const person = { systemGenerated: false, warningContext: null };
  const rows = [
    warn("base", "WARNING_DETECTED", high, at),
    warn("level", "WARNING_DETECTED", { businessStatus: "MONITORING" }, at),
    warn("term", "WARNING_DETECTED", high, at, { warningContext: { termCode: "HK01", academicYear: "2025-2026", result: null } }),
    warn("year", "WARNING_DETECTED", high, at, { warningContext: { termCode: "HK02", academicYear: "2024-2025", result: null } }),
    warn("case", "WARNING_DETECTED", high, at, { caseId: "other" }),
    warn("unknown-1", "WARNING_DETECTED", high, at, { warningContext: null }),
    warn("unknown-2", "WARNING_DETECTED", high, at, { warningContext: null }),
    warn("down", "RISK_STATUS_CHANGED", { from: "HIGH_RISK", to: "MONITORING" }, at),
    warn("up", "RISK_STATUS_CHANGED", { from: "MONITORING", to: "HIGH_RISK" }, at),
    warn("status-1", "STATUS_CHANGED", { from: "OPEN", to: "IN_PROGRESS" }, at, person),
    warn("status-2", "STATUS_CHANGED", { from: "OPEN", to: "IN_PROGRESS" }, at, person),
  ];
  const merged = mergeRepeatedWarningEvents(rows);
  assert.equal(merged.length, rows.length);
  assert.ok(merged.every((row) => !row.repeat));
});
```

- [ ] **Step 2:** `npm test -- tests/warning-history-display.test.ts`. Expected: FAIL (chưa có `mergeRepeatedWarningEvents`).
- [ ] **Step 3:** Viết hàm và trường `repeatNote`.
- [ ] **Step 4:** Chạy lại. Expected: PASS, kể cả test cũ so `buildStudentWarningTimeline` với `formatWarningHistoryEvent`.

### Task 3: Chia nhật ký theo đợt hỗ trợ

**Files:**
- Modify: `apps/backend/lib/services/academic-warnings.ts` (`getStudentOverview`, khoảng dòng 1825-1830 và 1943-1944)
- Modify: `apps/frontend/lib/warning-history.ts`, `apps/frontend/components/warnings/StudentWarningWorkspace.tsx`
- Test: `apps/backend/tests/intervention-cases.test.ts`, `apps/backend/tests/warning-history-display.test.ts`

**Interfaces:**
- Consumes: `mergeRepeatedWarningEvents`, `repeatNote` (Task 2).
- Produces:
  - `getStudentOverview` trả thêm `interventionEpisodes: Array<{ caseId: string; status: string; openedAt: Date; resolvedAt: Date | null }>`, mới nhất trước (`orderBy: { createdAt: "desc" }`), cùng tập hồ sơ với `interventionHistory`
  - `type SupportEpisode = { caseId: string; status: string; openedAt: string; resolvedAt: string | null }`
  - `supportEpisodeGroups(events: WarningHistoryEvent[], episodes: SupportEpisode[], currentCaseId?: string): Array<{ caseId: string; label: string | null; current: boolean; events: WarningHistoryEvent[] }>`
  - `latestEpisodeActivity(events: WarningHistoryEvent[], caseId?: string): WarningHistoryEvent | undefined` — `INTERVENTION_RECORDED` mới nhất của đúng hồ sơ; không có `caseId` thì `undefined`

Quy tắc của `supportEpisodeGroups`: sự kiện trong nhóm mới nhất trước. Từ 0 đến 1 đợt: đúng một nhóm, `label: null`, `current: true`, chứa mọi sự kiện (`caseId` là của đợt đó, không có đợt thì chuỗi rỗng). Từ 2 đợt: một nhóm cho **mọi** đợt, kể cả đợt không có sự kiện, đợt mở sau đứng trước; số đợt đánh từ 1 theo `openedAt` tăng dần. Nhãn: `Đợt hỗ trợ <n> · mở <dd/mm/yyyy> · hoàn tất <dd/mm/yyyy>` khi `status === "RESOLVED"` và có `resolvedAt`; còn lại phần cuối là tên trạng thái trong `STATUS_LABELS`. `current` là đợt có `caseId === currentCaseId`; không khớp đợt nào thì đợt mới nhất.

- [ ] **Step 1: Viết test máy chủ**

```ts
test("the student overview lists each support episode with its dates", async () => {
  const opened = new Date("2026-10-11T05:00:00Z"), earlier = new Date("2026-09-29T05:00:00Z"), closed = new Date("2026-10-09T05:00:00Z");
  const cases = [
    { id: "case-2", status: "OPEN", createdAt: opened, resolvedAt: null },
    { id: "case-1", status: "RESOLVED", createdAt: earlier, resolvedAt: closed },
  ];
  const restore = [
    mockMethod(prisma.student, "findFirst", async () => ({ id: IDS.studentA })),
    mockMethod(prisma.academicWarningStudentResult, "findMany", async () => []),
    mockMethod(prisma.warningAction, "findMany", async ({ where }: any) => where.caseType === "EARLY_WARNING_CASE" ? cases : []),
    mockMethod(prisma.warningActionEvent, "findMany", async () => []),
    mockMethod(prisma.academicTerm, "findMany", async () => []),
    mockMethod(prisma.academicYear, "findMany", async () => []),
  ];
  try {
    const overview = await AcademicWarningsService.getStudentOverview(IDS.studentA);
    assert.deepEqual(overview?.interventionEpisodes, [
      { caseId: "case-2", status: "OPEN", openedAt: opened, resolvedAt: null },
      { caseId: "case-1", status: "RESOLVED", openedAt: earlier, resolvedAt: closed },
    ]);
  } finally { restore.reverse().forEach((undo) => undo()); }
});
```

- [ ] **Step 2: Viết test chia đợt**

```ts
const episodes: SupportEpisode[] = [
  { caseId: "old", status: "RESOLVED", openedAt: "2026-09-29T05:00:00Z", resolvedAt: "2026-10-09T05:00:00Z" },
  { caseId: "new", status: "OPEN", openedAt: "2026-10-11T05:00:00Z", resolvedAt: null },
];
const activity = (id: string, caseId: string, createdAt: string): WarningHistoryEvent =>
  ({ ...event(id, "INTERVENTION_RECORDED", { interventionType: "CONTACT" }, null), caseId, createdAt, systemGenerated: false });

test("several episodes are labelled and an episode without activity still shows", () => {
  const groups = supportEpisodeGroups([activity("a", "old", "2026-10-01T05:00:00Z"), activity("b", "old", "2026-10-02T05:00:00Z")], episodes, "new");
  assert.deepEqual(groups.map((group) => [group.caseId, group.label, group.current, group.events.map((row) => row.id)]), [
    ["new", "Đợt hỗ trợ 2 · mở 11/10/2026 · Chưa xử lý", true, []],
    ["old", "Đợt hỗ trợ 1 · mở 29/09/2026 · hoàn tất 09/10/2026", false, ["b", "a"]],
  ]);
});

test("the opened case is the current episode, otherwise the newest one", () => {
  const current = (caseId?: string) => supportEpisodeGroups([], episodes, caseId).filter((group) => group.current).map((group) => group.caseId);
  assert.deepEqual(current("old"), ["old"]);
  assert.deepEqual(current(undefined), ["new"]);
  assert.deepEqual(current("missing"), ["new"]);
});

test("one episode keeps a single unlabelled log", () => {
  const rows = [activity("a", "old", "2026-10-01T05:00:00Z"), activity("b", "old", "2026-10-02T05:00:00Z")];
  for (const list of [[], [episodes[0]]]) {
    const groups = supportEpisodeGroups(rows, list, "old");
    assert.equal(groups.length, 1);
    assert.equal(groups[0].label, null);
    assert.equal(groups[0].current, true);
    assert.deepEqual(groups[0].events.map((row) => row.id), ["b", "a"]);
  }
});

test("the latest activity belongs to the opened episode only", () => {
  const rows = [activity("a", "old", "2026-10-02T05:00:00Z"), activity("b", "old", "2026-10-01T05:00:00Z")];
  assert.equal(latestEpisodeActivity(rows, "old")?.id, "a");
  assert.equal(latestEpisodeActivity(rows, "new"), undefined);
  assert.equal(latestEpisodeActivity(rows, undefined), undefined);
});
```

- [ ] **Step 3:** `npm test -- tests/intervention-cases.test.ts tests/warning-history-display.test.ts`. Expected: FAIL (thiếu `interventionEpisodes`, `supportEpisodeGroups`, `latestEpisodeActivity`).
- [ ] **Step 4:** Viết phần máy chủ và hai hàm thuần. Chạy lại. Expected: PASS.
- [ ] **Step 5: Nối vào `StudentWarningWorkspace.tsx`.** `StudentWarningData` thêm `interventionEpisodes?: SupportEpisode[]`.
  - "Hoạt động gần nhất": dùng `latestEpisodeActivity(..., caseId)`; khi không có và sinh viên có từ hai đợt thì ghi `Chưa ghi nhận trong đợt này`, một đợt giữ chữ cũ.
  - "Nhật ký hỗ trợ": nhóm từ dòng của người. Một nhóm: giữ nguyên giao diện hiện nay. Nhiều nhóm: nhóm `current` hiện nhãn và 4 dòng đầu kèm "Xem thêm"; trống thì ghi `Chưa có hoạt động hỗ trợ trong đợt này.`. Nhóm khác là `<details>` thu gọn, tiêu đề `<nhãn> · <N> cập nhật`. Thứ tự đợt giữ như hàm trả về. Số "N hoạt động đã ghi nhận" ở đầu mục vẫn đếm mọi đợt.
  - "Quyết định học vụ & lịch sử cập nhật chi tiết": nhóm từ `mergeRepeatedWarningEvents(mọi sự kiện)`, mỗi nhóm có nhãn thì hiện nhãn trên danh sách.
  - `SupportEvents`: dưới phần chi tiết hiện `repeatNote` khi khác rỗng, cỡ `text-xs`.
- [ ] **Step 6:** Trong `apps/frontend`: `npm test`, `npm run typecheck`. Expected: PASS (kể cả `support-cases.test.ts` đọc mã nguồn tệp này).

### Task 4: Kiểm tổng, kiểm trên bản sao, ghi kết quả

**Files:**
- Create (không commit, thư mục Git bỏ qua): `.codex-qa/qa-20261126/plan-g-measure.cjs`, `plan-g-ui.js`
- Create: `docs/reports/KET_QUA_SUA_DOT_G_2026-11-28.md`
- Modify: `docs/USER_GUIDE.md` (mục "4. Ghi nhận và xử lý hỗ trợ"), `docs/superpowers/plans/2026-11-28-sua-theo-danh-gia-vai.md` (dòng G)

- [ ] **Step 1:** Trong cả hai ứng dụng chạy `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. Expected: không test nào trượt (trước đợt: backend 677 đạt và 1 bỏ qua, giao diện 230 đạt), lint 0 lỗi, build đạt. Hoàn nguyên `next-env.d.ts`.
- [ ] **Step 2:** Tạo bản sao (`node prepare.cjs real`), viết `plan-g-measure.cjs` đếm bằng `env.psql('real', …)`: số dòng hai loại hiện có và số dòng sau gộp theo quy tắc Task 2, nhiều nhất và trung vị mỗi hồ sơ. Expected: gần số đo ngày 28/11 (11.630 → 1.362; 3.744 → 1.849; 87 → 23; 41 → 7); khác thì ghi số của bản sao.
- [ ] **Step 3:** Chạy bản dựng mới trên bản sao (cổng 3221, 3220, 3297), nguồn dữ liệu tắt. Bằng tài khoản Quản trị trên bản sao, cho hệ thống tính lại cảnh báo hai lần: mỗi lần đổi một giá trị ngưỡng không làm ai đổi mức rồi lưu. Đếm dòng hệ thống ghi sau từng lần. Expected: mỗi lần có lượt tính mới; lần đầu chỉ thêm dòng cho hồ sơ đổi học kỳ hoặc đổi mức; lần hai, khi không ai đổi mức, thêm 0 dòng.
- [ ] **Step 4:** Gọi API hồ sơ cảnh báo cho mọi sinh viên có hồ sơ, đưa `interventionHistory` qua `mergeRepeatedWarningEvents` (chạy bằng `tsx`). Expected: tổng bằng số sau gộp mà `plan-g-measure.cjs` đo lại sau Step 3.
- [ ] **Step 5:** Xem giao diện ở 1440 và 375 px (`plan-g-ui.js`, che tên và mã trước khi chụp): (a) hồ sơ một trong 3 sinh viên hai đợt, đợt mới: tiêu đề hai đợt, đợt mới ghi chưa có hoạt động, "Hoạt động gần nhất" không lấy đợt cũ; (b) mở hồ sơ đã hoàn tất của người đó từ trang Cảnh báo: đợt cũ hiện sẵn; (c) hồ sơ một đợt: nhật ký như cũ, lịch sử chi tiết có "Ghi N lần"; (d) ghi một hoạt động trên bản sao: dòng nằm đúng đợt mới. Expected: đúng như trên, không tràn ngang, không có lỗi tải.
- [ ] **Step 6:** Xoá bản sao, tắt máy chủ và cụm CSDL kiểm. Viết báo cáo (đã đổi, số trước và sau, bằng chứng, chưa kiểm); thêm vào hướng dẫn sử dụng: nhật ký chia theo đợt, dòng trùng hiện gộp kèm số lần, tính lại cùng học kỳ cùng mức không thêm dòng; cập nhật trạng thái dòng G.

## Không làm trong đợt này

- Mục "Nhật ký hỗ trợ" của tệp PDF hồ sơ sinh viên đang in mã tiếng Anh và ghi chú hệ thống của từng hồ sơ. Đây là việc viết lại chữ kỹ thuật, đề nghị đưa vào đợt J.
- Không xoá ghi chú thử trong dữ liệu thật; không thêm hình thức hỗ trợ.
