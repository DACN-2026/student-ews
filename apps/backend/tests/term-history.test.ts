import assert from "node:assert/strict";
import test from "node:test";
import { buildTermHistory, type HistoryAttempt, type HistorySummary, type HistoryTerm, type TermBlock } from "../lib/academic-timeline/term-history";
import { requiredPermission } from "../lib/auth/api-permissions";

const term = (id: string, academicYearCode: string, order: number, isCurrent = false): HistoryTerm =>
  ({ id, academicYearId: academicYearCode, academicYearCode, academicYear: academicYearCode, termCode: `HK0${order}`, termOrder: order, isSummer: order === 3, isCurrent });
const terms = [
  term("24-1", "2024-2025", 1), term("24-2", "2024-2025", 2), term("24-3", "2024-2025", 3),
  term("25-1", "2025-2026", 1), term("25-2", "2025-2026", 2, true),
];
const attempt = (offeringId: string, termId: string, courseCode: string, extra: Partial<HistoryAttempt> = {}): HistoryAttempt =>
  ({ offeringId, termId, programCode: "CTA", courseCode, courseName: courseCode, credits: 3, score10: 7, score4: 3, mark: "B", outcome: "passed", ...extra });
const summary = (termId: string, cumulativeCredits: number | null, extra: Partial<HistorySummary> = {}): HistorySummary =>
  ({ termId, programCode: "CTA", registeredCredits: 15, creditsEarned: 15, gpa10: 7, gpa4: 3, cumulativeCredits, cumulativeGpa10: 7, cumulativeGpa4: 3, classificationName: "Khá", ...extra });
const build = (input: Partial<Parameters<typeof buildTermHistory>[0]>) => buildTermHistory({
  terms, programCode: "CTA", attempts: [], summaries: [], decisions: [], warnings: new Map(), debtAfterSummer: new Map(), ...input });
const flat = (blocks: TermBlock[]): TermBlock[] => blocks.flatMap(block => [block, ...block.summers]);
const find = (blocks: TermBlock[], id: string) => flat(blocks).find(block => block.term.id === id)!;

test("summer attempts stay under the main term before them", () => {
  const attempts = [attempt("a", "24-1", "CT1"), attempt("b", "24-3", "CT3", { mark: "F", outcome: "failed" }), attempt("c", "25-1", "CT4"), attempt("d", "24-3", "CT2")];
  const blocks = build({ attempts });
  assert.deepEqual(blocks.map(block => block.term.id), ["25-1", "24-2", "24-1"]);
  assert.deepEqual(blocks[1].attempts, []);
  assert.deepEqual(blocks[1].summers.map(block => block.term.id), ["24-3"]);
  assert.deepEqual(blocks[1].summers[0].attempts.map(item => item.courseCode), ["CT2", "CT3"]);
  assert.equal(flat(blocks).flatMap(block => block.attempts).length, attempts.length);
});

test("a summer term with no main term before it stands alone", () => {
  const blocks = build({ terms: [terms[2], terms[3]], attempts: [attempt("a", "24-3", "CT1"), attempt("b", "25-1", "CT2")] });
  assert.deepEqual(blocks.map(block => block.term.id), ["25-1", "24-3"]);
  assert.deepEqual(blocks[1].summers, []);
});

test("repeat attempts are numbered by term", () => {
  const blocks = build({ attempts: [
    attempt("a", "24-1", "CT1", { mark: "F", outcome: "failed" }), attempt("b", "24-3", "CT1"),
    attempt("c", "24-1", "CT2"), attempt("d", "24-1", "CT2"), attempt("e", "25-1", "CT2"),
  ] });
  assert.equal(find(blocks, "24-1").attempts.find(item => item.offeringId === "a")!.attemptNo, 1);
  assert.equal(find(blocks, "24-3").attempts[0].attemptNo, 2);
  assert.deepEqual(find(blocks, "24-1").attempts.filter(item => item.courseCode === "CT2").map(item => item.attemptNo), [1, 1]);
  assert.equal(find(blocks, "25-1").attempts[0].attemptNo, 2);
});

test("year level uses the credits after summer", () => {
  const withSummer = build({ summaries: [summary("24-2", 68), summary("24-3", 72)] });
  assert.deepEqual(find(withSummer, "24-2").yearLevel, { level: 3, afterSummer: true });
  assert.equal(find(withSummer, "24-3").yearLevel, null);
  assert.deepEqual(find(build({ summaries: [summary("24-2", 68)] }), "24-2").yearLevel, { level: 2, afterSummer: false });
  assert.equal(find(build({ summaries: [summary("24-2", null)] }), "24-2").yearLevel, null);
});

test("figures after summer are given for summer terms only, each missing one left empty", () => {
  const both = build({ summaries: [summary("24-2", 68), summary("24-3", 72)], debtAfterSummer: new Map([["24-3", 4]]) });
  assert.deepEqual(find(both, "24-3").afterSummer, { cumulativeCredits: 72, debtCredits: 4 });
  assert.equal(find(both, "24-2").afterSummer, null);
  assert.deepEqual(find(build({ summaries: [summary("24-3", 72)] }), "24-3").afterSummer, { cumulativeCredits: 72, debtCredits: null });
  assert.equal(find(build({ attempts: [attempt("a", "24-3", "CT1")] }), "24-3").afterSummer, null);
});

test("the summary of the student's own programme is shown", () => {
  const other = summary("24-1", 40, { programCode: "OTHER" });
  assert.equal(find(build({ summaries: [other, summary("24-1", 18)] }), "24-1").summary!.cumulativeCredits, 18);
  assert.equal(find(build({ summaries: [other] }), "24-1").summary!.programCode, "OTHER");
});

test("permissions that are missing leave the parts out", () => {
  const blocks = build({ attempts: [attempt("a", "24-3", "CT1")], decisions: null, warnings: null });
  for (const block of flat(blocks)) {
    assert.equal(block.decisions, null);
    assert.equal(block.warnings, null);
  }
  const allowed = find(build({ attempts: [attempt("a", "24-1", "CT1")], warnings: new Map([["24-1", ["DECISION"]]]) }), "24-1");
  assert.deepEqual(allowed.warnings, ["DECISION"]);
  assert.deepEqual(allowed.decisions, []);
});

test("a term with only a decision still appears", () => {
  const decision = { id: "q", termId: "25-1", name: "Cảnh báo", number: "1/QĐ", signedAt: null };
  const blocks = build({ decisions: [decision] });
  assert.deepEqual(blocks.map(block => block.term.id), ["25-1"]);
  assert.deepEqual(blocks[0].decisions, [decision]);
});

test("the current term is marked", () => {
  const blocks = build({ attempts: [attempt("a", "25-2", "CT1", { mark: null, outcome: "pending" }), attempt("b", "25-1", "CT2")] });
  assert.deepEqual(blocks.map(block => block.term.isCurrent), [true, false]);
});

test("a student's timeline needs permission to read grades", () => {
  assert.equal(requiredPermission("/api/v1/students/x/timeline", "GET"), "grade.read");
});
