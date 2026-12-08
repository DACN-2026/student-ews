import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { assessCertificateRequirements } from "../lib/academic-course-rules";
import { certificateOverviews, requirementAvailableAt, standingAt, standingTermIds } from "../lib/student-standing";
import { loadStudentStanding } from "../lib/services/student-standing";

// Made-up terms, courses and results.
const term = (id: string, academicYearCode: string, termOrder: number) =>
  ({ id, academicYearId: academicYearCode, academicYearCode, termOrder, isSummer: termOrder === 3 });
const terms = [term("a1", "2025-2026", 1), term("a2", "2025-2026", 2), term("a3", "2025-2026", 3), term("b1", "2026-2027", 1)];

test("the assessed term counts the summer that follows it (Điều 15.8)", () => {
  assert.deepEqual(standingTermIds(terms, "a2"), ["a1", "a2", "a3"]);
  assert.deepEqual(standingTermIds(terms, "a1"), ["a1"]);
  assert.deepEqual(standingTermIds([...terms].reverse(), "b1"), ["a1", "a2", "a3", "b1"]);
  assert.deepEqual(standingTermIds(terms, "x"), []);
});

test("standing comes from the newest row that records cumulative credits, and names its term", () => {
  const rows = [
    { academicTermId: "a2", cumulativeCredits: 102, cumulativeGpa4: 1.99 },
    { academicTermId: "a3", cumulativeCredits: 105, cumulativeGpa4: 2 },
    { academicTermId: "b1", cumulativeCredits: null, cumulativeGpa4: null },
  ];
  assert.deepEqual(standingAt(rows, standingTermIds(terms, "b1")), { cumulativeCredits: 105, cumulativeGpa4: 2, academicTermId: "a3" });
  assert.deepEqual(standingAt(rows, ["a1"]), { cumulativeCredits: null, cumulativeGpa4: null, academicTermId: null });
});

const passed = (courseCode: string, extra = {}) => ({ courseCode, credits: 1, isPass: true, notScore: false, scoreStatus: "graded", score10: 7, ...extra });
const pending = (courseCode: string) => ({ courseCode, credits: 1, isPass: null, notScore: true, scoreStatus: "pending" });
const defense = ["QP2101", "QP2102", "QP2103", "QP2104"];

test("physical education and defence are summed up as passed, recognised, waiting, short or unknown", () => {
  const all = certificateOverviews([passed("TC1001"), passed("TC1002"), passed("TC2003"), ...defense.map(code => passed(code))]);
  assert.deepEqual(all.physical, { state: "PASSED", remainingParts: 0, totalParts: 3 });
  assert.deepEqual(all.defense, { state: "PASSED", remainingParts: 0, totalParts: 4 });

  const mixed = certificateOverviews([passed("TC1001"), passed("TC1002"), pending("TC2003"), passed("QP2101")]);
  assert.deepEqual(mixed.physical, { state: "PENDING", remainingParts: 1, totalParts: 3 });
  assert.deepEqual(mixed.defense, { state: "NOT_PASSED", remainingParts: 3, totalParts: 4 });

  assert.deepEqual(certificateOverviews([]).physical, { state: "NOT_AVAILABLE", remainingParts: 3, totalParts: 3 });

  const exempt = certificateOverviews(defense.map(code => passed(code, { recognition: { kind: "UNDATED_CERTIFICATE" } })));
  assert.equal(exempt.defense.state, "RECOGNIZED");
});

function mockSources(requirement: unknown) {
  const restore: Array<() => void> = [];
  const set = (model: Record<string, unknown>, method: string, value: unknown) => {
    const original = model[method];
    model[method] = value;
    restore.push(() => { model[method] = original; });
  };
  const db = prisma as unknown as Record<string, Record<string, unknown>>;
  set(db.academicTerm, "findMany", async () => [
    { id: "a2", academicYearId: "y1", sTermCode: "HK02", sTermOrder: 2, sIsSummer: false, startDate: null, endDate: null },
    { id: "b1", academicYearId: "y2", sTermCode: "HK01", sTermOrder: 1, sIsSummer: false, startDate: null, endDate: null },
  ]);
  set(db.academicYear, "findMany", async () => [{ id: "y1", sYearCode: "2025-2026" }, { id: "y2", sYearCode: "2026-2027" }]);
  set(db.studentTermSummary, "findMany", async () => [
    { sProgramCode: "P", academicTermId: "a2", cumulativeCredits: 100, cumulativeGpa4: 2.75 },
    { sProgramCode: "OTHER", academicTermId: "b1", cumulativeCredits: 140, cumulativeGpa4: 3.9 },
  ]);
  set(db.studentGraduationRequirement, "findFirst", async () => requirement);
  return () => restore.forEach(undo => undo());
}

const progress = () => ({
  student: { id: "s1" },
  assessmentContext: { academicYear: "2026-2027", termCode: "HK01", termOrder: 1, boundary: "BEFORE_TERM" as const, programCode: "P" },
  certificates: certificateOverviews([passed("QP2101")]),
});

test("the standing is the School's cumulative GPA of the student's programme up to the term shown", async () => {
  const restore = mockSources(null);
  try {
    const standing = await loadStudentStanding(progress());
    assert.equal(standing.cumulativeGpa4, 2.75);
    assert.deepEqual(standing.gpaTerm, { termCode: "HK02", academicYear: "2025-2026" });
    assert.equal(standing.defense.state, "NOT_PASSED");
  } finally { restore(); }
});

test("a verified recognition from the School settles a certificate the results do not", async () => {
  const restore = mockSources({ nationalDefenseStatus: "PASSED", physicalEducationStatus: "NOT_AVAILABLE", verifiedAt: new Date("2026-01-01"), sourcePayload: {} });
  try {
    const standing = await loadStudentStanding(progress());
    assert.deepEqual(standing.defense, { state: "RECOGNIZED", remainingParts: 0, totalParts: 4 });
    assert.equal(standing.physical.state, "NOT_AVAILABLE");
  } finally { restore(); }
});

test("an unverified record settles nothing", async () => {
  const restore = mockSources({ nationalDefenseStatus: "PASSED", verifiedAt: null, sourcePayload: {} });
  try {
    assert.equal((await loadStudentStanding(progress())).defense.state, "NOT_PASSED");
  } finally { restore(); }
});

test("unverified or future exit evidence cannot leak into a prior assessment", () => {
  const cutoff = new Date("2026-06-15T00:00:00Z");
  const evidence = { verifiedAt: new Date("2026-06-14"), sourcePayload: { effectiveAt: "2026-06-14" } };
  assert.equal(requirementAvailableAt(evidence, cutoff), true);
  assert.equal(requirementAvailableAt({ ...evidence, verifiedAt: cutoff }, cutoff), true);
  assert.equal(requirementAvailableAt({ ...evidence, verifiedAt: new Date(cutoff.getTime() + 1) }, cutoff), false);
  assert.equal(requirementAvailableAt({ ...evidence, sourcePayload: { effectiveAt: "2026-06-20" } }, cutoff), false);
  assert.equal(requirementAvailableAt({ ...evidence, sourcePayload: { effectiveAt: "not-a-date" } }, cutoff), false);
  assert.equal(requirementAvailableAt({ ...evidence, verifiedAt: null }, cutoff), false);
});

test("certificate VT unknown, explicit pending, settled failure and complete parts remain different", () => {
  const passed = ["TC1001", "TC1002"].map(courseCode => ({ courseCode, credits: 1, isPass: true, notScore: false }));
  const last = { courseCode: "TC2003", credits: 1, specialCode: "VT", notScore: false };
  assert.equal(assessCertificateRequirements([...passed, { ...last, isPass: null }]).physical.status, "NOT_AVAILABLE");
  assert.equal(assessCertificateRequirements([...passed, { ...last, isPass: false }]).physical.status, "NOT_PASSED");
  assert.equal(assessCertificateRequirements([...passed, { ...last, isPass: true }]).physical.status, "PASSED");
  assert.equal(assessCertificateRequirements([...passed, { courseCode: "TC2003", credits: 1, notScore: true }]).physical.status, "PENDING");
  assert.equal(assessCertificateRequirements([]).physical.status, "NOT_AVAILABLE");
  assert.equal(assessCertificateRequirements([...passed, passed[0], passed[1]]).physical.status, "NOT_PASSED", "duplicates never stand in for part3");
});
