import assert from "node:assert/strict";
import test from "node:test";
import { warningPeriodView, warningsExportable } from "../lib/assessment-period-view";
import type { TermOption } from "../lib/term-choice";

const anchor = { academicTermId: "b", academicYear: "2025-2026", termCode: "HK02", label: "HK02 2025-2026" };
const option = (id: string, academicYear: string, termCode: string, extra: Partial<TermOption> = {}): TermOption =>
  ({ id, academicYear, termCode, isSummer: false, isCurrent: false, anchor: null, ...extra });
const options = [option("a", "2026-2027", "HK01", { isCurrent: true }), option("b", "2025-2026", "HK02"),
  option("c", "2025-2026", "HK01"), option("d", "2025-2026", "HK03", { isSummer: true, anchor })];

test("warnings are not assessed in summer, and an unassessed term is not zero warnings", () => {
  assert.deepEqual(warningPeriodView(options[3], null), { kind: "SUMMER", anchor });
  assert.deepEqual(warningPeriodView(options[0], 0), { kind: "UNEVALUATED", message: "Chưa đánh giá" });
  assert.deepEqual(warningPeriodView(options[0], null), { kind: "RESULTS" });
  assert.deepEqual(warningPeriodView(options[1], 622), { kind: "RESULTS" });
  assert.deepEqual(warningPeriodView(null, 0), { kind: "RESULTS" });
});

test("no file is offered for a term without warning results, which would read as zero warnings", () => {
  assert.equal(warningsExportable(warningPeriodView(options[0], 0)), false);
  assert.equal(warningsExportable(warningPeriodView(options[3], null)), false);
  assert.equal(warningsExportable(warningPeriodView(options[1], 622)), true);
});
