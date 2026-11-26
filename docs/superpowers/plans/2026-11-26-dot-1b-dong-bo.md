# Đợt 1b — Cập nhật dữ liệu theo nguồn và lịch sử cập nhật: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Một nút "Cập nhật dữ liệu" đưa CSDL về đúng như nguồn Apidog mà không mất dữ liệu do hệ thống tạo ra, có xem trước và lịch sử từng lượt.

**Architecture:** Bốn bước tách rời trong `apps/backend/lib/sync/`: lấy nguồn (trước khi đụng CSDL) → ánh xạ thuần thành dòng theo khoá tự nhiên → so khác biệt thuần → áp dụng trong một giao dịch, giữ nguyên định danh. Sau đó tính lại các kết quả bị ảnh hưởng. Thay lệnh nạp xoá trắng hiện tại.

**Tech Stack:** Next.js 16.3.4, React 19, TypeScript, Prisma, PostgreSQL, `node:test` qua `tsx`.

**Spec:** `docs/superpowers/specs/2026-11-26-dong-thoi-gian-hoc-vu-design.md` mục 5 (và mục 3, 9). Nguồn: `docs/Portal Online DLU Proxy.md` ở thư mục chính (chưa đưa vào Git). Ánh xạ hiện có: `apps/backend/scripts/import-apidog-data.cjs`.

**Điều kiện:** đợt 1a đã xong (không còn đường ghi tay dữ liệu của Trường).

## Global Constraints

- Dữ liệu học vụ trong CSDL **đúng như nguồn**: không lưu dòng suy ra hay bổ sung tay (kể cả học phần CTĐT kế thừa từ chương trình gốc, học phần từ kế hoạch giảng dạy). Quy định CTĐT áp dụng bằng mã khi đọc (`lib/services/program-curriculum.ts` đã kế thừa chương trình gốc).
- Sáu đường nguồn: `LayDanhSachSinhVienTheoLop`, `LayDanhSachHocPhanTheoCTDT`, `LayBangDiemSinhVien`, `LayDanhSachQuyetDinh`, `LayDanhSachMienGiamHocPhi`, `LayBangDiemRenLuyenTheoLop` (POST, header `X-API-KEY`). `LayBangDiemSinhVienTheoLop` không dùng.
- Khoá API chỉ đọc từ `APIDOG_SOURCE_API_KEY`; không tự dò trên trang tài liệu; không in ra log, lỗi hay phản hồi. Địa chỉ từ `SOURCE_API_BASE_URL`, mặc định `https://quan-ly-dao-tao-api.nguyentronghieu.io.vn/api/v1`.
- **Không bao giờ chạm:** tài khoản, vai trò, phân công cố vấn, ngưỡng và chính sách đang có, quy tắc tốt nghiệp, kế hoạch đào tạo và học phần của kế hoạch, đợt đánh giá đã lưu, hồ sơ và nhật ký hỗ trợ, `progressCohort*`, `leftClass*` (chỉ bước tính lại ghi), xác minh thủ công `sourcePayload.academicStandingReview`, `gradesFinalizedAt`, ngày bắt đầu/kết thúc năm và kỳ, `isActive`/`status` của chương trình.
- Lấy đủ nguồn rồi mới ghi; bước lấy, kiểm, so, áp dụng lỗi thì dữ liệu không đổi.
- Số dòng một bảng từ nguồn dưới 95% số dòng đang có hiệu lực → dừng ở `needs_confirmation`, không ghi gì cho đến khi quản trị xác nhận.
- Mỗi lúc một lượt. Quyền mới `data.sync`, chỉ quản trị.
- Không chạy lệnh ghi vào CSDL `cntt-portal`. Kiểm bằng nguồn giả lập tại máy và bản sao CSDL. Dữ liệu cá nhân của nguồn không đưa vào Git.
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js.
- Nhánh `claude/system-testing-plan-2c403d`, không push. Commit đứng tên Cookie, không thêm dòng `Co-Authored-By` hay "Generated with":
  `GIT_COMMITTER_NAME=Cookie1109 GIT_COMMITTER_EMAIL=2312708@dlu.edu.vn git commit --author="Cookie1109 <2312708@dlu.edu.vn>" -m "<thông điệp>"`
- Test backend (trong `apps/backend`): `node scripts/run-tests.cjs <tệp...>`, tệp mới thêm vào danh sách trong đó. Frontend: `node --require ../../scripts/node-platform-shim.cjs --import tsx --test tests/<tệp>`.

## Quy tắc chốt thêm khi lập kế hoạch (cần người duyệt biết)

1. Không bao giờ xoá: khóa, lớp, năm học, học kỳ, loại quyết định, loại miễn giảm (dữ liệu hệ thống neo vào đó). Xoá mềm: sinh viên, chương trình, học phần, quyết định, miễn giảm. Xoá hẳn và lưu bản trước: học phần CTĐT, lượt học, điểm, điểm chưa gắn kỳ, tổng kết kỳ, tổng kết tích lũy, rèn luyện.
2. Đồng bộ không tạo kế hoạch đào tạo; kế hoạch do quản trị tạo ở trang Đào tạo.
3. Kỳ hiện tại = kỳ chính mới nhất có dòng đăng ký/điểm ở nguồn (như lệnh nạp cũ).
4. Chỉ tính lại khi có thay đổi. Cảnh báo tính lại cho kỳ chính đã chốt từ kỳ sớm nhất bị ảnh hưởng trở đi; tiến độ và tốt nghiệp chỉ cho phạm vi đã có đợt ở kỳ hiện tại.
5. Lần đồng bộ đầu sẽ **bỏ** học phần CTĐT và ba chương trình `CQ24CT-PM`, `CQ24CT-MMT`, `CQ24CT-KHDL` không có ở nguồn; luôn phải xem trước và xác nhận.

## Review Focus

1. Nguồn trả danh sách rỗng cho một lớp (sự cố) → dừng chờ xác nhận, không xoá (Task 3, 6).
2. Sinh viên đổi lớp hoặc chương trình ở nguồn → cập nhật đúng dòng cũ, giữ định danh, hồ sơ hỗ trợ còn nguyên (Task 3, 5).
3. Quyết định biến mất rồi xuất hiện lại → xoá mềm rồi khôi phục, xác minh thủ công còn nguyên (Task 3).
4. Máy chủ khởi động lại giữa lượt → lượt dở được đánh dấu thất bại, chạy lượt mới được (Task 6).
5. Hai quản trị bấm cùng lúc → người thứ hai nhận 409 (Task 6).

---

### Task 1: Lấy dữ liệu nguồn và nguồn giả lập

**Files:**
- Create: `apps/backend/lib/sync/source-client.ts`, `source-fetch.ts`, `source-stub.ts`, `apps/backend/scripts/stub-source.ts`
- Test: `apps/backend/tests/sync-source.test.ts`

**Interfaces — Produces:**
- `type SourceEndpoint` = sáu tên ở Global Constraints; `type SourceCall = (endpoint: SourceEndpoint, body: Record<string, string>) => Promise<unknown>` (trả `payload.body`; ném khi HTTP lỗi hoặc `ok !== true`).
- `sourceConfig(env: NodeJS.ProcessEnv): {baseUrl: string; apiKey: string}` — thiếu khoá ném `ApiError` mã `SYNC_SOURCE_NOT_CONFIGURED`.
- `createSourceCall(config, fetchImpl?): SourceCall` — thử 4 lần, hạn 30 giây mỗi lần.
- `type SourceData = {classResults, students, programCodes, curricula, gradeRows, unscopedGradeRows, conductRows, decisions, feePolicies}` (hình dạng như `fetchSourceData` hiện tại).
- `fetchSourceData(call: SourceCall, classCodes: string[], onProgress?: (message: string) => void): Promise<SourceData>`
- `stubCall(data: SourceData): SourceCall` — dựng lại phản hồi từng đường từ dữ liệu đã lấy.

- [ ] **Step 1: Viết test** — dữ liệu mẫu tự dựng: 2 lớp, 3 sinh viên (một ở `CQ23CT-PM`), CTĐT `CQ23CT` và `CQ23CT-PM`, điểm gồm một dòng thiếu năm học, 1 quyết định, 1 miễn giảm, 1 dòng rèn luyện.

```ts
test("fetching from the stub reproduces the data it was built from", async () => {
  const fetched = await fetchSourceData(stubCall(sample), ["L1", "L2"]);
  assert.deepEqual(sortSource(fetched), sortSource(sample));
});
test("a failing or unsuccessful response rejects the whole fetch", async () => {
  await assert.rejects(fetchSourceData(async () => { throw new Error("offline"); }, ["L1"]), /offline/);
  const call = createSourceCall({ baseUrl: "http://source.test/api/v1", apiKey: "k" }, async () => new Response(JSON.stringify({ ok: false })));
  await assert.rejects(call("LayDanhSachQuyetDinh", { p1: "x" }), /LayDanhSachQuyetDinh/);
});
test("the key comes only from the environment and is never echoed", async () => {
  assert.throws(() => sourceConfig({}), (error: { code?: string }) => error.code === "SYNC_SOURCE_NOT_CONFIGURED");
  const call = createSourceCall({ baseUrl: "http://source.test/api/v1", apiKey: "secret-key" }, async () => new Response("denied", { status: 401 }));
  await assert.rejects(call("LayDanhSachQuyetDinh", { p1: "x" }), error => !String((error as Error).message).includes("secret-key"));
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL (chưa có mô-đun).
- [ ] **Step 3:** Chuyển `fetchWithRetry`, `mapLimit`, `fetchSourceData`, `deduplicateCurricula` sang TypeScript. Bỏ ngưỡng cứng (600 sinh viên, 250 dòng CTĐT, 30 000 điểm) — thay bằng kiểm 95% ở Task 3; lớp trả không phải mảng vẫn ném. `scripts/stub-source.ts` phục vụ `POST /api/v1/<endpoint>` từ tệp gzip ở biến `STUB_SOURCE_FILE`, cổng `STUB_SOURCE_PORT` (mặc định 3299), chỉ nghe 127.0.0.1.
- [ ] **Step 4:** Test PASS, `npm run typecheck`. Commit `Tach buoc lay du lieu nguon va them nguon gia lap`.

---

### Task 2: Ánh xạ nguồn thành dòng theo khoá tự nhiên

**Files:**
- Create: `apps/backend/lib/sync/map-source.ts`, `dataset.ts`
- Test: `apps/backend/tests/sync-map.test.ts`

**Interfaces:**
- Consumes: `SourceData` (Task 1); `isOfficialWarningDecision`, `sourceGradeStatus`, `sourceAcademicPeriod`.
- Produces (`dataset.ts`): `type SyncTable` (18 bảng bên dưới), `type SourceRow = {key: string; data: Record<string, unknown>; refs: Record<string, [SyncTable, string]>}`, `type SourceDataset = Record<SyncTable, SourceRow[]>`, `TABLE_ORDER: SyncTable[]` (thứ tự theo phụ thuộc), `mapSource(data: SourceData): SourceDataset`.

| Bảng (`SyncTable`) | Khoá |
|---|---|
| `cohorts`, `classes`, `students`, `trainingPrograms`, `courses`, `academicYears` | mã |
| `academicTerms` | `năm|mã kỳ` |
| `trainingProgramCourses` | `chương trình|học phần` |
| `studentCourseOfferings`, `studentCourseGrades` | `SV|năm|kỳ|học phần|StudyUnitID|ScheduleStudyUnitID` |
| `unscopedGradeRecords` | `SV|lý do|sha256(payload chuẩn hoá)` |
| `studentTermSummaries` | `SV|chương trình|năm|kỳ` |
| `studentConductRecords` | `SV|năm|kỳ` |
| `studentCumulativeSummaries` | `SV|chương trình` |
| `decisionTypes`, `feePolicyTypes` | mã loại |
| `studentDecisions` | `SV|số quyết định` (trùng thì giữ dòng đầu) |
| `studentFeePolicies` | `SV|FeeObjectID gốc` |

- [ ] **Step 1: Viết test** (dùng `sample` của Task 1)

```ts
test("curriculum rows are exactly the source rows", () => {
  const keys = mapSource(sample).trainingProgramCourses.map(row => row.key).sort();
  assert.deepEqual(keys, sample.curricula.map(row => `${row.MaCTDT}|${row.MaHP}`).sort());
  const branch = mapSource(sample).trainingProgramCourses.find(row => row.key === "CQ23CT-PM|20CT2101")!;
  assert.equal(branch.data.sSemesterNo, 5);
});
test("derived columns follow the existing import rules", () => {
  const data = mapSource(sample);
  const summary = data.studentTermSummaries[0];
  assert.equal(summary.data.registeredCredits, 3, "conditional courses are not counted");
  assert.equal(summary.data.conductScore, 80, "approved conduct score");
  assert.equal(data.studentDecisions[0].data.isAcademicWarning, true);
  assert.equal(data.academicTerms.filter(row => row.data.isCurrent).map(row => row.key).join(), "2025-2026|HK02");
});
test("mapping the same source twice gives identical rows", () => {
  assert.deepEqual(mapSource(sample), mapSource(structuredClone(sample)));
});
```

(Bổ sung vào `sample` đúng các giá trị test cần: dòng điểm mới nhất ở HK02 2025-2026, một môn `SHCD` và một môn 3 tín chỉ, rèn luyện `StatusID: "1"`, `LastScore: 80`, quyết định có `FullText` "Cảnh báo học vụ(HK1, 2025-2026)" đã ký.)

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Chuyển phần ánh xạ của `replaceBusinessData` thành hàm thuần: không `randomUUID`, không phụ thuộc thứ tự mảng; **bỏ** đoạn chuẩn hoá học kỳ và kế thừa chương trình gốc (dòng ~664–698); bỏ tạo kế hoạch và học phần kế hoạch; chương trình chỉ lấy mã có trong `programCodes` và có ít nhất một dòng CTĐT hoặc một sinh viên.
- [ ] **Step 4:** Test PASS, `npm run typecheck`. Commit `Anh xa du lieu nguon theo khoa tu nhien`.

---

### Task 3: So khác biệt

**Files:**
- Create: `apps/backend/lib/sync/diff.ts`, `table-rules.ts`
- Test: `apps/backend/tests/sync-diff.test.ts`

**Interfaces:**
- Consumes: `SyncTable`, `SourceDataset` (Task 2).
- Produces: `type ExistingRow = {id: string; key: string; data: Record<string, unknown>; deletedAt: Date | null}`; `type Change = {table: SyncTable; key: string; action: "insert" | "update" | "revive" | "remove"; id?: string; before?: Record<string, unknown>; after?: Record<string, unknown>; refs?: SourceRow["refs"]}`; `TABLE_RULES: Record<SyncTable, {removal: "soft" | "delete" | "never"; preserve: string[]}>`; `diffTable(table, existing: ExistingRow[], incoming: SourceRow[]): Change[]`; `shrinkingTables(active: Record<SyncTable, number>, incoming: Record<SyncTable, number>): Array<{table: SyncTable; before: number; after: number}>` (chỉ bảng có `removal !== "never"`); `emptiedClasses(existing: ExistingRow[], incoming: SourceRow[]): string[]` — lớp đang có sinh viên hiệu lực mà nguồn trả không còn ai (lớp nhỏ có thể không làm bảng co quá 5%).

- [ ] **Step 1: Viết test**

```ts
const row = (key: string, data: object) => ({ key, data: { ...data }, refs: {} });
const old = (key: string, data: object, deletedAt: Date | null = null) => ({ id: `id-${key}`, key, data: { ...data }, deletedAt });

test("changes are found by natural key and keep the internal id", () => {
  const changes = diffTable("students", [old("A", { sClassStudentId: "L1" }), old("B", { sClassStudentId: "L1" })],
    [row("A", { sClassStudentId: "L2" }), row("C", { sClassStudentId: "L1" })]);
  assert.deepEqual(changes.map(c => [c.key, c.action, c.id]), [["A", "update", "id-A"], ["B", "remove", "id-B"], ["C", "insert", undefined]]);
});
test("equal values in different shapes are not changes", () => {
  assert.deepEqual(diffTable("studentTermSummaries", [old("k", { gpa4: new Prisma.Decimal("2.50"), sourcePayload: { b: 1, a: 2 } })],
    [row("k", { gpa4: 2.5, sourcePayload: { a: 2, b: 1 } })]), []);
});
test("system-owned fields are neither compared nor overwritten", () => {
  const review = { effect: "RETURNED" };
  const [change] = diffTable("studentDecisions", [old("A|1", { sReason: "x", sourcePayload: { Reason: "x", academicStandingReview: review } })],
    [row("A|1", { sReason: "y", sourcePayload: { Reason: "y" } })]);
  assert.deepEqual((change.after!.sourcePayload as Record<string, unknown>).academicStandingReview, review);
  assert.deepEqual(diffTable("students", [old("A", { progressCohortCode: "K47" })], [row("A", {})]), []);
});
test("a returning row is revived and reference tables are never removed", () => {
  assert.equal(diffTable("studentDecisions", [old("A|1", {}, new Date())], [row("A|1", {})])[0].action, "revive");
  assert.deepEqual(diffTable("studentDecisions", [old("A|1", {}, new Date())], []), []);
  assert.deepEqual(diffTable("academicTerms", [old("t", {})], []), []);
});
test("a table shrinking below 95% needs confirmation", () => {
  const counts = (students: number, terms: number) => ({ students, academicTerms: terms }) as Record<SyncTable, number>;
  assert.deepEqual(shrinkingTables(counts(100, 12), counts(95, 1)), []);
  assert.deepEqual(shrinkingTables(counts(100, 12), counts(94, 12)), [{ table: "students", before: 100, after: 94 }]);
});
test("a class that comes back empty needs confirmation even when the table barely shrinks", () => {
  assert.deepEqual(emptiedClasses([old("A", { sClassStudentId: "L1" }), old("B", { sClassStudentId: "L2" })], [row("A", { sClassStudentId: "L1" })]), ["L2"]);
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** So từng cột có trong `incoming.data`; chuẩn hoá `Decimal` → số, `Date` → ISO, `bigint` → chuỗi, JSON khoá sắp xếp. `preserve` theo Global Constraints, thêm `gradeImportBatchId` mọi bảng và `sFeeObjectId` của miễn giảm. Thứ tự kết quả theo khoá.
- [ ] **Step 4:** Test PASS, `npm run typecheck`. Commit `So khac biet du lieu theo khoa tu nhien`.

---

### Task 4: Bảng lịch sử, danh sách lớp và quyền

**Files:**
- Create: `apps/backend/prisma/migrations/20261127000000_data_sync/migration.sql`
- Modify: `apps/backend/prisma/schema.prisma`, `prisma/seed.ts`, `lib/auth/api-permissions.ts`
- Test: `apps/backend/tests/sync-permissions.test.ts`

**Interfaces — Produces:** model `SyncRun {id, mode "preview"|"apply", status "running"|"completed"|"failed"|"needs_confirmation"|"recalculation_failed", actorId?, startedAt, completedAt?, summary Json, error?}`; `SyncChange {id, runId, tableName, naturalKey, action, before Json?, after Json?}`; `SyncClass {classCode @id, isActive}`. Quyền `data.sync`. `requiredPermission`: `GET /api/v1/sync/status` → `null`; mọi đường `/api/v1/sync/*` khác → `"data.sync"`.

- [ ] **Step 1: Viết test**

```ts
test("only data.sync may reach sync endpoints; the freshness line is open to signed-in users", () => {
  assert.equal(requiredPermission("/api/v1/sync/status", "GET"), null);
  for (const [path, method] of [["/api/v1/sync/runs", "GET"], ["/api/v1/sync/runs", "POST"], ["/api/v1/sync/classes", "PUT"]] as const)
    assert.equal(requiredPermission(path, method), "data.sync");
});
test("the migration allows one running sync and seeds the ten classes", () => {
  const sql = fs.readFileSync("prisma/migrations/20261127000000_data_sync/migration.sql", "utf8");
  assert.match(sql, /CREATE UNIQUE INDEX "?sync_runs_one_active"?[\s\S]*WHERE[\s\S]*'running'/);
  for (const code of ["ITK46A", "ITK46B", "ITK47A", "ITK47B", "ITK47C", "ITK48A", "ITK48B", "ITK49A", "ITK49B", "ITK49C"]) assert.ok(sql.includes(`'${code}'`));
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Viết schema, migration (ba bảng, chỉ mục một lượt chạy, 10 lớp, quyền `data.sync` gán cho vai trò `admin`), `seed.ts`, ánh xạ quyền. `npm run db:generate`.
- [ ] **Step 4:** `npm test`, `npm run typecheck` PASS. Commit `Them bang lich su cap nhat va quyen data.sync`.

---

### Task 5: Áp dụng trong một giao dịch

**Files:**
- Create: `apps/backend/lib/sync/load-existing.ts`, `plan-sync.ts`, `apply.ts`
- Test: `apps/backend/tests/sync-apply.test.ts`

**Interfaces:**
- Consumes: `SourceDataset`, `TABLE_ORDER`, `diffTable`, `shrinkingTables`, `Change`.
- Produces: `loadExisting(db): Promise<Record<SyncTable, ExistingRow[]>>` (khoá dựng đúng bảng ở Task 2, ref đổi từ id sang khoá); `planSync(existing, dataset): {changes: Change[]; shrinking: ReturnType<typeof shrinkingTables>; emptiedClasses: string[]; counts: Record<SyncTable, {insert: number; update: number; revive: number; remove: number}>}`; `applySync(db, plan, runId): Promise<void>` (một `db.$transaction`, hạn 600 giây).

- [ ] **Step 1: Viết test** với `db` giả ghi lại lời gọi (giao dịch gọi hàm với chính nó):

```ts
test("rows are written parents first and removed children first", async () => {
  await applySync(db, planSync(existing, dataset), "run");
  assert.ok(order("create", "student") < order("create", "studentCourseOffering"));
  assert.ok(order("delete", "studentCourseGrade") < order("delete", "studentCourseOffering"));
  assert.deepEqual(db.recorded.syncChange.length, plan.changes.length);
});
test("an updated student keeps its id and a new offering points at it", async () => { /* update where {id: "id-A"}; offering.studentId === "id-A" */ });
test("a second plan over the applied result is empty", async () => { /* áp dụng lên kho giả rồi planSync lại → changes: [] */ });
test("any write failure rejects the transaction", async () => { db.failOn("studentDecision"); await assert.rejects(applySync(db, plan, "run")); });
```

Hai test có chú thích phải viết đủ khẳng định đúng như chú thích.

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Viết ba mô-đun. Dòng mới nhận `randomUUID`; miễn giảm mới lấy `FeeObjectID` gốc, trùng thì số trống kế tiếp. Xoá mềm đặt `deletedAt`. Tạo một `gradeImportBatch` khi bảng điểm có thay đổi và gắn cho dòng thêm/sửa. Tạo hai chính sách cảnh báo mặc định chỉ khi chưa có (chuyển hai hàm định nghĩa từ lệnh nạp cũ sang `lib/sync/default-policies.ts`). Ghi `sync_changes` trong cùng giao dịch.
- [ ] **Step 4:** Test PASS, `npm run typecheck`. Commit `Ap dung thay doi du lieu trong mot giao dich`.

---

### Task 6: Điều phối, tính lại và API

**Files:**
- Create: `apps/backend/lib/sync/recalculate.ts`, `sync-service.ts`; route trong `app/api/v1/sync/`: `status/route.ts`, `runs/route.ts` (GET, POST), `runs/[runId]/route.ts`, `runs/[runId]/changes/route.ts`, `runs/[runId]/recalculate/route.ts` (POST), `classes/route.ts` (GET, PUT)
- Modify: `tests/fixtures/api-operations.json`
- Test: `apps/backend/tests/sync-service.test.ts`

**Interfaces:**
- Consumes: Task 1, 2, 5; `syncStudentClassDepartures(undefined, true, actorId)`; `TrainingProgressService.triggerCompletionRun({cohortId, trainingProgramId, assessmentAcademicTermId})`; `AcademicWarningAutomationService.runForFinalizedMainTerm({termId, actorId, refreshSources: true, syncInterventions: true})`; `GraduationEvaluationsService.createEvaluation({cohortId, trainingProgramId, assessmentAcademicTermId, evaluatedBy})`.
- Produces: `startSync({actorId, mode, confirmShrink?}, deps?): Promise<{runId: string; done: Promise<void>}>`; `markStaleRuns(): Promise<number>`; `recalculationScope(changes, existing): {terms: string[]; any: boolean}`; `recalculate(scope, actorId, steps?): Promise<Array<{step: "departures"|"progress"|"warnings"|"graduation"; ok: boolean; message?: string}>>`. API: `POST /sync/runs {mode, confirmShrink?}` → 202 `{runId}`; `GET /sync/runs` (20 lượt mới nhất); `GET /sync/runs/{id}/changes?table=&page=`; `GET /sync/status` → `{lastCompletedAt: string | null, running: boolean, recalculationPending: boolean}`.

- [ ] **Step 1: Viết test** với `deps` giả (`fetch`, `plan`, `apply`, `recalculate`, kho `sync_runs` trong bộ nhớ):

```ts
test("a source error fails the run before anything is applied", async () => { /* status "failed", apply 0 lần */ });
test("a shrinking table or an emptied class waits for confirmation", async () => { /* cả hai trường hợp: "needs_confirmation", apply 0 lần; chạy lại với confirmShrink → apply 1 lần, "completed" */ });
test("a preview never writes data", async () => { /* mode preview: "completed", summary.counts có, apply 0 lần */ });
test("a second start while one is running is refused", async () => { /* lần hai: ApiError mã SYNC_ALREADY_RUNNING, status 409 */ });
test("a run left by a restarted server is marked failed", async () => { /* dòng "running" không thuộc tiến trình → markStaleRuns() === 1, startSync được */ });
test("nothing changed means nothing is recalculated", async () => { /* changes [] → recalculate 0 lần */ });
test("a failed recalculation keeps the data and says so", async () => { /* apply 1 lần, status "recalculation_failed", các bước sau vẫn được thử */ });
test("warnings are recalculated from the earliest affected finalized main term", async () => { /* thay đổi ở kỳ 2: runForFinalizedMainTerm gọi cho kỳ 2, 3; không gọi kỳ 1, kỳ hè, kỳ chưa chốt */ });
```

Mỗi test viết đủ khẳng định đúng như chú thích.

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Viết điều phối: tạo dòng `sync_runs` (vi phạm chỉ mục → 409), chạy nền, ghi `summary` (số theo bảng, bảng co lại, kết quả tính lại) và `error` đã che khoá. Danh sách lớp lấy từ `sync_classes` đang bật; rỗng thì lỗi. Route theo mẫu `.../standing/route.ts`, kiểm quyền bằng `requirePermission("data.sync", request)`; `status` dùng `requireApiPermission`. `PUT /sync/classes` nhận `{classes: Array<{classCode, isActive}>}`, mã khớp `^[A-Z0-9]{3,16}$`, ghi audit.
- [ ] **Step 4:** `npm test`, `npm run typecheck` PASS. Commit `Them dieu phoi cap nhat du lieu va API`.

---

### Task 7: Lệnh dòng và bỏ lệnh nạp xoá trắng

**Files:**
- Create: `apps/backend/scripts/sync-source.ts`
- Delete: `apps/backend/scripts/import-apidog-data.cjs`
- Modify: `package.json` (bỏ `db:import-apidog`, `db:check-apidog`; thêm `"db:sync": "node --require ./scripts/node-platform-shim.cjs --import tsx scripts/sync-source.ts"`), `tests/backend.test.ts` (~l.988, ~l.1868 lấy từ mô-đun mới), `scripts/audit-source-parity.cjs`, `audit-source-warning-data.cjs`, `audit-warning-source-quality.cjs`, `verify-system-test-part2.ts`, `verify-system-test-part4.ts` (đổi import; đoạn chỉ kiểm lệnh nạp cũ thì xoá), `README.md` phần nạp dữ liệu
- Test: `apps/backend/tests/sync-cli.test.ts`

**Interfaces:** `parseSyncArgs(argv: string[]): {mode: "preview" | "apply"; confirmShrink: boolean}` — mặc định xem trước; `--apply`; `--confirm-shrink` chỉ hợp lệ cùng `--apply`.

- [ ] **Step 1: Viết test**

```ts
test("the command previews unless told to apply", () => {
  assert.deepEqual(parseSyncArgs([]), { mode: "preview", confirmShrink: false });
  assert.deepEqual(parseSyncArgs(["--apply", "--confirm-shrink"]), { mode: "apply", confirmShrink: true });
  assert.throws(() => parseSyncArgs(["--confirm-shrink"]));
  assert.throws(() => parseSyncArgs(["--aply"]));
});
test("no destructive import remains", () => {
  assert.equal(fs.existsSync("scripts/import-apidog-data.cjs"), false);
  assert.doesNotMatch(fs.readFileSync("package.json", "utf8"), /db:import-apidog/);
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Lệnh in đích CSDL, số thay đổi theo bảng, bảng co lại; dùng `startSync` rồi chờ `done`; `DATABASE_URL` đã đặt thì giữ, chưa có mới đọc `.env`, `.env.local` (cùng cho `APIDOG_SOURCE_API_KEY`).
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npm run lint` PASS. Commit `Thay lenh nap xoa trang bang lenh dong bo`.

---

### Task 8: Giao diện cập nhật dữ liệu

**Files:**
- Create: `apps/frontend/lib/data-sync.ts`, `components/settings/DataSyncPanel.tsx`, `components/DataFreshness.tsx`
- Modify: `app/(dashboard)/settings/page.tsx`, `app/(dashboard)/layout.tsx`, `stores/authStore.ts`, `app/(dashboard)/rbac/page.tsx`, `components/Sidebar.tsx` (mục Cấu hình hiện khi có `data.sync`)
- Test: `apps/frontend/tests/data-sync.test.ts`

**Interfaces:** Consumes API Task 6. Produces `syncStatusLabel(status): string`, `freshnessLabel(lastCompletedAt: string | null, recalculationPending?: boolean): string`, `shrinkMessage(rows: Array<{table; before; after}>): string`, `SYNC_TABLE_LABELS`.

- [ ] **Step 1: Viết test**

```ts
test("sync states and freshness read in Vietnamese", () => {
  assert.deepEqual(["running", "completed", "failed", "needs_confirmation", "recalculation_failed"].map(syncStatusLabel),
    ["Đang cập nhật", "Đã xong", "Thất bại", "Chờ xác nhận", "Đã cập nhật, tính lại chưa xong"]);
  assert.equal(freshnessLabel(null), "Chưa cập nhật dữ liệu lần nào");
  assert.equal(freshnessLabel("2026-11-26T03:05:00.000Z"), "Dữ liệu cập nhật lúc 10:05 26/11/2026");
  assert.equal(freshnessLabel("2026-11-26T03:05:00.000Z", true), "Dữ liệu cập nhật lúc 10:05 26/11/2026 · Kết quả cảnh báo, tiến độ chưa tính lại xong");
  assert.equal(shrinkMessage([{ table: "trainingProgramCourses", before: 569, after: 355 }]), "Học phần CTĐT: 569 → 355");
});
```

- [ ] **Step 2:** Chạy test. Mong đợi: FAIL.
- [ ] **Step 3:** Panel (chỉ khi `data.sync`): nút "Kiểm tra thay đổi" (xem trước) và "Cập nhật dữ liệu"; hỏi tiến độ mỗi 3 giây khi đang chạy; trạng thái chờ xác nhận hiện bảng co lại, lớp bị rỗng, danh sách dòng bị bỏ và nút "Xác nhận cập nhật"; "Chạy lại tính toán" khi `recalculation_failed`; lịch sử 20 lượt, mở lượt xem thay đổi theo bảng, phân trang; sửa danh sách lớp. `DataFreshness` ở đầu mọi trang trong layout; sau khi lượt hoàn tất gọi `invalidateApiCache()`.
- [ ] **Step 4:** `npm test`, `npm run typecheck`, `npm run lint` PASS. Commit `Them nut cap nhat du lieu va lich su cap nhat`.

---

### Task 9: Kiểm trên bản sao dữ liệu

**Files:** Modify `docs/reports/KET_QUA_KIEM_THU_2026-11-26.md` (mục "Kiểm lại sau đợt 1b"); Create `docs/reports/dong-bo-lan-dau-2026-11-26.md` (khác biệt lần đầu, không ghi họ tên hay mã sinh viên).

- [ ] **Step 1:** Nguồn giả lập: `STUB_SOURCE_FILE="D:/Student Monitoring System/.tmp/data-integrity-source-cache.json.gz"` (bản lấy ngày 17/10, ngoài Git). Bản sao `real` mới từ `cntt-portal` (chỉ đọc nguồn), chạy migration 1a và 1b.
- [ ] **Step 2:** Chụp trước: kết quả tiến độ, tốt nghiệp, cảnh báo mới nhất theo sinh viên; mã băm các bảng "không bao giờ chạm".
- [ ] **Step 3:** Xem trước: ghi số thay đổi theo bảng; **giải thích từng nhóm** khác biệt bằng một quy tắc trong kế hoạch hoặc sự khác nhau giữa lệnh nạp cũ và nguồn; nhóm không giải thích được là lỗi, sửa trước khi đi tiếp.
- [ ] **Step 4:** Áp dụng lần 1 (xác nhận co bảng). Mong đợi: `completed`; mã băm không đổi trừ hồ sơ hỗ trợ và đợt mới do tính lại. Áp dụng lần 2: **0 thay đổi**, không tính lại.
- [ ] **Step 5:** Ngắt nguồn giữa chừng (tắt máy giả lập khi đang lấy): lượt `failed`, mã băm mọi bảng không đổi. Khởi động lại backend khi đang chạy: lượt dở thành `failed`, chạy lại được. Gọi hai lượt cùng lúc: một lượt nhận 409.
- [ ] **Step 6:** Chụp sau và so với trước: số sinh viên đổi kết quả tiến độ, tốt nghiệp, cảnh báo, theo chương trình; đối chiếu học phần tốt nghiệp và học phần đại cương chuyên ngành với CTĐT và kế hoạch giảng dạy trong `docs/`; liệt kê quy tắc đọc còn thiếu để người dùng quyết.
- [ ] **Step 7:** Giao diện: panel, lịch sử, dòng "Dữ liệu cập nhật lúc …", quyền (cố vấn không thấy nút). Lưu ảnh `dot1b-*.jpg`.
- [ ] **Step 8:** Dừng máy chủ và CSDL. Ghi báo cáo kèm việc người vận hành: sao lưu CSDL, `npm run db:deploy`, đặt `APIDOG_SOURCE_API_KEY` (khoá cũ đã công khai, nên đổi), xem trước rồi mới xác nhận lần đầu. Commit `Ghi ket qua kiem lai dot 1b`.
