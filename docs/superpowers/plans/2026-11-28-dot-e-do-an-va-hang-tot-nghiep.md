# Đợt E — Danh sách làm đồ án và hạng tốt nghiệp dự kiến: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Khoa và cố vấn thấy ai đủ điều kiện làm đồ án tốt nghiệp (ai chưa đăng ký), và hạng tốt nghiệp dự kiến của sinh viên năm thứ 4, có giảm hạng khi học lại quá 5% tín chỉ.

**Architecture:** Quy tắc là hàm thuần trong `apps/backend/lib/graduation-standing.ts`. Danh sách và hạng được tính khi đọc, dựa trên các đợt xét tốt nghiệp đã lưu (danh sách sinh viên, bảng điểm chụp lại, mốc tổng tín chỉ) và tổng kết học kỳ Trường ghi (tín chỉ tích lũy, GPA tích lũy). Không đổi kết luận xét tốt nghiệp đã lưu.

**Tech Stack:** Next.js 16.3.4, React 19, Prisma, PostgreSQL, `node:test` qua `tsx`.

**Spec:** `docs/superpowers/specs/2026-11-26-dong-thoi-gian-hoc-vu-design.md` mục 8; phạm vi theo đợt E của `docs/superpowers/plans/2026-11-27-sua-phan-con-lai.md`; mục R8 của `docs/reports/DANH_GIA_GIAO_DIEN_THEO_VAI_2026-11-26.md`; Quy chế 600 Điều 3.3, 8.3, 12.3a, 15.4, 15.6–15.8, 17.3.

## Cần bạn quyết trước khi làm

Kế hoạch đang viết theo cột "Đề xuất". Bạn đổi câu nào thì sửa nhiệm vụ ghi ở cuối dòng.

| # | Câu hỏi | Đề xuất | Cách khác | Nhiệm vụ |
|---|---|---|---|---|
| 1 | Danh sách làm đồ án đặt ở đâu? | Thẻ mới "Làm đồ án" trên trang Dự kiến tốt nghiệp, gộp mọi khóa trong phạm vi của người xem, xuất Excel và PDF | Thêm cột vào bảng của từng đợt xét (phải bấm qua từng khóa mới đủ) | 3, 4 |
| 2 | Ghi hạng dự kiến cho ai? | Sinh viên đã xếp trình độ năm thứ 4 (từ 105 tín chỉ) và GPA tích lũy từ 2,00: hiện có 96 người | Mọi sinh viên GPA từ 2,00, kể cả năm 2, 3 | 1, 2 |
| 3 | "Khối lượng phải học lại" (Đ17.3a) cộng thế nào? | Mỗi học phần từng không đạt rồi đăng ký lại tính **một lần** số tín chỉ | Cộng mỗi lần đăng ký lại. Hiện hai cách cho cùng kết quả: chưa ai bị hạ hạng | 1 |

## Cách hiểu và phần không làm

- Chương trình CNTT là hệ **kỹ sư**, 150 tín chỉ (chương trình đào tạo K44; dữ liệu nguồn chỉ ghi "Đại học"). Vì vậy ngưỡng làm đồ án là GPA tích lũy từ **2,00** (Đ12.3a). Nếu bằng cấp ra là cử nhân thì ngưỡng là 2,50.
- Điều kiện xét chỉ theo Đ12.3a. Điều kiện học trước của đồ án trong chương trình ("các học phần cơ sở và chuyên ngành") không dùng để loại.
- Trình độ năm theo **tín chỉ tích lũy Trường ghi**, có tính kỳ hè sau kỳ chính (Đ15.7, 15.8). Không dùng tổng tín chỉ của đợt xét (lệch ở 240/623 sinh viên).
- Học lại là đăng ký lại học phần đã không đạt (Đ8.3a), kể cả vắng thi Trường ghi không đạt. Học cải thiện (Đ8.3b), GDTC, GDQP, học phần công nhận, và học phần tự chọn khác dùng thay học phần tự chọn không đạt (Đ3.3, dữ liệu không ghi môn nào thay môn nào) không tính.
- Không làm, vì nguồn không có dữ liệu và không hiện mục trống: xét đặc biệt theo đơn (Đ12.3a), hạ hạng vì kỷ luật (Đ17.3b), thời gian học tối đa và 3 năm bổ sung (Đ17.4), chuyên đề tốt nghiệp thay đồ án (Đ12.3b).

## Đã đo trước khi làm (CSDL thật, chỉ đọc, HK01 2026–2027)

623 sinh viên đang theo dõi:

| Chỉ số | Số sinh viên |
|---|---|
| Xếp trình độ năm thứ 4 | 100 (K46 99, K47 1) |
| Đủ điều kiện làm đồ án | 96 |
| Chưa đủ: GPA tích lũy dưới 2,00 | 4 |
| Đã đăng ký Đồ án tốt nghiệp | 89, đều đủ điều kiện |
| Đủ điều kiện, chưa đăng ký | 7 |
| Hạng của 96 người đủ điều kiện: Xuất sắc / Giỏi / Khá / Trung bình | 2 / 11 / 42 / 41 |
| Bị hạ hạng vì học lại quá 5% | 0 |

## Global Constraints

- Dữ liệu nào không có trong APIdog thì không hiện mục đó.
- Đủ làm đồ án: trình độ năm thứ 4 (tín chỉ tích lũy từ 105) và GPA tích lũy từ 2,00.
- Hạng (Đ15.6): Xuất sắc từ 3,60; Giỏi từ 3,20; Khá từ 2,50; Trung bình từ 2,00. Xuất sắc và Giỏi hạ một mức khi tín chỉ học lại **lớn hơn** 5% tổng tín chỉ chương trình (150 tín chỉ: 7 không hạ, 8 hạ).
- Không đổi cấu trúc CSDL; không thêm quyền mới, không sửa seed; không đổi kết luận, số liệu của các đợt xét đã lưu.
- Quyền: xem cần `graduation.read`, xuất tệp cần `graduation.export`; cố vấn chỉ thấy lớp mình.
- Không ghi vào CSDL `cntt-portal`; chỉ kiểm trên bản sao. Người dùng tự chạy cập nhật và đánh giá thật.
- Không đưa tên, mã sinh viên vào tệp commit hay báo cáo. Test dùng dữ liệu bịa.
- Tải lỗi: hiện thông báo và nút "Thử lại", không hiện số 0 hay "không có dữ liệu".
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js. Sau build hoặc typecheck, hoàn nguyên hai tệp `next-env.d.ts`.
- Không commit, gộp, chạy cho đến khi người dùng yêu cầu.
- Test backend (trong `apps/backend`): `npm test -- tests/<tệp>`; tệp mới phải thêm vào danh sách trong `scripts/run-tests.cjs`. Test frontend (trong `apps/frontend`): `node --require ../../scripts/node-platform-shim.cjs --import tsx --test tests/<tệp>`.

## Review Focus

1. Đúng mốc 105 tín chỉ, GPA 2,00, và kỳ hè sau kỳ chính đẩy qua 105 → vào danh sách; thiếu một chút thì không (Task 1).
2. Học cải thiện, điểm đang chờ, học phần công nhận, đúng 5% → không hạ hạng (Task 1).
3. Cố vấn truyền `classId` lớp khác → rỗng; một sinh viên nằm ở hai đợt xét → hiện một lần (Task 3).
4. Đường dẫn tĩnh `graduation-evaluations/thesis` bị bộ kiểm mã định danh của proxy chặn (Task 3).
5. Đổi học kỳ khi đang tải, hoặc tải lỗi → không hiện danh sách hay số của kỳ trước (Task 4).

---

### Task 0: Chụp kết quả trước khi sửa

**Files:**
- Create (không commit, thư mục Git bỏ qua): `.codex-qa/qa-20261126/plan-e-snapshot.js` (chép từ `plan-d-snapshot.js`), kết quả `.codex-qa/qa-20261126/baseline-e/*.json`

**Interfaces:**
- Produces: `node plan-e-snapshot.js <thư mục ra>` ghi các số của đợt D và, cho từng đợt xét mới nhất, `statusCounts` cùng `finalStatus` đếm được từ `/api/v1/graduation-evaluations/{id}/students?pageSize=100`. Task 6 chạy lại và so.

- [ ] **Step 1:** Tạo bản sao (`prepare.cjs real`, `ux-accounts.cjs`), build mã tại `ae49e8c`, bật `qa-backend`, `qa-accounts`.
- [ ] **Step 2:** Viết và chạy script. Đạt khi mọi lượt trả 200 (kỳ hè của báo cáo cảnh báo được phép 422).

---

### Task 1: Quy tắc trình độ, đồ án, học lại, hạng

**Files:**
- Create: `apps/backend/lib/graduation-standing.ts`
- Test: `apps/backend/tests/graduation-standing.test.ts` (thêm vào `scripts/run-tests.cjs`)

**Interfaces:**
- Consumes: `buildAcademicTermLinks`, `compareAcademicTerms`, `AcademicTermLinkInput` (`lib/academic-terms`); `classifyCumulativeGpa4` (`lib/academic-bands`); `classifyQd600YearLevel` (`lib/services/academic-warning-capabilities`); `isConditionalCourse` (`lib/academic-course-rules`).
- Produces:
  - `type Standing = { cumulativeCredits: number | null; cumulativeGpa4: number | null }`
  - `standingTermIds(terms: AcademicTermLinkInput[], assessmentTermId: string): string[]` — cũ đến mới: mọi kỳ không sau kỳ xét, cộng các kỳ hè có kỳ chính liền trước là kỳ xét; kỳ xét không có trong `terms` → `[]`
  - `standingAt(rows: Array<Standing & { academicTermId: string }>, orderedTermIds: string[]): Standing` — dòng mới nhất theo thứ tự đó có tín chỉ tích lũy; GPA lấy cùng dòng; không có dòng → cả hai `null`
  - `type ThesisStatus = "ELIGIBLE" | "LOW_GPA" | "NO_GPA"`; `thesisStatus(standing: Standing): ThesisStatus | null` — `null` nghĩa là chưa phải năm thứ 4
  - `type RetakeAttempt = { courseCode?: string | null; courseName?: string | null; credits?: unknown; academicYear?: string | null; termCode?: string | null; isPassed?: boolean | null; specialCode?: string | null }`
  - `retakenCredits(attempts: RetakeAttempt[]): number` — theo mã học phần: có lượt `isPassed === false` rồi có lượt ở kỳ **sau hẳn** (so `academicYear`, rồi `termCode`) thì cộng tín chỉ của lượt đăng ký lại đầu tiên, một lần. Bỏ dòng thiếu mã, năm hoặc kỳ, dòng `specialCode` `M`/`R` (công nhận) và học phần điều kiện
  - `type ExpectedRank = { rank: "Xuất sắc" | "Giỏi" | "Khá" | "Trung bình"; reducedFrom: "Xuất sắc" | "Giỏi" | null; retakenCredits: number; programCredits: number | null }`
  - `expectedRank(input: { standing: Standing; retakenCredits: number; programCredits: number | null }): ExpectedRank | null` — `null` khi `thesisStatus` khác `"ELIGIBLE"`, hoặc GPA từ 3,20 mà không có `programCredits` (không xét được hạ hạng)

- [ ] **Step 1: Test (RED)**

```ts
const term = (id: string, academicYearCode: string, termOrder: number) =>
  ({ id, academicYearId: academicYearCode, academicYearCode, termOrder, isSummer: termOrder === 3 });
const terms = [term("a1", "2025-2026", 1), term("a2", "2025-2026", 2), term("a3", "2025-2026", 3), term("b1", "2026-2027", 1)];
assert.deepEqual(standingTermIds(terms, "a2"), ["a1", "a2", "a3"]);
assert.deepEqual(standingTermIds(terms, "a1"), ["a1"]);
assert.deepEqual(standingTermIds(terms, "b1"), ["a1", "a2", "a3", "b1"]);
assert.deepEqual(standingTermIds(terms, "x"), []);

const rows = [
  { academicTermId: "a2", cumulativeCredits: 102, cumulativeGpa4: 1.99 },
  { academicTermId: "a3", cumulativeCredits: 105, cumulativeGpa4: 2 },
  { academicTermId: "b1", cumulativeCredits: null, cumulativeGpa4: null },
];
assert.deepEqual(standingAt(rows, standingTermIds(terms, "b1")), { cumulativeCredits: 105, cumulativeGpa4: 2 });
assert.deepEqual(standingAt(rows, ["a1"]), { cumulativeCredits: null, cumulativeGpa4: null });

const standing = (cumulativeCredits: number | null, cumulativeGpa4: number | null) => ({ cumulativeCredits, cumulativeGpa4 });
assert.equal(thesisStatus(standing(105, 2)), "ELIGIBLE");
assert.equal(thesisStatus(standing(105, 1.99)), "LOW_GPA");
assert.equal(thesisStatus(standing(105, null)), "NO_GPA");
assert.equal(thesisStatus(standing(104, 3.5)), null);
assert.equal(thesisStatus(standing(null, 3.5)), null);

const attempt = (academicYear: string, termCode: string, isPassed: boolean | null, extra = {}) =>
  ({ courseCode: "AB1", courseName: "Môn thử", credits: 4, academicYear, termCode, isPassed, specialCode: null, ...extra });
const failed = attempt("2024-2025", "HK01", false);
assert.equal(retakenCredits([failed]), 0);                                                   // chưa đăng ký lại
assert.equal(retakenCredits([attempt("2024-2025", "HK03", true), failed]), 4);               // thứ tự đầu vào bất kỳ
assert.equal(retakenCredits([failed, attempt("2024-2025", "HK02", null)]), 4);               // đang học lại
assert.equal(retakenCredits([failed, attempt("2024-2025", "HK02", false), attempt("2025-2026", "HK01", true)]), 4); // một lần
assert.equal(retakenCredits([failed, attempt("2024-2025", "HK01", true)]), 0);               // cùng kỳ
assert.equal(retakenCredits([attempt("2024-2025", "HK01", true), attempt("2024-2025", "HK02", true)]), 0); // cải thiện
assert.equal(retakenCredits([attempt("2024-2025", "HK01", null), attempt("2024-2025", "HK02", true)]), 0); // chờ điểm
assert.equal(retakenCredits([failed, attempt("2025-2026", "HK01", true, { specialCode: "M" })]), 0);        // công nhận
assert.equal(retakenCredits([failed, attempt("2025-2026", "HK01", true)].map(row => ({ ...row, courseCode: "TC1001", courseName: "Giáo dục thể chất 1" }))), 0);
assert.equal(retakenCredits([failed, attempt("2025-2026", "HK01", true),
  attempt("2024-2025", "HK01", false, { courseCode: "AB2" }), attempt("2025-2026", "HK02", true, { courseCode: "AB2" })]), 8);

const rank = (gpa: number, retaken = 0, programCredits: number | null = 150) =>
  expectedRank({ standing: standing(120, gpa), retakenCredits: retaken, programCredits });
assert.equal(rank(3.6)!.rank, "Xuất sắc");
assert.equal(rank(3.59)!.rank, "Giỏi");
assert.equal(rank(3.19)!.rank, "Khá");
assert.equal(rank(2)!.rank, "Trung bình");
assert.equal(rank(1.99), null);
assert.deepEqual([rank(3.7, 8)!.rank, rank(3.7, 8)!.reducedFrom], ["Giỏi", "Xuất sắc"]);
assert.deepEqual([rank(3.2, 8)!.rank, rank(3.2, 8)!.reducedFrom], ["Khá", "Giỏi"]);
assert.equal(rank(3.2, 7)!.reducedFrom, null);
assert.equal(rank(3.2, 7, 140)!.reducedFrom, null);   // đúng 5%
assert.equal(rank(3.19, 30)!.reducedFrom, null);      // Khá không hạ
assert.equal(rank(3.2, 8, null), null);
assert.equal(rank(3, 8, null)!.rank, "Khá");
assert.equal(expectedRank({ standing: standing(104, 3.8), retakenCredits: 0, programCredits: 150 }), null);
```

- [ ] **Step 2:** `npm test -- tests/graduation-standing.test.ts`. Expected: FAIL, không tìm thấy mô-đun.
- [ ] **Step 3:** Viết `lib/graduation-standing.ts`. So 5% bằng số nguyên (`retaken * 20 > programCredits`).
- [ ] **Step 4:** Chạy lại. Expected: PASS.

---

### Task 2: Hạng dự kiến trong API đợt xét và tệp xuất

**Files:**
- Create: `apps/backend/lib/services/graduation-standing.ts`
- Modify: `apps/backend/lib/services/graduation-evaluations.ts` (`listStudents`, `getStudent`), `apps/backend/lib/services/graduation-export.ts`, `apps/backend/app/api/v1/graduation-evaluations/[evaluationId]/export/route.ts`
- Test: `apps/backend/tests/graduation-rank.test.ts` (thêm vào `scripts/run-tests.cjs`; mô phỏng prisma như trong `tests/backend.test.ts`)

**Interfaces:**
- Consumes: Task 1.
- Produces:
  - `loadStandings(students: Array<{ studentId: string; sProgramCode: string | null }>, assessmentTermId: string): Promise<Map<string, Standing>>` — đọc theo lô `studentTermSummary`, chỉ lấy dòng đúng mã chương trình của sinh viên (không có mã thì lấy mọi dòng)
  - `listStudents(...)` trả thêm `showRank: boolean` (có ít nhất một sinh viên năm thứ 4 trong phạm vi lớp đang xem, không phụ thuộc lọc trạng thái, từ khóa) và `items[].expectedRank: ExpectedRank | null`
  - `getStudent(...)` trả thêm `student.expectedRank: ExpectedRank | null`
  - `programCredits` = `requiredValue` số dương của quy tắc `TOTAL_CREDITS` trong `sourceSnapshot.rules` của đợt xét; tín chỉ học lại tính từ `gradeSnapshot` đã lưu (chỉ đọc cột này cho sinh viên GPA từ 3,20)
  - `graduationExportTable(evaluation, students, options?: { showRank: boolean })`; cột `{ header: "Hạng dự kiến", key: "rank" }` đứng sau "GPA hệ 4" khi `showRank`
  - `rankSentence(rank: ExpectedRank | null): string` trong `graduation-export.ts`

- [ ] **Step 1: Test (RED).** Đợt thử bốn sinh viên bịa: (a) 120 TC, GPA 3,30, `gradeSnapshot` có 8 TC học lại; (b) 120 TC, GPA 2,60; (c) 90 TC, GPA 3,80; (d) 120 TC, GPA 1,90.

```ts
assert.equal(result.showRank, true);
assert.deepEqual(byCode("a").expectedRank, { rank: "Khá", reducedFrom: "Giỏi", retakenCredits: 8, programCredits: 150 });
assert.equal(byCode("b").expectedRank.rank, "Khá");
assert.equal(byCode("c").expectedRank, null);
assert.equal(byCode("d").expectedRank, null);
assert.equal("gradeSnapshot" in byCode("a"), false);
assert.equal(filteredToC.showRank, true);            // lọc từ khóa chỉ còn (c)
assert.equal(onlySecondYearRun.showRank, false);
assert.equal(rankSentence(byCode("a").expectedRank), "Khá (hạ từ Giỏi: học lại 8 tín chỉ, quá 5% của 150)");
assert.equal(rankSentence(byCode("b").expectedRank), "Khá");
assert.equal(rankSentence(null), "");
assert.equal(graduationExportTable(evaluation, items, { showRank: true }).columns[5].header, "Hạng dự kiến");
assert.equal(graduationExportTable(evaluation, items).columns.some(column => column.key === "rank"), false);
```

`getStudent` của (a) trả `student.expectedRank` giống dòng danh sách.

- [ ] **Step 2:** `npm test -- tests/graduation-rank.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Cài đặt theo Interfaces. Đường dẫn xuất tệp truyền `showRank` từ `listStudents`.
- [ ] **Step 4:** `npm test -- tests/graduation-rank.test.ts` và `npm test`. Expected: PASS, không test cũ nào trượt.

---

### Task 3: API danh sách làm đồ án và xuất tệp

**Files:**
- Create: `apps/backend/lib/services/thesis-eligibility.ts`, `apps/backend/app/api/v1/graduation-evaluations/thesis/route.ts`, `apps/backend/app/api/v1/graduation-evaluations/thesis/export/route.ts`
- Modify: `apps/backend/proxy.ts` (thêm `thesis` vào danh sách đường dẫn tĩnh của `graduation-evaluations` trong `hasInvalidUuidSegment`), `apps/backend/tests/fixtures/api-operations.json` (thêm `GET /graduation-evaluations/thesis`, `GET /graduation-evaluations/thesis/export`, giữ thứ tự sắp xếp)
- Test: `apps/backend/tests/thesis-eligibility.test.ts` (thêm vào `scripts/run-tests.cjs`), `apps/backend/tests/backend.test.ts`

**Interfaces:**
- Consumes: `loadStandings` (Task 2), `standingTermIds`, `thesisStatus` (Task 1), `graduationEvaluationScopeWhere`, `runClassScopes`, `compareStudentRows`.
- Produces:
  - `isThesisCourseName(name: string | null | undefined): boolean` — chứa "đồ án tốt nghiệp", "khóa luận tốt nghiệp" hoặc "khoá luận tốt nghiệp", không phân biệt hoa thường, chuẩn hóa NFC
  - `type ThesisRegistration = { state: "PASSED" | "REGISTERED" | "FAILED" | "NONE"; term: string | null }`
  - `thesisRegistration(rows: Array<{ termIndex: number; term: string; isPassed: boolean | null }>): ThesisRegistration` — có lượt đạt → `PASSED` (kỳ đó); không thì lượt mới nhất: `false` → `FAILED`, `null` → `REGISTERED`; rỗng → `NONE`
  - `type ThesisFilter = "eligible" | "unregistered" | "not_eligible"` — `unregistered` là `ELIGIBLE` và trạng thái `NONE` hoặc `FAILED`
  - `listThesisCandidates(actor: Actor, filters: { termId?: string; classId?: string; status?: ThesisFilter; keyword?: string }, page: number, pageSize: number)` trả `{ termId: string | null; termLabel: string | null; hasRuns: boolean; counts: { all: number; eligible: number; unregistered: number; notEligible: number }; classes: Array<{ classId: string | null; className: string | null; count: number }>; items: Array<{ studentId: string; studentCode: string; studentName: string; className: string | null; cumulativeCredits: number; cumulativeGpa4: number | null; status: ThesisStatus; registration: ThesisRegistration }>; total: number; page: number; pageSize: number }`
  - Sinh viên lấy từ các đợt xét `completed` mới nhất theo từng phạm vi của kỳ (như `latestPerScope`), trong quyền của người xem; trùng `studentId` giữ đợt mới nhất. Không truyền `termId` → kỳ muộn nhất có đợt xét. Đăng ký đọc trực tiếp từ lượt đăng ký thuộc `standingTermIds`, đạt hay không dùng `sourcePassOutcome` như `fetchGradeSnapshots`
  - `counts` tính sau phạm vi lớp và `classId`, trước `status`, `keyword`; `classes` tính trước `classId`
  - `thesisExportTable(termLabel: string, items, counts): ExportTable` — tiêu đề "DANH SÁCH XÉT LÀM ĐỒ ÁN TỐT NGHIỆP", phụ đề `"<kỳ> | Điều 12.3a Quy chế 600: năm thứ 4, GPA tích lũy từ 2,00"`, cột MSSV, Họ tên, Lớp, TC tích lũy, GPA hệ 4, Đồ án, Điều kiện
  - Nhãn: `ELIGIBLE` "Đủ điều kiện", `LOW_GPA` "GPA tích lũy dưới 2,00", `NO_GPA` "Chưa có GPA tích lũy"; `PASSED` "Đã đạt", `REGISTERED` "Đã đăng ký <kỳ>", `FAILED` "Chưa đạt (<kỳ>)", `NONE` "Chưa đăng ký"
  - `GET /api/v1/graduation-evaluations/thesis?assessmentAcademicTermId&classId&status&keyword&page&pageSize` (`graduation.read`; `status` lạ → 400 `INVALID_FILTER`)
  - `GET .../thesis/export?assessmentAcademicTermId&classId&status&keyword&format=xlsx|pdf` (`graduation.export`; toàn bộ dòng theo bộ lọc; ghi nhật ký `graduation_thesis.export`; tên tệp `xet_lam_do_an_<kỳ>`)

- [ ] **Step 1: Test (RED)**

```ts
assert.equal(isThesisCourseName("Đồ án tốt nghiệp (Thực hành)"), true);
assert.equal(isThesisCourseName("Khoá luận tốt nghiệp"), true);
assert.equal(isThesisCourseName("Đồ án chuyên ngành"), false);
assert.equal(isThesisCourseName("Thực tập nghề nghiệp"), false);

const row = (termIndex: number, isPassed: boolean | null) => ({ termIndex, term: `kỳ ${termIndex}`, isPassed });
assert.deepEqual(thesisRegistration([]), { state: "NONE", term: null });
assert.deepEqual(thesisRegistration([row(5, null)]), { state: "REGISTERED", term: "kỳ 5" });
assert.deepEqual(thesisRegistration([row(5, null), row(4, false)]), { state: "REGISTERED", term: "kỳ 5" });
assert.deepEqual(thesisRegistration([row(4, false)]), { state: "FAILED", term: "kỳ 4" });
assert.deepEqual(thesisRegistration([row(5, null), row(4, true)]), { state: "PASSED", term: "kỳ 4" });
```

Với prisma mô phỏng (hai đợt xét, một sinh viên bịa nằm ở cả hai; bốn sinh viên năm 4: đủ đã đăng ký, đủ chưa đăng ký, đủ có lượt không đạt, GPA 1,90; một sinh viên năm 3):

```ts
assert.deepEqual(result.counts, { all: 4, eligible: 3, unregistered: 2, notEligible: 1 });
assert.equal(new Set(result.items.map(item => item.studentId)).size, result.items.length);
assert.equal((await list({ status: "unregistered" })).total, 2);
assert.deepEqual((await list({ status: "unregistered" })).counts, result.counts);
assert.equal((await listAsAdvisor({ classId: "lop-khac" })).total, 0);
assert.equal((await listAsAdvisor({})).items.every(item => item.className === "Lớp của cố vấn"), true);
assert.equal((await listWithoutRuns({})).hasRuns, false);
```

Trong `backend.test.ts`:

```ts
assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/thesis"), false);
assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/thesis/export"), false);
assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/thesisx"), true);
assert.equal(requiredPermission("/api/v1/graduation-evaluations/thesis", "GET"), "graduation.read");
assert.equal(requiredPermission("/api/v1/graduation-evaluations/thesis/export", "GET"), "graduation.export");
```

- [ ] **Step 2:** `npm test -- tests/thesis-eligibility.test.ts tests/backend.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Cài đặt theo Interfaces; đường dẫn làm theo mẫu `[evaluationId]/export/route.ts` (lỗi trả tiếng Việt, `cache-control: private, no-store`).
- [ ] **Step 4:** `npm test`. Expected: PASS (kể cả "backend matches the supported API operation inventory").

---

### Task 4: Giao diện thẻ "Làm đồ án"

**Files:**
- Create: `apps/frontend/lib/thesis-view.ts`, `apps/frontend/components/graduation/ThesisList.tsx`
- Modify: `apps/frontend/app/(dashboard)/graduation-forecast/page.tsx`
- Test: `apps/frontend/tests/thesis-view.test.ts`

**Interfaces:**
- Consumes: API của Task 3; `Tabs` (`components/ui/Tabs`); `useTermChoice`.
- Produces:
  - `thesisUrl(termId: string | null, filters: { classId: string; status: string; keyword: string }, page?: number, format?: "xlsx" | "pdf"): string` — bỏ tham số rỗng hoặc `"all"`; có `format` thì trỏ `/thesis/export`, không kèm trang
  - `thesisStatusText(status)`, `registrationText(registration)` — đúng nhãn ở Task 3
  - `ThesisList({ term }: { term: TermOption | null })`

- [ ] **Step 1: Test (RED)**

```ts
const none = { classId: "all", status: "all", keyword: "" };
assert.equal(thesisUrl(null, none, 1), "/api/v1/graduation-evaluations/thesis?page=1&pageSize=20");
assert.equal(thesisUrl("t1", { classId: "c1", status: "unregistered", keyword: " an " }, 2),
  "/api/v1/graduation-evaluations/thesis?assessmentAcademicTermId=t1&classId=c1&status=unregistered&keyword=an&page=2&pageSize=20");
assert.equal(thesisUrl("t1", none, undefined, "pdf"), "/api/v1/graduation-evaluations/thesis/export?assessmentAcademicTermId=t1&format=pdf");
assert.equal(registrationText({ state: "REGISTERED", term: "HK01 2026-2027" }), "Đã đăng ký HK01 2026-2027");
assert.equal(registrationText({ state: "NONE", term: null }), "Chưa đăng ký");
assert.equal(thesisStatusText("LOW_GPA"), "GPA tích lũy dưới 2,00");
```

- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết `lib/thesis-view.ts`.
- [ ] **Step 4:** Chạy test. Expected: PASS.
- [ ] **Step 5:** Trang: dưới tiêu đề đặt `Tabs` "Điều kiện tốt nghiệp" (`graduation`) và "Làm đồ án" (`thesis`), giữ trên địa chỉ `?tab=thesis` cùng `term`. Thẻ cũ không đổi; kỳ hè hiện thông báo sẵn có cho cả hai thẻ; ở thẻ `thesis` không gọi các API của đợt xét.
- [ ] **Step 6:** `ThesisList`: một dòng tóm tắt "<n> đủ điều kiện, <m> chưa đăng ký đồ án, <k> chưa đủ"; bộ lọc "Điều kiện" (Tất cả, Đủ điều kiện, Đủ điều kiện, chưa đăng ký, Chưa đủ — kèm số), "Lớp", ô tìm; bảng Họ tên & MSSV (liên kết `/students/{id}`), Lớp, TC tích lũy, GPA tích lũy, Đồ án, Điều kiện; phân trang; nút xuất khi `can("graduation.export")`. Chưa có đợt xét: "Chưa có đợt xét tốt nghiệp ở <kỳ>." Không có ai năm 4: "Không có sinh viên năm thứ 4 trong học kỳ này." Lọc rỗng: "Không có sinh viên nào phù hợp bộ lọc." Đổi kỳ hoặc bộ lọc thì hủy lượt tải cũ (`AbortController`) và bỏ số cũ; lỗi: thông báo và "Thử lại".

---

### Task 5: Giao diện hạng dự kiến

**Files:**
- Create: `apps/frontend/lib/graduation-rank-view.ts`
- Modify: `apps/frontend/app/(dashboard)/graduation-forecast/page.tsx`, `apps/frontend/components/graduation/ForecastDetail.tsx`
- Test: `apps/frontend/tests/graduation-rank-view.test.ts`

**Interfaces:**
- Consumes: `showRank`, `expectedRank` (Task 2).
- Produces: `rankText(rank: ExpectedRank | null | undefined): { label: string; note: string | null }`

- [ ] **Step 1: Test (RED)**

```ts
assert.deepEqual(rankText(null), { label: "—", note: null });
assert.deepEqual(rankText({ rank: "Khá", reducedFrom: null, retakenCredits: 0, programCredits: 150 }), { label: "Khá", note: null });
assert.deepEqual(rankText({ rank: "Khá", reducedFrom: "Giỏi", retakenCredits: 8, programCredits: 150 }),
  { label: "Khá", note: "Hạ từ Giỏi: học lại 8 tín chỉ, quá 5% của 150" });
```

- [ ] **Step 2:** Chạy test. Expected: FAIL.
- [ ] **Step 3:** Viết hàm. Chạy lại, Expected: PASS.
- [ ] **Step 4:** Bảng đợt xét: khi `showRank`, thêm cột "Hạng dự kiến" trước "Trạng thái" (nhãn, ghi chú nhỏ bên dưới); sửa `colSpan` và số cột khung chờ theo. `showRank` thuộc cùng lượt tải với danh sách.
- [ ] **Step 5:** Chi tiết sinh viên: cạnh ô GPA thêm "Hạng dự kiến: <nhãn>" khi có hạng; có hạ hạng thì hiện ghi chú ngay dưới. Không có hạng thì không hiện gì.

---

### Task 6: Kiểm trên bản sao và viết kết quả

**Files:**
- Create: `docs/reports/KET_QUA_SUA_DOT_E_<ngày>.md`
- Create (không commit): `.codex-qa/qa-20261126/plan-e-ui.js`
- Modify: `docs/superpowers/plans/2026-11-27-sua-phan-con-lai.md` (dòng tiến độ)

- [ ] **Step 1:** `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` cho cả hai ứng dụng; hoàn nguyên `next-env.d.ts`. Đạt khi không lỗi, số cảnh báo lint không tăng.
- [ ] **Step 2:** Trên bản sao, `plan-e-snapshot.js` so với `baseline-e`: giống hệt (đợt E chỉ thêm trường).
- [ ] **Step 3:** Đối chiếu danh sách đồ án (kỳ HK01 2026–2027) với truy vấn độc lập `plan-e-measure5.sql` chạy trên bản sao: 100 dòng, 96 đủ, 4 chưa đủ, 89 đã đăng ký, 7 chưa đăng ký; hạng 2 / 11 / 42 / 41; 0 hạ hạng. So cả tập mã sinh viên, chỉ in số lệch.
- [ ] **Step 4:** Ca biên trên bản sao: sửa `gradeSnapshot` của một sinh viên hạng Giỏi thành có 8 tín chỉ học lại → bảng, chi tiết, Excel hiện hạng Khá và ghi chú. Chụp màn hình không lộ tên, mã.
- [ ] **Step 5:** Quyền: chưa đăng nhập 401; `status` lạ 400; cố vấn chỉ thấy lớp mình, lớp khác rỗng; Ban chủ nhiệm Khoa thấy đủ 100; tài khoản không có `graduation.export` không thấy nút xuất và bị 403.
- [ ] **Step 6:** Giao diện 1440 và 375 px (quản trị viên, cố vấn, Ban chủ nhiệm Khoa): hai thẻ, bộ lọc, cột hạng, chi tiết, kỳ hè, kỳ chưa có đợt xét, tải lỗi có "Thử lại" và không còn số cũ, đổi kỳ khi lượt tải trước chưa xong thì chỉ hiện kỳ mới (làm chậm phản hồi bằng `page.route`). Không tràn ngang cả trang.
- [ ] **Step 7:** Viết báo cáo (chỉ số đếm), cập nhật dòng tiến độ; xóa bản sao CSDL, ảnh chụp, dừng máy chủ thử.
