# Đợt D — Tín hiệu sớm và việc theo vai: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Người phụ trách thấy sinh viên nào cần để ý ngay trong kỳ đang học (chuỗi cảnh báo, chưa đăng ký, khối lượng đăng ký, nợ, nghỉ quá hạn, rèn luyện), và danh sách can thiệp cho biết lý do, mức, cố vấn, số điện thoại; đóng được hàng loạt hồ sơ chờ đóng.

**Architecture:** Quy tắc là hàm thuần trong `apps/backend/lib/academic-timeline/term-signals.ts`; một dịch vụ đọc theo lô từ dữ liệu đã đồng bộ, giữ kết quả trong bộ nhớ máy chủ đến khi dữ liệu đổi. Phân quyền lọc sau khi tính. Không thêm bảng, không ghi gì ngoài thao tác đóng hồ sơ.

**Tech Stack:** Next.js 16.3.4, React 19, Prisma, PostgreSQL, `node:test` qua `tsx`.

**Spec:** `docs/superpowers/specs/2026-11-26-dong-thoi-gian-hoc-vu-design.md` mục 4.2, 8, 9; phạm vi theo đợt D của `docs/superpowers/plans/2026-11-27-sua-phan-con-lai.md`; mục R1–R6 của `docs/reports/DANH_GIA_GIAO_DIEN_THEO_VAI_2026-11-26.md`.

## Cần bạn quyết trước khi làm

Kế hoạch đang viết theo cột "Đề xuất". Bạn đổi câu nào thì sửa nhiệm vụ ghi ở cuối dòng.

| # | Câu hỏi | Đề xuất | Cách khác | Nhiệm vụ |
|---|---|---|---|---|
| 1 | Ai thấy số điện thoại sinh viên? | Quản trị viên và cố vấn của đúng lớp đó. Hiện 9/10 lớp chưa có cố vấn, nên thực tế chủ yếu quản trị viên thấy | Thêm Ban chủ nhiệm Khoa | 5 |
| 2 | Thiết kế ghi "không dùng điểm rèn luyện làm tiêu chí cảnh báo", còn đợt D có R1 (rèn luyện yếu, kém hai kỳ liền). Làm thế nào? | Hiện thành tín hiệu riêng, không đổi mức cảnh báo, không kết luận đình chỉ học (đo được 40 sinh viên) | Không làm R1 | 1, 2, 4 |
| 3 | 273 sinh viên còn nợ học phần chưa đăng ký lại. Hiện thế nào? | Mức "Lưu ý", không nằm trong danh sách mặc định, xem bằng bộ lọc | Hiện mặc định, hoặc bỏ tín hiệu này | 2, 8 |

## Khác thiết kế và cách hiểu

- Khối lượng đăng ký tính cả GDTC, GDQP đúng Điều 8.1e QĐ 600. Số "tín chỉ đăng ký" Trường ghi không gồm hai môn này; trên dữ liệu hiện tại cách tính đúng quy định cho 18 người dưới 15 và 3 người trên 25 (bỏ GDTC, GDQP thì 19 và 3).
- Ngưỡng "nguy cơ buộc thôi học" giữ 3 lần như đã chốt; ngưỡng 2 của TB 1270 chỉ dùng cho đợt xét HK2 2024-2025.
- Tính toàn bộ mất khoảng 5 giây (chuỗi 2,7 giây, nợ 2,2 giây cho 623 sinh viên), nên máy chủ giữ kết quả trong bộ nhớ đến khi dữ liệu đổi. Không lưu CSDL.
- "Đã cải thiện sau hè" (để lại từ đợt C): GPA tích lũy Trường ghi ở kỳ hè cao hơn kỳ chính vừa xét; hiện kèm cột "Lý do" của danh sách can thiệp.
- "Kỳ cuối khóa": năm nhập học của khóa (hoặc khóa học theo tiến độ nếu đã cấu hình) và học kỳ lộ trình lớn nhất của chương trình. Không xác định được thì không báo thiếu/vượt tín chỉ.
- Không làm: Ban chủ nhiệm Khoa ghi can thiệp; phụ huynh, đơn cam kết, đơn cứu xét (nguồn không có); thời gian học tối đa; xuất tệp danh sách tín hiệu; đợt E.

## Global Constraints

- Dữ liệu nào không có trong APIdog thì không hiện mục đó. Không suy đoán đơn, lý do nghỉ, phụ huynh.
- Tín hiệu trong kỳ tách khỏi kết quả kỳ đã kết thúc và luôn ghi "Theo dữ liệu cập nhật lúc …". Tín hiệu không đổi mức cảnh báo, không mở hay đóng hồ sơ, không kết luận xử lý học vụ.
- Không đổi cấu trúc CSDL; không thêm quyền mới, không sửa seed; không thêm bước tính khi đồng bộ.
- Không ghi vào CSDL `cntt-portal`; chỉ kiểm trên bản sao. Người dùng tự chạy cập nhật và đánh giá thật.
- Không đưa tên, mã, số điện thoại sinh viên vào tệp commit hay báo cáo; số điện thoại không vào log và tệp xuất. Test dùng dữ liệu bịa.
- Tải lỗi: hiện thông báo và nút "Thử lại", không hiện số 0 hay "không có dữ liệu".
- Đọc hướng dẫn trong `node_modules/next/dist/docs/` trước khi viết mã Next.js. Sau build hoặc typecheck, hoàn nguyên hai tệp `next-env.d.ts`.
- Không commit, gộp, chạy cho đến khi người dùng yêu cầu.
- Test backend (trong `apps/backend`): `npm test -- tests/<tệp>`; tệp mới phải thêm vào danh sách trong `scripts/run-tests.cjs`. Test frontend (trong `apps/frontend`): `node --require ../../scripts/node-platform-shim.cjs --import tsx --test tests/<tệp>`.

## Review Focus

1. Kỳ mới chưa có đăng ký của bất kỳ ai (nguồn chưa mở) → không liệt kê cả khoa là "chưa đăng ký" (Task 2).
2. Sinh viên đang nghỉ được duyệt → không báo chưa đăng ký hay thiếu tín chỉ; quá hạn chỉ báo tín hiệu nghỉ (Task 2, 4).
3. Kết quả giữ trong bộ nhớ → tính lại sau cập nhật dữ liệu hoặc xác minh quyết định, không giữ lượt tính lỗi, cố vấn không thấy dòng lớp khác (Task 4, 5).
4. Nợ chưa tính trọn hoặc chưa có chính sách cảnh báo → bỏ tín hiệu nợ hoặc dùng mốc mặc định, danh sách vẫn tải (Task 4).
5. Hồ sơ "chờ đóng" vừa có cảnh báo mới trước lúc bấm đóng → bị bỏ qua, không đóng (Task 7).

---

### Task 0: Chụp kết quả trước khi sửa

**Files:**
- Create (không commit, thư mục Git bỏ qua): `.codex-qa/qa-20261126/plan-d-snapshot.js` (chép từ `plan-c-snapshot.js`), kết quả `.codex-qa/qa-20261126/baseline-d/*.json`

**Interfaces:**
- Produces: `node plan-d-snapshot.js <thư mục ra>` ghi các số của đợt C và thêm `/api/v1/academic-warnings/interventions/summary`, `…/interventions?view=current|closable|all|history&pageSize=1` (chỉ giữ `total`). Task 10 chạy lại và so.

- [ ] **Step 1:** Tạo bản sao (`prepare.cjs real`, `ux-accounts.cjs`), build mã tại `b900976`, bật `qa-backend`, `qa-accounts`.
- [ ] **Step 2:** Viết và chạy script. Đạt khi mọi lượt trả 200 (kỳ hè của báo cáo cảnh báo được phép 422).

---

### Task 1: Mốc thời gian cho tín hiệu

**Files:**
- Create: `apps/backend/lib/academic-timeline/term-signals.ts`
- Test: `apps/backend/tests/term-signals.test.ts` (thêm vào `scripts/run-tests.cjs`)

**Interfaces:**
- Produces:
  - `type TermPoint = { academicYearCode: string; termOrder: number }`
  - `mainTermOrdinal(term: TermPoint): number` — số thứ tự liên tục của học kỳ chính (HK1, HK2 mỗi năm; kỳ hè nhận số của HK1 năm sau)
  - `mainTermLabel(ordinal: number): string` — dạng `"HK02 2025-2026"`
  - `admissionYear(input: { cohortName: string | null; progressCohortCode: string | null }): number | null` — khóa theo tiến độ `K47` → `1976 + 47`; nếu không có thì năm đầu trong `"(2022 - 2026)"` của tên khóa
  - `programTermNumber(year: number, term: TermPoint): number` — `(năm bắt đầu − year) × 2 + termOrder`
  - `leaveEndOrdinal(input: { fullText: string; fromYear: string; fromTerm: number }): number | null` — học kỳ nghỉ cuối cùng
  - `weakConductStreak(terms: Array<{ id: string; label: string }>, scores: ReadonlyMap<string, number>): Array<{ label: string; score: number }>` — `terms` là kỳ chính từ cũ đến mới, kết thúc ở kỳ gần nhất đã công nhận điểm; trả chuỗi điểm < 50 liền nhau ở cuối, rỗng nếu ngắn hơn 2
  - `termForecast(input: { registeredCredits: number; debtCredits: number | null }): { registeredCredits: number; failHalfFrom: number | null; debtCredits: number | null; debtOver24From: number | null }`

- [ ] **Step 1: Test (RED)**

```ts
const at = (academicYearCode: string, termOrder: number) => mainTermOrdinal({ academicYearCode, termOrder });
const end = (fullText: string, fromYear = "2024-2025", fromTerm = 1) => leaveEndOrdinal({ fullText, fromYear, fromTerm });

assert.equal(at("2026-2027", 1) - at("2025-2026", 2), 1);
assert.equal(mainTermLabel(at("2025-2026", 2)), "HK02 2025-2026");
assert.equal(admissionYear({ cohortName: "Khóa 46 (2022 - 2026)", progressCohortCode: null }), 2022);
assert.equal(admissionYear({ cohortName: "Khóa 46 (2022 - 2026)", progressCohortCode: "K47" }), 2023);
assert.equal(admissionYear({ cohortName: "Khóa 46", progressCohortCode: null }), null);
assert.equal(programTermNumber(2022, { academicYearCode: "2026-2027", termOrder: 1 }), 9);

// "=>" chỉ kỳ trở lại; số học kỳ quyết định hạn.
assert.equal(end("Nghỉ học tạm thời(HK2, 2025-2026 => HK2, 2026-2027) (Nghỉ 2 học kỳ)", "2025-2026", 2), at("2026-2027", 1));
assert.equal(end("Nghỉ học tạm thời (HK1, 2024-2025 đến hết HK2, 2024-2025)"), at("2024-2025", 2));
assert.equal(end("Nghỉ học tạm thời NH 2024-2025"), at("2024-2025", 2));
assert.equal(end("Nghỉ học tạm thời HK1, 2024-2025; HK2, 2024-2025"), at("2024-2025", 2));
assert.equal(end("Nghỉ học tạm thời HK1, 2024-2025"), at("2024-2025", 1));
assert.equal(end("Nghỉ học tạm thời (HK1, 2024-2025 đến HK1, 2025-2026)"), null);
assert.equal(end("Nghỉ học tạm thời"), null);

const terms = ["a", "b", "c"].map(id => ({ id, label: id }));
const streak = (o: Record<string, number>) => weakConductStreak(terms, new Map(Object.entries(o))).map(x => x.score);
assert.deepEqual(streak({ a: 90, b: 42, c: 34 }), [42, 34]);
assert.deepEqual(streak({ a: 40, c: 38 }), []);        // thiếu điểm ở giữa cắt chuỗi
assert.deepEqual(streak({ b: 50, c: 38 }), []);        // 50 là Trung bình
assert.deepEqual(streak({ a: 40, b: 38 }), []);        // kỳ gần nhất không có điểm

assert.equal(termForecast({ registeredCredits: 17, debtCredits: 18 }).failHalfFrom, 9);
assert.equal(termForecast({ registeredCredits: 16, debtCredits: 18 }).failHalfFrom, 9);
assert.equal(termForecast({ registeredCredits: 0, debtCredits: null }).failHalfFrom, null);
assert.equal(termForecast({ registeredCredits: 17, debtCredits: 24 }).debtOver24From, 1);
assert.equal(termForecast({ registeredCredits: 17, debtCredits: 25 }).debtOver24From, null);
```

- [ ] **Step 2:** `npm test -- tests/term-signals.test.ts` → FAIL (chưa có mô-đun).
- [ ] **Step 3:** Viết các hàm. Thứ tự đọc hạn nghỉ, dùng mẫu `HK…, yyyy-yyyy` như `standingDecisionPeriod` (chuẩn hoá bằng `normalizeDecisionText`) nhưng không cần học kỳ đã có trong CSDL: (1) `"(nghỉ N học kỳ)"` → từ `from` cộng `N−1`; (2) `"đến hết"` → kỳ nêu sau; (3) khoảng `đến`, `=>`, `->` còn lại → `null`; (4) một hoặc nhiều kỳ liệt kê → kỳ muộn nhất; (5) chỉ có năm học → HK2 năm đó; (6) còn lại `null`.
- [ ] **Step 4:** Chạy lại → PASS.

---

### Task 2: Bộ tín hiệu của một sinh viên

**Files:**
- Modify: `apps/backend/lib/academic-timeline/term-signals.ts`
- Test: `apps/backend/tests/term-signals.test.ts`

**Interfaces:**
- Consumes: `WarningSequence` (`./warning-sequence`).
- Produces:

```ts
export type SignalLevel = "URGENT" | "ATTENTION" | "NOTE";
export const SIGNAL_CODES = ["CHAIN_DISMISSAL", "NO_REGISTRATION_TWO_TERMS", "LEAVE_EXPIRED",
  "CHAIN_ATTENTION", "NO_REGISTRATION", "LEAVE_CHECK", "CONDUCT_WEAK",
  "UNDER_MIN", "OVER_MAX", "DEBT_NOT_REGISTERED", "DEBT_NEAR_LIMIT"] as const;
export type SignalCode = typeof SIGNAL_CODES[number];
export type TermSignal = { code: SignalCode; level: SignalLevel; text: string };
export type TermSignalInput = {
  termLabel: string; isSummer: boolean; previousMainTermLabel: string | null;
  suspended: boolean; leave: { state: "EXPIRED"; lastTermLabel: string } | { state: "CHECK" } | null;
  onLeaveThisTerm: boolean;
  /** Kỳ chính trước là kỳ nghỉ được duyệt hoặc trước khi nhập học. */
  previousTermExcused: boolean;
  /** Đã có ít nhất một sinh viên được ghi nhận đăng ký ở kỳ đang học. */
  registrationsOpen: boolean;
  courses: Array<{ code: string; credits: number; takenBefore: boolean }>;
  previousCourseCount: number;
  finalTerm: boolean | null;
  sequence: WarningSequence | null;
  conductStreak: Array<{ label: string; score: number }>;
  /** null khi nợ chưa tính trọn. */
  debt: { credits: number; unregistered: Array<{ code: string; name: string }> } | null;
  debtWatchFrom: number;
};
export function buildTermSignals(input: TermSignalInput): TermSignal[]; // theo thứ tự SIGNAL_CODES
export function signalLevel(signals: TermSignal[]): SignalLevel | null;
```

| Mã | Mức | Điều kiện | Câu hiện |
|---|---|---|---|
| `CHAIN_DISMISSAL` | URGENT | `sequence.status = DISMISSAL_RISK` | `Chuỗi cảnh báo: {chuỗi} — nguy cơ buộc thôi học` |
| `NO_REGISTRATION_TWO_TERMS` | URGENT | như `NO_REGISTRATION` và kỳ chính trước cũng không có đăng ký, không được miễn; thay cho `NO_REGISTRATION` | `Chưa ghi nhận đăng ký hai học kỳ chính liền: {kỳ trước}, {kỳ}` |
| `LEAVE_EXPIRED` | URGENT | `leave.state = EXPIRED` | `Hết hạn nghỉ sau {kỳ cuối}, chưa có quyết định tiếp nhận học lại` |
| `CHAIN_ATTENTION` | ATTENTION | `sequence.status = ATTENTION` | `Chuỗi cảnh báo: {chuỗi}` |
| `NO_REGISTRATION` | ATTENTION | kỳ chính, đã mở đăng ký, không nghỉ, không có học phần | `Chưa ghi nhận đăng ký học phần ở {kỳ}` |
| `LEAVE_CHECK` | ATTENTION | `leave.state = CHECK` | `Đang nghỉ tạm thời, không đọc được hạn nghỉ — cần kiểm tra` |
| `CONDUCT_WEAK` | ATTENTION | chuỗi rèn luyện ≥ 2 | `Rèn luyện yếu, kém {n} học kỳ liền: {kỳ} ({điểm}), …` |
| `UNDER_MIN` | NOTE | kỳ chính, `finalTerm = false`, 0 < tổng < 15 | `Đăng ký {tổng} tín chỉ, dưới mức tối thiểu 15` |
| `OVER_MAX` | NOTE | kỳ chính, `finalTerm = false`, tổng > 25; kỳ hè: tổng > 12, hoặc > 16 khi mọi học phần đã học trước đó | `Đăng ký {tổng} tín chỉ, trên mức tối đa {25, 12 hoặc 16}` |
| `DEBT_NOT_REGISTERED` | NOTE | `debt.unregistered` có học phần, không nghỉ | `Chưa đăng ký lại {n} học phần còn nợ: {tên (mã)}, …` (tối đa 3, rồi `và {k} học phần khác`) |
| `DEBT_NEAR_LIMIT` | NOTE | `debt.credits ≥ debtWatchFrom` | `Đang nợ {d} tín chỉ; không đạt thêm {25−d} tín chỉ thì nợ trên 24` · khi d > 24: `Đang nợ {d} tín chỉ, đã trên 24` |

`{chuỗi}` dựng như `warningSequenceText` ở frontend: `2 lần theo quyết định + 1 dự kiến`; dự kiến không cộng dồn: `2 lần theo quyết định; 1 dự kiến chưa cộng dồn`; thêm ` (còn kỳ chưa đủ căn cứ)` khi `insufficientTermIds` có phần tử. Học phần trùng mã trong kỳ chỉ cộng một lần. `suspended = true` thì chỉ xét hai tín hiệu nghỉ. `onLeaveThisTerm` bỏ các tín hiệu đăng ký, khối lượng và nợ chưa đăng ký.

- [ ] **Step 1: Test (RED).** Dùng một đầu vào gốc `base` (kỳ chính, đã mở, không nghỉ, `finalTerm: false`, 18 TC, không chuỗi, không nợ); mỗi test đổi vài trường và so danh sách mã:
  - `base` → `[]`.
  - tổng 15 và 25 → `[]`; 14 → `["UNDER_MIN"]`; 26 → `["OVER_MAX"]`; 14 hoặc 26 với `finalTerm: true` hoặc `null` → `[]`.
  - hai dòng cùng mã 3 TC, các môn còn lại 11 TC → `["UNDER_MIN"]` (tổng 14, không phải 17).
  - kỳ hè: 12 → `[]`; 13 có một môn mới → `["OVER_MAX"]` (câu chứa `tối đa 12`); 16 toàn môn đã học → `[]`; 17 toàn môn đã học → `["OVER_MAX"]` (chứa `tối đa 16`); không học phần → `[]`.
  - `previousMainTermLabel: null`, không học phần → `["NO_REGISTRATION"]`.
  - không học phần, kỳ trước có → `["NO_REGISTRATION"]`; cả hai không → `["NO_REGISTRATION_TWO_TERMS"]`; cả hai không và `previousTermExcused` → `["NO_REGISTRATION"]`.
  - `registrationsOpen: false`, không học phần → `[]`.
  - `onLeaveThisTerm`, không học phần, có nợ chưa đăng ký → `[]`.
  - `suspended`, `leave EXPIRED`, kèm chuỗi nguy cơ và rèn luyện → `["LEAVE_EXPIRED"]`.
  - chuỗi `official 2, provisional 1, level 3, DISMISSAL_RISK` → câu bằng `Chuỗi cảnh báo: 2 lần theo quyết định + 1 dự kiến — nguy cơ buộc thôi học`.
  - nợ 12 → không `DEBT_NEAR_LIMIT`; 13 → câu chứa `không đạt thêm 12 tín chỉ`; 25 → chứa `đã trên 24`; `debt: null` → không tín hiệu nợ.
  - bốn học phần nợ chưa đăng ký → câu kết thúc `và 1 học phần khác`.
  - `signalLevel` của hỗn hợp NOTE + ATTENTION → `ATTENTION`; rỗng → `null`.
- [ ] **Step 2:** Chạy → FAIL. **Step 3:** Viết theo bảng trên. **Step 4:** Chạy → PASS.

---

### Task 3: Đọc chuỗi cảnh báo theo lô

**Files:**
- Modify: `apps/backend/lib/services/student-warning-sequence.ts`
- Test: `apps/backend/tests/student-warning-sequence.test.ts`

**Interfaces:**
- Produces: `loadStudentWarningSequences(studentIds: string[]): Promise<{ timeline: Array<StandingTerm & { isCurrent: boolean }>; views: Map<string, StudentWarningSequenceView>; decisions: Map<string, StandingDecision[]> }>`. `loadStudentWarningSequence(studentId)` giữ nguyên chữ ký và kết quả, gọi hàm lô.

- [ ] **Step 1: Test (RED)** với Prisma giả: hai sinh viên, một người có quyết định cảnh báo, người kia có kết quả đợt `OFFICIAL` chạm ngưỡng; `views` bằng kết quả gọi từng người; với hai người cùng kỳ cuối chuỗi, `studentDecision.findMany` và `academicWarningStudentResult.findMany` được gọi cùng số lần như khi chỉ có một sinh viên (nhóm theo kỳ cuối chuỗi, không theo sinh viên); danh sách rỗng → không truy vấn.
- [ ] **Step 2:** FAIL. **Step 3:** Tách phần đọc dùng chung; lọc `studentId: { in }`, gom theo sinh viên bằng `Map`. **Step 4:** PASS cả tệp (test cũ chỉ đổi phần giả lập truy vấn, không đổi kỳ vọng).

---

### Task 4: Tính tín hiệu cho danh sách sinh viên

**Files:**
- Create: `apps/backend/lib/services/term-signals.ts`
- Modify: `apps/backend/lib/sync/sync-service.ts` (thêm `lastDataUpdateAt()`, chỉ đọc; `syncStatus` dùng lại)
- Test: `apps/backend/tests/term-signals-service.test.ts` (thêm vào `run-tests.cjs`)

**Interfaces:**
- Consumes: Task 1–3; `loadAcademicDebt`, `loadProgramCurriculum`, `findEarlyWarningPolicy`, `isConditionalCourse`, `normalizeProgramCourseCode`.
- Produces:

```ts
export type StudentSignals = { studentId: string; studentCode: string; fullName: string; classId: string | null; classCode: string | null;
  level: SignalLevel | null; signals: TermSignal[]; forecast: ReturnType<typeof termForecast> | null };
export type SignalSnapshot = { term: { id: string; label: string; isSummer: boolean } | null; dataUpdatedAt: string | null;
  students: Map<string, StudentSignals> };
export function signalStudentWhere(): Prisma.StudentWhereInput; // đang theo dõi, hoặc còn trong lớp và đang nghỉ tạm thời
export async function computeTermSignals(studentIds: string[], now?: Date): Promise<SignalSnapshot>;
export async function loadSignalSnapshot(): Promise<SignalSnapshot>; // mọi sinh viên của signalStudentWhere()
export function clearSignalSnapshotCache(): void;
```

Cách lấy dữ liệu:
- Kỳ đang học: kỳ có `isCurrent`; không có thì `term: null`, không sinh tín hiệu. Kỳ chính trước: kỳ chính liền trước kỳ đang học. `registrationsOpen` đếm trên mọi sinh viên. `takenBefore`: mã đã chuẩn hoá có ở một kỳ trước đó (chỉ cần đọc khi đang kỳ hè).
- Nợ: `loadAcademicDebt` theo từng chương trình, mốc là kỳ liền trước kỳ đang học (tính cả hè); chỉ dùng khi `dataStatus = "COMPLETE"`. Tên học phần lấy từ `loadProgramCurriculum`; đối chiếu đăng ký bằng mã đã chuẩn hoá.
- Mốc nợ: `definition.advisory.earlyWarning?.debtMonitoringFrom`, mặc định 13; chỉ nuốt lỗi `QD600_POLICY_NOT_FOUND`.
- Rèn luyện: bản ghi `statusId = "1"`, `lastScore` khác null, bỏ kỳ hè; kỳ cuối của chuỗi là kỳ chính gần nhất có bất kỳ bản ghi công nhận nào.
- Nghỉ: `onLeaveThisTerm` và `previousTermExcused` từ `studentWarningTermSets(...).leave` (cộng `isBeforeCohortAdmission`); hạn nghỉ từ đợt nghỉ mới nhất chưa có quyết định trở lại, đọc `sFullText` của `decisionId`; quá hạn khi `mainTermOrdinal` của kỳ chính gần nhất không sau kỳ đang học lớn hơn hạn.
- `forecast.registeredCredits` không gồm học phần điều kiện (đúng cách Điều 18 đang tính).
- Bộ nhớ: khoá gồm kỳ đang học, `lastDataUpdateAt`, đợt cảnh báo hoàn tất mới nhất, chính sách (`id`, `updatedAt`), `max(updatedAt)` của quyết định và của đợt nghỉ, ngày hôm nay. Giữ `Promise` để hai lượt gọi cùng lúc tính một lần; lượt lỗi thì bỏ.

- [ ] **Step 1: Test (RED)** với Prisma giả (dữ liệu bịa):
  - A đang theo dõi, không đăng ký hai kỳ → `NO_REGISTRATION_TWO_TERMS`, `level: "URGENT"`.
  - B kỳ cuối khóa đăng ký 10 TC → không `UNDER_MIN`.
  - C đang nghỉ, quá hạn → đúng một tín hiệu `LEAVE_EXPIRED`, `forecast: null`.
  - D nợ `PARTIAL` → không tín hiệu nợ; không có chính sách → nợ 13 vẫn báo.
  - `loadSignalSnapshot` hai lần cùng khoá → truy vấn đăng ký một lần; đổi `lastDataUpdateAt` hoặc `updatedAt` mới nhất của quyết định → tính lại; lượt đầu ném lỗi → lượt sau tính lại và thành công.
- [ ] **Step 2:** FAIL. **Step 3:** Viết dịch vụ. **Step 4:** PASS.

---

### Task 5: Số điện thoại và API tín hiệu

**Files:**
- Create: `apps/backend/lib/services/student-contact.ts`, `apps/backend/app/api/v1/academic-warnings/signals/route.ts`, `apps/backend/app/api/v1/academic-warnings/students/[studentId]/signals/route.ts`
- Modify: `apps/backend/lib/services/term-signals.ts` (thêm `selectSignalPage`)
- Test: `apps/backend/tests/term-signals-api.test.ts` (thêm vào `run-tests.cjs`)

**Interfaces:**
- Produces:
  - `canViewStudentPhones(actor: Actor): boolean`; `loadStudentPhones(actor: Actor, students: Array<{ studentId: string; classId: string | null }>): Promise<Map<string, string>>` — quản trị (`admin` hoặc scope `system`) thấy mọi người; `class_advisor` thấy lớp có phân công đang hiệu lực; vai khác rỗng. Lấy `MobilePhone` khác rỗng của tổng kết kỳ mới nhất.
  - `selectSignalPage(rows: StudentSignals[], filters: { level?: SignalLevel | "ALL"; code?: SignalCode | "CHAIN"; classId?: string; search?: string; page: number; pageSize: number }): { items; total; page; pageSize; totalPages; counts: Record<SignalLevel, number>; codeCounts: Partial<Record<SignalCode, number>> }`. `classId` khớp id lớp hoặc mã lớp. Không có `level` và `code`: chỉ URGENT và ATTENTION. Có `code`: không lọc theo mức mặc định; `CHAIN` là cả hai mã chuỗi. Xếp theo mức rồi `compareStudentOrder`. `counts`, `codeCounts` tính sau lọc lớp và tìm kiếm, trước lọc mức và loại. Mỗi dòng giữ đủ tín hiệu của người đó.
  - `GET /api/v1/academic-warnings/signals` → `{ term, dataUpdatedAt, canViewPhone, ...selectSignalPage }`, mỗi dòng thêm `phone?`. Phạm vi: `studentScopeWhere(actor)` và `signalStudentWhere()`. `level`, `code` lạ → 400 `INVALID_FILTER`; `pageSize` 1–100, mặc định 20.
  - `GET /api/v1/academic-warnings/students/{id}/signals` → `{ term, dataUpdatedAt, watched: boolean, level, signals, forecast, phone? }`; người ngoài danh sách theo dõi: `watched: false`, rỗng.

- [ ] **Step 1: Test (RED):**
  - `selectSignalPage`: mặc định ẩn người chỉ có NOTE; `code: "DEBT_NOT_REGISTERED"` thấy họ; `CHAIN` gồm hai mã; URGENT đứng trước ATTENTION; `counts` không đổi khi đổi `level`.
  - Điện thoại: admin thấy; cố vấn thấy lớp mình, không thấy lớp khác, phân công đã thu hồi thì không; Ban chủ nhiệm Khoa không; chuỗi rỗng không trả khoá.
  - Route: chưa đăng nhập 401; cố vấn nhận đúng các dòng trong phạm vi dù bộ nhớ chứa cả khoa; sinh viên ngoài phạm vi ở đường theo sinh viên → 404; `level=x` → 400.
  - `requiredApiPermission` của hai đường GET → `academic_warning.read`.
- [ ] **Step 2:** FAIL. **Step 3:** Viết, theo mẫu `students/[studentId]/sequence/route.ts` và `interventions/summary/route.ts`. **Step 4:** PASS.

---

### Task 6: Danh sách can thiệp: lý do, mức, cố vấn, sau hè

**Files:**
- Create: `apps/backend/lib/services/class-advisors.ts`
- Modify: `apps/backend/lib/services/intervention-cases.ts` (`InterventionCasesService.list`), `apps/backend/app/api/v1/academic-warnings/interventions/route.ts`
- Test: `apps/backend/tests/intervention-cases.test.ts`, `apps/backend/tests/intervention-api.test.ts`

**Interfaces:**
- Consumes: `loadStudentPhones`, `canViewStudentPhones` (Task 5).
- Produces:
  - `loadClassAdvisorNames(classIds: string[]): Promise<Map<string, string>>` — phân công `active`, chưa thu hồi, mới nhất; tài khoản chưa xoá.
  - Mỗi dòng của `list()` thêm `reasons: string[]`, `advisorName: string | null`, `afterSummer: string | null`.
  - Route danh sách thêm `canViewPhone` và `phone?`. Số điện thoại chỉ gắn ở route, không ở `list()`.

Quy tắc: `reasons` là `title` của lý do thuộc kết quả mới nhất có `isThresholdBreached` hoặc `isNearThreshold`, theo mức nghiêm trọng giảm dần rồi `reasonCode`, không lặp. `view=current` xếp `HIGH_RISK`, `VERIFY_REQUIRED`, `MONITORING`, còn lại, rồi `compareStudentOrder`, trước khi cắt trang; kiểu xem khác giữ thứ tự cũ. `afterSummer` = `Sau hè: GPA tích lũy 1,52 → 1,71` khi tổng kết kỳ hè liền sau kỳ xét có GPA tích lũy hệ 4 cao hơn kỳ xét; thiếu số thì `null`.

- [ ] **Step 1: Test (RED):** ba hồ sơ ba mức, `pageSize: 2` → trang 1 là Đỏ rồi cần xác minh; lý do không chạm, không gần ngưỡng bị loại; lớp không phân công → `advisorName: null`; `afterSummer` có khi tăng, `null` khi giảm hoặc không học hè; route với Ban chủ nhiệm Khoa không có khoá `phone`.
- [ ] **Step 2:** FAIL. **Step 3:** Chỉ nạp lý do, cố vấn, tổng kết cho các dòng của trang. **Step 4:** PASS hai tệp.

---

### Task 7: Đóng hàng loạt và lớp chưa có cố vấn

**Files:**
- Create: `apps/backend/app/api/v1/academic-warnings/interventions/close/route.ts`
- Modify: `apps/backend/lib/services/intervention-cases.ts`, `apps/backend/lib/services/class-advisors.ts`, `apps/backend/lib/auth/api-permissions.ts`
- Test: `apps/backend/tests/intervention-cases.test.ts`, `apps/backend/tests/intervention-api.test.ts`

**Interfaces:**
- Produces:
  - `InterventionCasesService.closeBackToNormal(caseIds: string[], actor: Actor): Promise<{ closed: string[]; skipped: Array<{ caseId: string; reason: string }> }>`
  - `POST /api/v1/academic-warnings/interventions/close` `{ caseIds }` (1–200 UUID, sai → 400 `INVALID_REQUEST`); quyền `academic_warning.action.update`.
  - `loadClassesWithoutAdvisor(actor: Actor): Promise<Array<{ classCode: string; studentCount: number }>>`; `summary()` thêm `classesWithoutAdvisor` cho quản trị và Ban chủ nhiệm Khoa, không cho cố vấn lớp.

- [ ] **Step 1: Test (RED):**
  - hồ sơ về bình thường → đóng, có sự kiện `CASE_RESOLVED`; hồ sơ `HIGH_RISK` đang `IN_PROGRESS` trong cùng lượt → `skipped` với `Sinh viên còn cảnh báo hoặc hồ sơ đã hoàn tất.`, trạng thái không đổi.
  - hồ sơ đổi mức giữa lúc kiểm và lúc ghi (`updateMany` trả 0) → `skipped` với câu "vừa được người khác thay đổi".
  - cố vấn gửi hồ sơ lớp khác → `skipped`; id lặp chỉ xử lý một lần; lỗi không phải `ApiError` thì ném ra.
  - quyền của đường POST là `academic_warning.action.update`; 201 id → 400.
  - lớp có phân công đã thu hồi vẫn nằm trong danh sách chưa có cố vấn.
- [ ] **Step 2:** FAIL. **Step 3:** Với mỗi id: kiểm quyền và `isBackToNormal` rồi mới gọi `transitionStatus(id, "RESOLVED", actor)`. Thêm luật quyền trong khối `/interventions/`. **Step 4:** PASS.

---

### Task 8: Giao diện tín hiệu sớm

**Files:**
- Create: `apps/frontend/lib/term-signals.ts`, `apps/frontend/components/warnings/EarlySignals.tsx`, `apps/frontend/components/warnings/StudentTermSignalsCard.tsx`
- Modify: `apps/frontend/app/(dashboard)/reports/page.tsx` (thẻ mới), `apps/frontend/app/(dashboard)/students/[id]/page.tsx` (dưới thẻ chuỗi cảnh báo)
- Test: `apps/frontend/tests/term-signals.test.ts`

**Interfaces:**
- Consumes: hai API của Task 5; `formatSyncTime`.
- Produces: `SIGNAL_LEVEL_LABELS` (`Khẩn`, `Cần chú ý`, `Lưu ý`); `SIGNAL_FILTERS: Array<{ value: string; label: string }>`; `signalsPath(filters): string` (bỏ tham số rỗng); `signalFreshness(dataUpdatedAt: string | null): string`; `forecastLines(forecast): string[]`.

Giao diện: thẻ "Tín hiệu sớm" (`?tab=signals`) trên trang Cảnh báo; bộ lọc Mức (mặc định "Khẩn và cần chú ý"), Loại tín hiệu kèm số (có "Chuỗi cảnh báo"), Lớp (ẩn khi cố vấn chỉ có một lớp), tìm kiếm; cột Sinh viên (dẫn sang hồ sơ), Lớp, Mức, Tín hiệu, Số điện thoại (chỉ khi `canViewPhone`); phân trang. Thẻ này không phụ thuộc ô chọn học kỳ: ghi tên kỳ đang học. Hồ sơ sinh viên: thẻ "Tín hiệu trong kỳ {kỳ}" với danh sách, câu dự báo, số điện thoại; `watched: false` thì ẩn thẻ.

- [ ] **Step 1: Test (RED):** `signalsPath({ level: "", code: "CHAIN", page: 1 })` chứa `code=CHAIN`, không chứa `level=`; `signalFreshness(null)` = `Chưa cập nhật dữ liệu lần nào`; có giờ thì bắt đầu `Theo dữ liệu cập nhật lúc `; `forecastLines({ registeredCredits: 17, failHalfFrom: 9, debtCredits: 18, debtOver24From: 7 })` = `["Không đạt từ 9 tín chỉ trong kỳ này thì quá 50% khối lượng đăng ký (17 tín chỉ).", "Không đạt thêm 7 tín chỉ thì nợ trên 24 tín chỉ."]`; cả hai `null` → `[]`.
- [ ] **Step 2:** FAIL. **Step 3:** Viết thư viện, hai thành phần (tải và "Thử lại" theo `StudentWarningSequenceCard`; câu lỗi `Chưa tải được tín hiệu.`; rỗng `Không có tín hiệu theo bộ lọc này.`) và gắn vào hai trang. **Step 4:** PASS.

---

### Task 9: Giao diện danh sách can thiệp theo vai

**Files:**
- Create: `apps/frontend/lib/intervention-queue.ts`
- Modify: `apps/frontend/app/(dashboard)/reports/page.tsx` (thẻ "Cần can thiệp"), `apps/frontend/app/(dashboard)/rbac/page.tsx` (đọc `?tab=users|roles|advisors` khi mở)
- Test: `apps/frontend/tests/intervention-queue.test.ts`

**Interfaces:**
- Consumes: các trường mới của Task 6, 7.
- Produces: `advisorText(name: string | null): string`; `closeResultText(result: { closed: string[]; skipped: Array<{ reason: string }> }): string`; `advisorGapText(classes: Array<{ classCode: string; studentCount: number }>): string | null`.

Giao diện: cột "Lý do" sau "Mức cảnh báo" (kèm `afterSummer`); thay cột "Phạm vi phụ trách" bằng "Cố vấn"; cột "Số điện thoại" khi `canViewPhone`. Kiểu xem "Chờ đóng": ô chọn từng dòng và cả trang, nút "Đóng {n} hồ sơ", hỏi xác nhận trước, hiện kết quả rồi tải lại; chỉ hiện cho quản trị và cố vấn có quyền cập nhật. Dải nhắc phía trên danh sách khi còn lớp chưa có cố vấn, liên kết "Phân công" (`/rbac?tab=advisors`) chỉ cho người vào được trang đó.

- [ ] **Step 1: Test (RED):** `advisorText(null)` = `Chưa phân công`; `closeResultText({ closed: ["a","b"], skipped: [] })` = `Đã đóng 2 hồ sơ.`; có một dòng bỏ qua → `Đã đóng 2 hồ sơ. Bỏ qua 1: <lý do>`; `advisorGapText([])` = `null`; hai lớp 10 và 5 → `2 lớp chưa có cố vấn (15 sinh viên): A, B.`
- [ ] **Step 2:** FAIL. **Step 3:** Viết thư viện và sửa hai trang. **Step 4:** PASS.

---

### Task 10: Kiểm trên bản sao và viết kết quả

**Files:**
- Create: `docs/reports/KET_QUA_SUA_DOT_D_2026-11-28.md`
- Modify: `docs/superpowers/plans/2026-11-27-sua-phan-con-lai.md` (dòng tiến độ)
- Create (không commit): script kiểm trong `.codex-qa/qa-20261126/`

- [ ] **Step 1:** Ở gốc: `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`. Đạt khi không test trượt, không lỗi lint mới; hoàn nguyên `next-env.d.ts`.
- [ ] **Step 2:** Chạy lại `plan-d-snapshot.js`, so với `baseline-d`. Đạt khi mọi số giống hệt (trừ số lẻ cuối của đường xu hướng GPA đã biết).
- [ ] **Step 3:** Đối chiếu `codeCounts` (quản trị) với truy vấn SQL chỉ đọc viết riêng, không gọi mã của hệ thống. Mốc đo ngày 28/11; mọi chênh lệch phải giải thích bằng một quy tắc trong kế hoạch:

| Tín hiệu | Mốc |
|---|---|
| Chưa đăng ký (một hoặc hai kỳ) / trong đó hai kỳ | 77 / 30 |
| Dưới 15 / trên 25 tín chỉ (không tính khóa ở kỳ cuối) | 18 / 3 |
| Rèn luyện yếu, kém hai kỳ liền | 40 |
| Chuỗi: nguy cơ buộc thôi học / chuỗi 2 | 18 / 27 |
| Còn nợ chưa đăng ký lại (kể cả người chưa đăng ký), mốc nợ hết kỳ hè | 273 |
| Nợ từ 13 tín chỉ, mốc nợ hết kỳ hè | 144 |
| Nghỉ quá hạn | 0 (một đợt nghỉ chưa trở lại còn trong hạn) |
| Nguy cơ cao ở HK02, có học hè và GPA tích lũy tăng | đo bằng SQL khi kiểm |

  Hai dòng nợ chỉ tính lại được bằng chính bộ tính nợ; với chúng, so thêm năm hồ sơ với màn hình Tiến độ.
- [ ] **Step 4:** Đo thời gian `/signals` lượt đầu và lượt lặp; ghi vào kết quả, báo nếu lượt đầu quá 8 giây hoặc lượt lặp quá 1 giây.
- [ ] **Step 5:** Quyền: quản trị thấy số điện thoại; cố vấn chỉ thấy lớp mình; Ban chủ nhiệm Khoa không thấy số, đóng hàng loạt bị bỏ qua từng hồ sơ; chưa đăng nhập 401. Thử đóng vài hồ sơ chờ đóng trên bản sao.
- [ ] **Step 6:** Giao diện ở 1440 và 375 px (quản trị, cố vấn, Ban chủ nhiệm Khoa): thẻ "Tín hiệu sớm", thẻ ở hồ sơ, danh sách can thiệp, "Chờ đóng", dải nhắc, tải lỗi; không lỗi console, không tràn ngang.
- [ ] **Step 7:** Viết kết quả (chỉ số đếm; ghi rõ phần chưa kiểm), cập nhật dòng tiến độ, dọn bản sao và máy chủ kiểm.
