import assert from "node:assert/strict";
import test from "node:test";
import { expectedRank, retakenCredits, standingAt, standingTermIds, thesisStatus } from "../lib/graduation-standing";

const term = (id: string, academicYearCode: string, termOrder: number) =>
  ({ id, academicYearId: academicYearCode, academicYearCode, termOrder, isSummer: termOrder === 3 });
const terms = [term("a1", "2025-2026", 1), term("a2", "2025-2026", 2), term("a3", "2025-2026", 3), term("b1", "2026-2027", 1)];
const standing = (cumulativeCredits: number | null, cumulativeGpa4: number | null) => ({ cumulativeCredits, cumulativeGpa4 });

test("the assessed term counts the summer that follows it (Điều 15.8)", () => {
  assert.deepEqual(standingTermIds(terms, "a2"), ["a1", "a2", "a3"]);
  assert.deepEqual(standingTermIds(terms, "a1"), ["a1"]);
  assert.deepEqual(standingTermIds([...terms].reverse(), "b1"), ["a1", "a2", "a3", "b1"]);
  assert.deepEqual(standingTermIds(terms, "x"), []);
});

test("standing comes from the newest row that records cumulative credits", () => {
  const rows = [
    { academicTermId: "a2", cumulativeCredits: 102, cumulativeGpa4: 1.99 },
    { academicTermId: "a3", cumulativeCredits: 105, cumulativeGpa4: 2 },
    { academicTermId: "b1", cumulativeCredits: null, cumulativeGpa4: null },
  ];
  assert.deepEqual(standingAt(rows, standingTermIds(terms, "b1")), standing(105, 2));
  assert.deepEqual(standingAt(rows, ["a1"]), standing(null, null));
});

test("a graduation project needs year four and a cumulative GPA of 2.00 (Điều 12.3a)", () => {
  assert.equal(thesisStatus(standing(105, 2)), "ELIGIBLE");
  assert.equal(thesisStatus(standing(105, 1.99)), "LOW_GPA");
  assert.equal(thesisStatus(standing(105, null)), "NO_GPA");
  assert.equal(thesisStatus(standing(104, 3.5)), null);
  assert.equal(thesisStatus(standing(null, 3.5)), null);
});

const attempt = (academicYear: string, termCode: string, isPassed: boolean | null, extra = {}) =>
  // As saved with a graduation run: a pending grade can still carry the unchecked pass mark.
  ({ courseCode: "AB1", courseName: "Môn thử", credits: 4, academicYear, termCode, specialCode: null, isPassed: isPassed === true,
    ...(isPassed === null ? { scoreStatus: "pending", notScore: true, letterGrade: null }
      : { scoreStatus: "graded", notScore: false, letterGrade: isPassed ? "B" : "F" }), ...extra });
const failed = attempt("2024-2025", "HK01", false);

test("credits count once for a failed course registered again in a later term", () => {
  assert.equal(retakenCredits([failed]), 0);
  assert.equal(retakenCredits([attempt("2024-2025", "HK03", true), failed]), 4);
  assert.equal(retakenCredits([failed, attempt("2024-2025", "HK02", null)]), 4);
  assert.equal(retakenCredits([failed, attempt("2024-2025", "HK02", false), attempt("2025-2026", "HK01", true)]), 4);
  assert.equal(retakenCredits([failed, attempt("2025-2026", "HK01", true),
    attempt("2024-2025", "HK01", false, { courseCode: "AB2" }), attempt("2025-2026", "HK02", true, { courseCode: "AB2" })]), 8);
});

test("an absence the School records as not passed is a failed attempt, an unfinished grade is not", () => {
  const absent = attempt("2024-2025", "HK01", false, { specialCode: "VT", scoreStatus: "special", letterGrade: "VT" });
  assert.equal(retakenCredits([absent, attempt("2024-2025", "HK02", true)]), 4);
  const incomplete = attempt("2024-2025", "HK01", false, { specialCode: "I", scoreStatus: "special", letterGrade: "I" });
  assert.equal(retakenCredits([incomplete, attempt("2024-2025", "HK02", true)]), 0);
});

test("improvements, pending grades, recognised and conditional courses are not retakes", () => {
  assert.equal(retakenCredits([failed, attempt("2024-2025", "HK01", true)]), 0);
  assert.equal(retakenCredits([attempt("2024-2025", "HK01", true), attempt("2024-2025", "HK02", true)]), 0);
  assert.equal(retakenCredits([attempt("2024-2025", "HK01", null), attempt("2024-2025", "HK02", true)]), 0);
  assert.equal(retakenCredits([failed, attempt("2025-2026", "HK01", true, { specialCode: "M" })]), 0);
  assert.equal(retakenCredits([failed, attempt("2025-2026", "HK01", true)]
    .map(row => ({ ...row, courseCode: "TC1001", courseName: "Giáo dục thể chất 1" }))), 0);
  assert.equal(retakenCredits([failed, attempt("2025-2026", "HK01", true)].map(row => ({ ...row, courseCode: null }))), 0);
});

const rank = (gpa: number, retaken = 0, programCredits: number | null = 150) =>
  expectedRank({ standing: standing(120, gpa), retakenCredits: retaken, programCredits });

test("expected rank follows Điều 15.6 for students who may graduate", () => {
  assert.equal(rank(3.6)!.rank, "Xuất sắc");
  assert.equal(rank(3.59)!.rank, "Giỏi");
  assert.equal(rank(3.19)!.rank, "Khá");
  assert.equal(rank(2)!.rank, "Trung bình");
  assert.equal(rank(1.99), null);
  assert.equal(expectedRank({ standing: standing(104, 3.8), retakenCredits: 0, programCredits: 150 }), null);
});

test("Xuất sắc and Giỏi drop one level only above 5% retaken credits (Điều 17.3a)", () => {
  assert.deepEqual(rank(3.7, 8), { rank: "Giỏi", reducedFrom: "Xuất sắc", retakenCredits: 8, programCredits: 150 });
  assert.deepEqual([rank(3.2, 8)!.rank, rank(3.2, 8)!.reducedFrom], ["Khá", "Giỏi"]);
  assert.equal(rank(3.2, 7)!.reducedFrom, null);
  assert.equal(rank(3.2, 7, 140)!.reducedFrom, null);
  assert.equal(rank(3.19, 30)!.reducedFrom, null);
  assert.equal(rank(3.2, 8, null), null);
  assert.equal(rank(3, 8, null)!.rank, "Khá");
});
