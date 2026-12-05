import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { actionPanel, isOneLine, supportLine, type ActionPanel } from "../lib/profile-attention";
import { nextTab, parseProfileTab, profileTabs } from "../lib/student-profile";

test("every profile tab can be opened from the address", () => {
  assert.equal(parseProfileTab("grades"), "grades");
  assert.equal(parseProfileTab("warnings"), "warnings");
  assert.equal(parseProfileTab("nonsense"), "overview");
  assert.equal(parseProfileTab(null), "overview");
});

test("arrow keys walk the tab list and wrap around", () => {
  const ids = ["overview", "conduct", "grades"] as const;
  assert.equal(nextTab([...ids], "overview", "ArrowRight"), "conduct");
  assert.equal(nextTab([...ids], "overview", "ArrowLeft"), "grades");
  assert.equal(nextTab([...ids], "conduct", "End"), "grades");
  assert.equal(nextTab([...ids], "grades", "Home"), "overview");
  assert.equal(nextTab([...ids], "grades", "Enter"), null);
});

test("the warning tab keeps its place when the fee tab arrives late", () => {
  const ids = (feeCount: number) => profileTabs({ can: () => true, feeCount, feeFailed: false, activeTab: "overview", warningFlag: false }).map(tab => tab.id);
  assert.deepEqual(ids(1), [...ids(0), "fee_policies"]);
});

const sequence = (status: "NONE" | "ATTENTION" | "DISMISSAL_RISK", official = 2, insufficientTermLabels: string[] = []) => ({
  sequence: { official, provisional: 0, level: official, threshold: 2 as const, status, endTermOutcome: null },
  lastIssuedTermLabel: "HK01 2025-2026", evaluatedTermLabel: "HK02 2025-2026", insufficientTermLabels, appealedTermLabels: [] });
const signal = (code: string, level: "URGENT" | "ATTENTION" | "NOTE", text = code) => ({ code, level, text });
const signals = (...list: ReturnType<typeof signal>[]) => ({ watched: true, signals: list, level: null, term: null, dataUpdatedAt: null, forecast: null });
const quietStudent = { sequence: sequence("NONE", 0), signals: signals(), warning: { state: "NORMAL", reasons: [] as string[], failed: false },
  frozen: null, openCase: false, caseFailed: false };

test("each thing to act on is one row, and the chain is not listed twice", () => {
  const panel = actionPanel({ ...quietStudent, sequence: sequence("DISMISSAL_RISK", 2, ["HK02 2025-2026"]), warning: { state: "HIGH_RISK", reasons: ["Nợ tín chỉ"], failed: false },
    signals: signals(
      signal("CHAIN_DISMISSAL", "URGENT", "Chuỗi cảnh báo: 2 lần theo quyết định"),
      signal("NO_REGISTRATION_TWO_TERMS", "URGENT", "Chưa ghi nhận đăng ký hai học kỳ chính liền: HK02 2025-2026, HK01 2026-2027 — cần xác minh"),
      signal("DEBT_NOT_REGISTERED", "NOTE", "Chưa đăng ký lại 6 học phần còn nợ: Toán rời rạc (20TN1202) và 5 học phần khác"),
      signal("DEBT_NEAR_LIMIT", "NOTE", "Đang nợ 19 tín chỉ")) });
  assert.deepEqual(panel.rows.map(row => [row.key, row.tone, row.title, row.detail]), [
    ["chain", "red", "Thuộc diện buộc thôi học, cần xét", "Chuỗi cảnh báo: 2 lần theo quyết định. HK02 2025-2026: chưa đủ căn cứ."],
    ["NO_REGISTRATION_TWO_TERMS", "red", "Chưa ghi nhận đăng ký hai học kỳ chính liền", "HK02 2025-2026, HK01 2026-2027 — cần xác minh"],
    ["debt", "slate", "Đang nợ 19 tín chỉ", "Chưa đăng ký lại 6 học phần còn nợ: Toán rời rạc (20TN1202) và 5 học phần khác"],
  ]);
  assert.deepEqual(panel.rows[0].evidence, ["Mốc đang áp dụng: từ 2 học kỳ liên tiếp (TB 1270).", "Quyết định gần nhất tính đến HK01 2025-2026."]);
  assert.equal(panel.quiet, null);
});

test("a signal with no second half is a title alone", () => {
  const panel = actionPanel({ ...quietStudent, signals: signals(signal("UNDER_MIN", "NOTE", "Đăng ký 12 tín chỉ, dưới mức tối thiểu 15")) });
  assert.deepEqual(panel.rows, [{ key: "UNDER_MIN", tone: "slate", title: "Đăng ký 12 tín chỉ, dưới mức tối thiểu 15", detail: "" }]);
});

test("a stored risk that no row explains is a row of its own", () => {
  const panel = actionPanel({ ...quietStudent, warning: { state: "HIGH_RISK", reasons: ["GPA học kỳ thấp", "GPA học kỳ thấp", "Vắng thi"], failed: false } });
  assert.deepEqual(panel.rows, [{ key: "evaluation", tone: "red", title: "Nguy cơ cao", detail: "GPA học kỳ thấp; Vắng thi" }]);
  assert.equal(actionPanel({ ...quietStudent, warning: { state: "MONITORING", reasons: [], failed: false } }).rows[0].tone, "amber");
});

test("a quiet student gets one calm line", () => {
  const panel = actionPanel(quietStudent);
  assert.deepEqual(panel.rows, []);
  assert.deepEqual(panel.quiet, { tone: "ok", text: "Không có việc cần xử lý." });
  assert.equal(actionPanel({ ...quietStudent, warning: { state: "PARTIAL_NO_RISK", reasons: [], failed: false } }).quiet?.tone, "ok");
});

test("what is unknown is never worded as nothing to do", () => {
  const quiet = (change: Partial<Parameters<typeof actionPanel>[0]>) => actionPanel({ ...quietStudent, ...change }).quiet;
  assert.deepEqual(quiet({ signals: null }), { tone: "neutral", text: "Chưa kết luận được vì còn phần chưa tải được." });
  assert.deepEqual(actionPanel({ ...quietStudent, signals: null, sequence: null, warning: { state: null, reasons: [], failed: true }, caseFailed: true }).failed,
    ["chuỗi cảnh báo", "tín hiệu trong kỳ", "kết quả đánh giá", "hồ sơ hỗ trợ"]);
  assert.deepEqual(quiet({ warning: { state: "INSUFFICIENT_DATA", reasons: [], failed: false } }), { tone: "neutral", text: "Chưa thấy việc cần xử lý, nhưng kết quả đánh giá chưa đủ dữ liệu." });
  assert.deepEqual(quiet({ sequence: sequence("NONE", 0, ["HK02 2025-2026"]) }), { tone: "neutral", text: "Chưa thấy việc cần xử lý. Chuỗi cảnh báo: chưa đủ căn cứ." });
  assert.deepEqual(quiet({ openCase: true }), { tone: "neutral", text: "Không có cảnh báo hay tín hiệu mới. Hồ sơ hỗ trợ vẫn đang mở." });
  assert.equal(quiet({ caseFailed: true })?.tone, "neutral");
});

test("while the sources load, nothing is concluded", () => {
  const panel = actionPanel({ ...quietStudent, sequence: undefined });
  assert.equal(panel.loading, true);
  assert.equal(panel.quiet, null);
  assert.equal(actionPanel({ ...quietStudent, warning: { state: null, reasons: [], failed: false, loading: true } }).loading, true);
});

test("a paused or departed record raises nothing new", () => {
  const frozen = { ...quietStudent, frozen: "SUSPENDED" as const, sequence: sequence("DISMISSAL_RISK"), warning: { state: "HIGH_RISK", reasons: ["Vắng thi"], failed: false } };
  assert.deepEqual(actionPanel(frozen).rows, []);
  assert.deepEqual(actionPanel(frozen).quiet, { tone: "neutral", text: "Đang nghỉ học tạm thời nên không theo dõi việc mới." });
  assert.deepEqual(actionPanel({ ...frozen, frozen: "LEFT" }).quiet, { tone: "neutral", text: "Đã rời lớp nên không theo dõi tiếp." });
  assert.deepEqual(actionPanel({ ...frozen, signals: signals(signal("LEAVE_EXPIRED", "URGENT", "Hết hạn nghỉ sau HK02 2025-2026")) }).rows.map(row => row.key), ["LEAVE_EXPIRED"]);
});

test("the support line says where the follow-up stands", () => {
  assert.deepEqual(supportLine({ interventionStatus: "OPEN", nextFollowUpAt: "2026-10-15T04:52:00.000Z", overdue: true }),
    { text: "Chưa xử lý, quá hạn theo dõi từ 15/10/2026", overdue: true });
  assert.equal(supportLine({ interventionStatus: "IN_PROGRESS", nextFollowUpAt: "2026-12-20T04:00:00.000Z", overdue: false }).text, "Đang xử lý, hẹn theo dõi 20/12/2026");
  assert.equal(supportLine({ interventionStatus: "OPEN", nextFollowUpAt: null }).text, "Chưa xử lý, chưa đặt lịch theo dõi");
  assert.equal(supportLine({ interventionStatus: "RESOLVED", nextFollowUpAt: null }).text, "Hồ sơ hỗ trợ đã hoàn tất");
});

test("the panel shares a row with the chart only when it is a card of its own", () => {
  const quiet: ActionPanel = { loading: false, failed: [], rows: [], quiet: { tone: "ok", text: "Không có việc cần xử lý." } };
  assert.equal(isOneLine(quiet, false), true);
  assert.equal(isOneLine(quiet, true), false);
  assert.equal(isOneLine({ ...quiet, loading: true }, false), false);
  assert.equal(isOneLine({ ...quiet, failed: ["tín hiệu học kỳ"] }, false), false);
  assert.equal(isOneLine({ ...quiet, rows: [{ key: "debt", tone: "slate", title: "Đang nợ 4 tín chỉ", detail: "" }] }, false), false);
  const page = readFileSync("app/(dashboard)/students/[id]/page.tsx", "utf8");
  assert.match(page, /const sideBySide = canReadWarnings && !isOneLine\(needsAction, Boolean\(support\?\.open\)\);/);
  assert.match(page, /sideBySide \? "grid grid-cols-1 gap-6 xl:grid-cols-5" : "space-y-6"/);
});
