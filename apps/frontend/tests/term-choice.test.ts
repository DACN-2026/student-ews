import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { canLoadPage, formatTermParam, parseTermParam, progressPeriodLabel, resolveTermChoice, termTitle, withTerm, type TermOption } from "../lib/term-choice";
import TermSelect from "../components/TermSelect";

const option = (id: string, academicYear: string, termCode: string, extra: Partial<TermOption> = {}): TermOption =>
  ({ id, academicYear, termCode, isSummer: termCode === "HK03", isCurrent: false, anchor: null, ...extra });
const options = [option("a", "2026-2027", "HK01", { isCurrent: true }), option("b", "2025-2026", "HK02"), option("c", "2025-2026", "HK01"), option("d", "2025-2026", "HK03")];

test("a term parameter round-trips", () => {
  assert.equal(formatTermParam(options[1]), "2025-2026-HK02");
  assert.deepEqual(parseTermParam("2025-2026-HK02"), { academicYear: "2025-2026", termCode: "HK02" });
  for (const bad of ["abc", "2025-2026-HK04", "", null]) assert.equal(parseTermParam(bad), null);
  assert.equal(resolveTermChoice("2025-2026-HK02", options), options[1]);
  assert.equal(termTitle(options[1]), "HK02 2025-2026");
});

test("an unknown or future term falls back to the default", () => {
  assert.equal(resolveTermChoice("2026-2027-HK02", options), null);
  assert.equal(resolveTermChoice("abc", options), null);
  assert.equal(resolveTermChoice(null, options), null);
});

test("a page waits for the term list only when the address names a term", () => {
  assert.equal(canLoadPage(null, "loading"), true);
  assert.equal(canLoadPage("2025-2026-HK02", "loading"), false);
  assert.equal(canLoadPage("2025-2026-HK02", "failed"), false);
  assert.equal(canLoadPage("2025-2026-HK02", "ready"), true);
  assert.equal(canLoadPage("abc", "failed"), true);
});

test("only the four assessment pages carry the term", () => {
  assert.equal(withTerm("/training-progress", "2025-2026-HK02"), "/training-progress?term=2025-2026-HK02");
  for (const page of ["/dashboard", "/graduation-forecast", "/reports"]) assert.match(withTerm(page, "2025-2026-HK02"), /\?term=2025-2026-HK02$/);
  assert.equal(withTerm("/reports?tab=queue", "2025-2026-HK02"), "/reports?tab=queue&term=2025-2026-HK02");
  assert.equal(withTerm("/students", "2025-2026-HK02"), "/students");
  assert.equal(withTerm("/dashboard", ""), "/dashboard");
  assert.equal(withTerm("/dashboard", "abc"), "/dashboard");
});

test("progress names the point it is calculated to", () => {
  assert.equal(progressPeriodLabel(options[1], options), "Tính đến hết HK02 2025-2026");
  assert.equal(progressPeriodLabel(null, options), "Trước HK01 2026-2027 (kỳ đang học)");
  assert.equal(progressPeriodLabel(options[0], options), "Trước HK01 2026-2027 (kỳ đang học)");
  assert.equal(progressPeriodLabel(null, []), "");
});

const render = (state: "loading" | "ready" | "failed", value = "") => renderToStaticMarkup(createElement(TermSelect,
  { id: "term", label: "Học kỳ", options: state === "ready" ? options : [], value, state, onChange: () => {}, onRetry: () => {} }));

test("the selector lists newest first with plain term names", () => {
  const html = render("ready", "2025-2026-HK02");
  assert.match(html, /<option value="">Mới nhất<\/option>/);
  assert.ok(html.indexOf('label="2026–2027"') < html.indexOf('label="2025–2026"'));
  const order = ["Học kỳ 2 · 2025–2026", "Học kỳ 1 · 2025–2026", "Học kỳ hè · 2025–2026"].map(text => html.indexOf(text));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2]);
  assert.match(html, /<option value="2025-2026-HK02" selected="">/);
});

test("a term list that failed to load says so and offers another try", () => {
  const html = render("failed");
  assert.match(html, /Chưa tải được danh sách học kỳ\./);
  assert.match(html, /Thử lại/);
  assert.doesNotMatch(render("ready"), /Thử lại/);
});
