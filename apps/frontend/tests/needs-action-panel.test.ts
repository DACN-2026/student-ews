import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import NeedsActionPanel from "../components/students/NeedsActionPanel";
import { warningCounts, type ActionPanel } from "../lib/profile-attention";

const panel: ActionPanel = { loading: false, failed: [], quiet: null, urgent: ["Có thể bị xét thôi học (chưa phải quyết định thôi học)"] };
const html = (over: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(NeedsActionPanel, {
  panel, evaluationState: "HIGH_RISK", evaluationLabel: "Nguy cơ cao", evaluationTerm: "HK02 2025-2026", previous: false,
  reasonCount: 4, termCount: 4, termLabel: "HK01 2026-2027", support: { text: "Chưa liên hệ", open: true }, canContact: true,
  onOpenWarnings: () => {}, onRetry: () => {}, ...over }));

test("the overview says there is a warning and leads to the tab that handles it", () => {
  const view = html();
  assert.match(view, /Cảnh báo học tập<\/h2>[\s\S]*text-red-700[^>]*>Nguy cơ cao</);
  assert.match(view, /đánh giá HK02 2025-2026/);
  assert.match(view, />Có thể bị xét thôi học \(chưa phải quyết định thôi học\)</);
  assert.match(view, />4 lý do cảnh báo, 4 việc ở HK01 2026-2027\. Chưa liên hệ</);
  assert.match(view, /<button[^>]*>Xem chi tiết và liên hệ<\/button>/);
  // It is not a second copy of the tab: nothing to read through, no number, no way to record a call.
  assert.doesNotMatch(view, /<ul|<details|Số điện thoại|Cố vấn|Đánh dấu|Cần xử lý/);
});

test("without the right to contact, the button only opens the details", () => {
  assert.match(html({ canContact: false, support: null }), /<button[^>]*>Xem chi tiết<\/button>/);
});

test("a student with nothing recorded gets one calm line", () => {
  const view = html({ panel: { loading: false, failed: [], urgent: [], quiet: { tone: "ok", text: "Không có việc cần xử lý." } },
    evaluationState: "NORMAL", evaluationLabel: "Bình thường", reasonCount: 0, termCount: 0, support: null });
  assert.match(view, />Không có việc cần xử lý\.</);
  assert.doesNotMatch(view, /<h2|<button/);
});

test("a departed record keeps its past reasons for reading", () => {
  const view = html({ panel: { loading: false, failed: [], urgent: [], quiet: { tone: "neutral", text: "Đã rời lớp nên không theo dõi tiếp." } },
    previous: true, reasonCount: 2, termCount: 0, support: null, canContact: false });
  assert.match(view, />Đã rời lớp nên không theo dõi tiếp\.</);
  assert.match(view, />2 lý do cảnh báo</);
  assert.match(view, /kết quả trước đó HK02 2025-2026/);
});

const reason = (reasonCode: string, observedValue: number) => ({ reasonCode, title: reasonCode, details: { observedValue } });
const signals = (watched: boolean) => ({ watched, level: null, term: { label: "HK01 2026-2027" }, dataUpdatedAt: null, forecast: null, signals: [
  { code: "CONDUCT_WEAK", level: "ATTENTION" as const, text: "Rèn luyện yếu" }, { code: "DEBT_NEAR_LIMIT", level: "NOTE" as const, text: "Đang nợ 29 tín chỉ" }] });

test("the counts are the lines the warning tab shows", () => {
  const reasons = [reason("QD600_FAILED_CREDIT_RATIO", 100), reason("QD600_TERM_GPA", 0), reason("ACCUMULATED_DEBT_CREDIT_RISK", 29)];
  // Two rules about the term are one line, and a debt line repeating a reason is not listed again.
  assert.deepEqual(warningCounts(reasons as never, signals(true) as never, null, false), { reasonCount: 2, termCount: 1, termLabel: "HK01 2026-2027" });
  assert.equal(warningCounts(reasons as never, signals(false) as never, null, false).termCount, 0);
  assert.equal(warningCounts(reasons as never, signals(true) as never, null, true).termCount, 0);
  assert.equal(warningCounts([], undefined, undefined, false).termCount, 0);
  // The tab adds a line for a past chain; it is counted beside other lines, and alone it is nothing to see to.
  const past = { sequence: { official: 0, provisional: 1, level: 1, threshold: 2, status: "NONE", endTermOutcome: null }, insufficientTermLabels: [], appealedTermLabels: [] };
  assert.equal(warningCounts(reasons as never, signals(true) as never, past as never, false).termCount, 2);
  assert.equal(warningCounts([], { ...signals(true), signals: [] } as never, past as never, false).termCount, 0);
});

test("without a term there is no dangling word after the level", () => {
  assert.doesNotMatch(html({ evaluationLabel: "Chưa đủ dữ liệu", evaluationTerm: null }), />đánh giá</);
});

test("calling and recording the call are left to the warning tab", () => {
  const page = readFileSync("app/(dashboard)/students/[id]/page.tsx", "utf8");
  assert.doesNotMatch(page, /<ContactButton/);
  assert.match(page, /\{\.\.\.warningCounts\(warningReasons, attention\.signals, attention\.sequence, Boolean\(frozen\)\)\}/);
});
