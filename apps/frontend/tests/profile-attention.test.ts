import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { actionPanel, contactState } from "../lib/profile-attention";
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
const quietStudent = { sequence: sequence("NONE", 0), signals: signals(), warning: { state: "NORMAL", failed: false },
  frozen: null, openCase: false, caseFailed: false };

test("only what cannot wait is named, and the chain is not named twice", () => {
  const panel = actionPanel({ ...quietStudent, sequence: sequence("DISMISSAL_RISK", 2, ["HK02 2025-2026"]), warning: { state: "HIGH_RISK", failed: false },
    signals: signals(
      signal("CHAIN_DISMISSAL", "URGENT", "Chuỗi cảnh báo: 2 lần theo quyết định"),
      signal("NO_REGISTRATION_TWO_TERMS", "URGENT", "Chưa ghi nhận đăng ký hai học kỳ chính liền: HK02 2025-2026, HK01 2026-2027 — cần xác minh"),
      signal("DEBT_NEAR_LIMIT", "NOTE", "Đang nợ 19 tín chỉ")) });
  assert.deepEqual(panel.urgent, ["Cần xét thôi học (chưa phải quyết định thôi học)", "Chưa ghi nhận đăng ký hai học kỳ chính liền"]);
  assert.equal(panel.quiet, null);
});

test("anything to follow up, urgent or not, is never called quiet", () => {
  const note = actionPanel({ ...quietStudent, signals: signals(signal("UNDER_MIN", "NOTE", "Đăng ký 12 tín chỉ, dưới mức tối thiểu 15")) });
  const risk = actionPanel({ ...quietStudent, warning: { state: "MONITORING", failed: false } });
  for (const panel of [note, risk]) assert.deepEqual([panel.urgent, panel.quiet], [[], null]);
});

test("a quiet student gets one calm line", () => {
  const panel = actionPanel(quietStudent);
  assert.deepEqual(panel.urgent, []);
  assert.deepEqual(panel.quiet, { tone: "ok", text: "Không có việc cần xử lý." });
  assert.equal(actionPanel({ ...quietStudent, warning: { state: "PARTIAL_NO_RISK", failed: false } }).quiet?.tone, "ok");
});

test("what is unknown is never worded as nothing to do", () => {
  const quiet = (change: Partial<Parameters<typeof actionPanel>[0]>) => actionPanel({ ...quietStudent, ...change }).quiet;
  assert.deepEqual(quiet({ signals: null }), { tone: "neutral", text: "Chưa kết luận được vì còn phần chưa tải được." });
  assert.deepEqual(actionPanel({ ...quietStudent, signals: null, sequence: null, warning: { state: null, failed: true }, caseFailed: true }).failed,
    ["chuỗi cảnh báo", "tín hiệu trong kỳ", "kết quả đánh giá", "tình trạng liên hệ"]);
  assert.deepEqual(quiet({ warning: { state: "INSUFFICIENT_DATA", failed: false } }), { tone: "neutral", text: "Chưa thấy việc cần xử lý, nhưng kết quả đánh giá chưa đủ dữ liệu." });
  assert.deepEqual(quiet({ sequence: sequence("NONE", 0, ["HK02 2025-2026"]) }), { tone: "neutral", text: "Chưa thấy việc cần xử lý. Chuỗi cảnh báo: chưa đủ căn cứ." });
  assert.deepEqual(quiet({ openCase: true }), { tone: "neutral", text: "Không có cảnh báo hay tín hiệu mới. Sinh viên vẫn nằm trong danh sách cần liên hệ." });
  assert.equal(quiet({ caseFailed: true })?.tone, "neutral");
});

test("while the sources load, nothing is concluded", () => {
  const panel = actionPanel({ ...quietStudent, sequence: undefined });
  assert.equal(panel.loading, true);
  assert.equal(panel.quiet, null);
  assert.equal(actionPanel({ ...quietStudent, warning: { state: null, failed: false, loading: true } }).loading, true);
});

test("a paused or departed record raises nothing new", () => {
  const frozen = { ...quietStudent, frozen: "SUSPENDED" as const, sequence: sequence("DISMISSAL_RISK"), warning: { state: "HIGH_RISK", failed: false } };
  assert.deepEqual(actionPanel(frozen).urgent, []);
  assert.deepEqual(actionPanel(frozen).quiet, { tone: "neutral", text: "Đang nghỉ học tạm thời nên không theo dõi việc mới." });
  assert.deepEqual(actionPanel({ ...frozen, frozen: "LEFT" }).quiet, { tone: "neutral", text: "Đã rời lớp nên không theo dõi tiếp." });
  assert.deepEqual(actionPanel({ ...frozen, signals: signals(signal("LEAVE_EXPIRED", "URGENT", "Hết hạn nghỉ sau HK02 2025-2026")) }).urgent, ["Hết hạn nghỉ sau HK02 2025-2026"]);
});

test("the contact line says whether the student has been contacted", () => {
  assert.equal(contactState({ interventionStatus: "OPEN" }).text, "Chưa liên hệ");
  assert.equal(contactState({ interventionStatus: "OPEN", contactedAt: "2026-12-06T03:00:00.000Z", contactedByName: "Cô Lan" }).text, "Đã liên hệ 06/12 · Cô Lan");
  assert.equal(contactState({ interventionStatus: "RESOLVED" }).text, "Hồ sơ đã hoàn tất");
});

test("the warning summary sits above the chart", () => {
  const page = readFileSync("app/(dashboard)/students/[id]/page.tsx", "utf8");
  assert.ok(page.indexOf("<NeedsActionPanel") < page.indexOf("Diễn biến Điểm trung bình"));
  assert.doesNotMatch(page, /sideBySide|xl:grid-cols-5/);
});
