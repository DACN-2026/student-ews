import assert from "node:assert/strict";
import test from "node:test";
import { buildWarningSequence, dismissalThreshold, type WarningSequenceInput } from "../lib/academic-timeline/warning-sequence";

const ids = ["23:1", "23:2", "24:1", "24:2", "25:1", "25:2"];
const terms = [...ids.map(id => { const [y, order] = id.split(":"); return { id, label: id, academicYearId: y, academicYearCode: `20${y}-20${Number(y) + 1}`, termOrder: Number(order), isSummer: false }; }),
  { id: "24:3", label: "24:3", academicYearId: "24", academicYearCode: "2024-2025", termOrder: 3, isSummer: true }];
const set = (...v: string[]) => new Set(v);
const run = (over: Partial<WarningSequenceInput> = {}) => buildWarningSequence({ terms, endTermId: "25:2",
  officialTermIds: set("24:2", "25:1"), issuedTermIds: set("23:1", "23:2", "24:1", "24:2", "25:1"),
  leaveTermIds: set(), appealedTermIds: set(), threshold: 3, ...over });
const pick = ({ official, provisional, level, status }: ReturnType<typeof run>) => [official, provisional, level, status];

test("official streak plus one provisional term", () => {
  assert.deepEqual(pick(run({ endTermOutcome: "BREACHED" })), [2, 1, 3, "DISMISSAL_RISK"]);
  assert.deepEqual(pick(run({ endTermOutcome: "NOT_BREACHED" })), [2, 0, 0, "NONE"]);
  const unknown = run();
  assert.deepEqual(pick(unknown), [2, 0, 2, "ATTENTION"]);
  assert.deepEqual(unknown.insufficientTermIds, ["25:2"]);
});

test("an issued end term follows decisions only", () => {
  assert.deepEqual(pick(run({ endTermId: "25:1", endTermOutcome: "BREACHED" })), [2, 0, 2, "ATTENTION"]);
  assert.deepEqual(pick(run({ endTermId: "25:1", threshold: 2 })), [2, 0, 2, "DISMISSAL_RISK"]);
});

test("approved leave is skipped, summer ignored, appeals only labelled", () => {
  const withLeave = run({ officialTermIds: set("24:1", "25:1"), leaveTermIds: set("24:2", "23:2"), appealedTermIds: set("25:1"), endTermId: "25:1" });
  assert.equal(withLeave.official, 2);
  assert.deepEqual(withLeave.terms.map(t => [t.termId, t.kind, t.appealed]),
    [["24:1", "DECISION", false], ["24:2", "LEAVE", false], ["25:1", "DECISION", true]]);
});

test("gaps and leave at the end do not invent a streak", () => {
  const gap = run({ officialTermIds: set("24:1", "24:2"), issuedTermIds: set("24:1", "24:2"), endTermOutcome: "BREACHED" });
  assert.deepEqual([gap.official, gap.provisional, gap.level], [2, 1, 1]);
  assert.deepEqual(gap.insufficientTermIds, ["25:1"]);
  const away = run({ leaveTermIds: set("25:2") });
  assert.deepEqual([away.level, away.endTermOutcome, away.insufficientTermIds.length], [2, null, 0]);
});

test("with nothing issued only the end term is judged", () => {
  const first = run({ officialTermIds: set(), issuedTermIds: set(), endTermOutcome: "BREACHED" });
  assert.deepEqual([first.official, first.provisional, first.level, first.lastIssuedTermId], [0, 1, 1, null]);
  assert.deepEqual(first.insufficientTermIds, []);
});

test("the dismissal line follows TB1270 from HK2 2024-2025", () => {
  const line = (academicYearCode: string, termOrder: number) => dismissalThreshold({ academicYearCode, termOrder });
  assert.deepEqual([line("2023-2024", 2), line("2024-2025", 1), line("2024-2025", 2), line("2025-2026", 1)], [3, 3, 2, 2]);
  assert.equal(run({ endTermId: "25:1", threshold: 2 }).threshold, 2);
});
