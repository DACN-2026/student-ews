import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CaseReasons, TermSection } from "../components/warnings/WarningCaseReasons";
import { profileTermLines } from "../lib/warning-sequence";
import { unsaidSignals } from "../lib/term-signals";
import type { ProfileWarningReason } from "../lib/student-warning-view";

const read = (file: string) => fs.readFileSync(file, "utf8");
const workspace = () => read("components/warnings/StudentWarningWorkspace.tsx");

const sequence = (official: number, provisional = 0) => ({
  sequence: { official, provisional, level: official + provisional, threshold: 2 as const, status: "NONE" as const, endTermOutcome: null },
  lastIssuedTermLabel: "HK01 2025-2026", evaluatedTermLabel: "HK02 2025-2026", insufficientTermLabels: [], appealedTermLabels: [],
});
const debt: ProfileWarningReason = { reasonCode: "QD600_ACCUMULATED_DEBT_CREDITS", severity: "high", title: "Nợ tín chỉ tích lũy 29 tín chỉ",
  details: { ruleCode: "QD600_ACCUMULATED_DEBT_CREDITS", observedValue: 29, thresholdValue: 24, sourceType: "REGULATORY" } };

test("the term lines state a warning chain once", () => {
  const dismissal = { code: "CHAIN_DISMISSAL", level: "URGENT" as const, text: "2 lần liên tiếp — cần xét thôi học" };
  assert.deepEqual(profileTermLines([dismissal], sequence(2), false), [dismissal]);
  // A chain the term signals do not mention is still listed.
  assert.deepEqual(profileTermLines([], sequence(1), false), [{ code: "CHAIN_HISTORY", level: "NOTE", text: "Chuỗi cảnh báo: 1 lần theo quyết định" }]);
  assert.equal(profileTermLines([], sequence(1), true)[0].text, "Lưu để tra cứu: 1 lần theo quyết định");
  assert.deepEqual(profileTermLines([], sequence(0), false), []);
  assert.deepEqual(profileTermLines([], null, false), []);
});

test("a reason without a support case still states its figure and basis, and waits for nothing", () => {
  const html = renderToStaticMarkup(createElement(CaseReasons, { studentId: "s", termLabel: "HK02 2025-2026", reasons: [debt] }));
  assert.match(html, /29 TC/);
  assert.match(html, /ngưỡng &gt; 24 tín chỉ/);
  assert.match(html, /Căn cứ: Điều 18 – Quyết định 600/);
  assert.doesNotMatch(html, /Đang tải bằng chứng|bấm vào dòng để đối chiếu/);
});

test("the reasons section can say why there is nothing to list", () => {
  const html = renderToStaticMarkup(createElement(CaseReasons, { studentId: "s", termLabel: "", reasons: [], empty: "Chưa đủ dữ liệu để đánh giá." }));
  assert.match(html, /Chưa đủ dữ liệu để đánh giá\./);
});

test("this term shows the forecast even with no signal", () => {
  const html = renderToStaticMarkup(createElement(TermSection, { studentId: "s", label: "HK01 2026-2027", signals: [], notes: ["Không đạt thêm 7 tín chỉ thì nợ trên 24 tín chỉ."] }));
  assert.match(html, /Kỳ này \(HK01 2026-2027\)/);
  assert.match(html, /Không đạt thêm 7 tín chỉ/);
  assert.equal(renderToStaticMarkup(createElement(TermSection, { studentId: "s", signals: [] })), "");
});

test("the profile tab reads like the student panel: contact, the follow-up log, why, this term, then the records", () => {
  const source = workspace();
  const at = (text: string) => { const index = source.indexOf(text); assert.ok(index >= 0, text); return index; };
  // Calling the student comes first; what was written before sits under it.
  assert.ok(at("<ContactButton") < at("<SupportLog"));
  assert.ok(at("<SupportLog") < at("<CaseReasons"));
  assert.doesNotMatch(source, /Việc cần làm|warningSupportSuggestions/);
  // The last use is the one in the page itself; the first only covers a result that failed to load.
  const thisTerm = source.lastIndexOf("{termSection}");
  assert.ok(at("<CaseReasons") < thisTerm);
  assert.ok(thisTerm < at("Lịch sử đánh giá theo học kỳ"));
  assert.ok(at("Lịch sử đánh giá theo học kỳ") < at("Phần chưa đánh giá được"));
  assert.doesNotMatch(source, /Đối chiếu học vụ|Dữ liệu và xác minh|Vì sao sinh viên|WarningCreditOverview|WarningTermGpaCard/);
});

test("the profile tab shows the phone number as text beside the contact button", () => {
  assert.match(workspace(), /\/signals`/);
  assert.match(workspace(), /Số điện thoại/);
  assert.doesNotMatch(workspace(), /tel:|zalo\.me/i);
  // The button follows the number on one row; pushed to the far edge it read as belonging to nothing.
  const row = /\{needsContact && <div className="([^"]*)">\s*\{phone &&/.exec(workspace());
  assert.ok(row, "the number opens the contact row");
  assert.doesNotMatch(row[1], /justify-between/);
  // Beside the number it takes the width of its words; only the table column keeps it fixed.
  assert.match(workspace(), /<ContactButton fit /);
  // Whoever reads the record is the advisor or above, so the tab does not name the advisor.
  assert.doesNotMatch(workspace(), /Cố vấn học tập|advisorName/);
});

test("a debt line that only repeats a listed reason is left out", () => {
  const line = (text: string) => ({ code: "DEBT_NEAR_LIMIT", level: "NOTE" as const, text });
  const listed = [{ ...debt, details: { ...debt.details, observedValue: 36 } }];
  assert.deepEqual(unsaidSignals([line("Đang nợ 36 tín chỉ, đã trên 24")], listed), []);
  // A different figure, or one that says what comes next, stays.
  assert.equal(unsaidSignals([line("Đang nợ 39 tín chỉ, đã trên 24")], listed)?.length, 1);
  assert.equal(unsaidSignals([line("Đang nợ 36 tín chỉ; không đạt thêm 2 tín chỉ thì nợ trên 24")], listed)?.length, 1);
  assert.equal(unsaidSignals([line("Đang nợ 36 tín chỉ, đã trên 24")], [])?.length, 1);
  assert.equal(unsaidSignals(undefined, listed), undefined);
  assert.match(workspace(), /unsaidSignals\(signals, reasons\)/);
  assert.match(read("components/warnings/WarningQueueTab.tsx"), /signals=\{unsaidSignals\(item\?\.thisTerm, reasons\)\}/);
});

test("a paused or departed student has no term to follow and nothing to mark", () => {
  const html = renderToStaticMarkup(createElement(TermSection, { studentId: "s", title: "Chuỗi cảnh báo", label: "HK01 2026-2027",
    signals: [{ code: "CHAIN_HISTORY", level: "NOTE", text: "Lưu để tra cứu: 1 lần theo quyết định" }] }));
  assert.match(html, />Chuỗi cảnh báo<\/h3>/);
  assert.doesNotMatch(html, /Kỳ này|HK01/);
  assert.match(workspace(), /title=\{frozen \? "Chuỗi cảnh báo" : undefined\}/);
  assert.match(workspace(), /"rời lớp" : "tạm dừng"/);
  assert.match(workspace(), /const needsContact = frozen \? Boolean\(current\?\.contactedAt\)/);
});

test("the two cards above the old tab are gone", () => {
  assert.doesNotMatch(read("app/(dashboard)/students/[id]/page.tsx"), /StudentTermSignalsCard|StudentWarningSequenceCard|termSummaryCards/);
  for (const file of ["StudentTermSignalsCard", "StudentWarningSequenceCard", "WarningTermGpaCard"]) {
    assert.equal(fs.existsSync(`components/warnings/${file}.tsx`), false, file);
  }
});
