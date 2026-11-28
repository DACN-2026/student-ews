import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { clearSignalSnapshotCache, computeTermSignals, loadSignalSnapshot } from "../lib/services/term-signals";

const NOW = new Date("2026-10-15T03:00:00Z");
const termRows = [["2025-2026", 1], ["2025-2026", 2], ["2025-2026", 3], ["2026-2027", 1]].map(([year, order]) => ({
  id: `${year}:${order}`, academicYearId: String(year), sTermCode: `HK0${order}`, sTermOrder: Number(order), sIsSummer: order === 3,
  startDate: null, endDate: null, isCurrent: year === "2026-2027", deletedAt: null }));
const yearRows = ["2025-2026", "2026-2027"].map(code => ({ id: code, sYearCode: code }));
// Made-up curriculum: mandatory courses, the last one planned in semester 9.
const courses = [["M1", 4, 1], ["M2", 4, 2], ["M3", 3, 3], ["M4", 2, 4], ["M5", 3, 5], ["LAST", 3, 9]].map(([code, credits, semester]) => ({
  id: `course-${code}`, sCourseCode: String(code), sCourseName: `Môn ${code}`, credits: Number(credits), semester: Number(semester) }));

const student = (id: string, extra: Record<string, unknown> = {}) => ({ id, sStudentId: `SV-${id}`, sFullName: `Người ${id}`, sClassStudentId: "CTK1",
  sStudyProgramId: "TEST1", progressCohortCode: null, progressCohortFromYear: null, ...extra });
const offering = (studentId: string, academicTermId: string, code: string, credits: number) => ({ studentId, academicTermId, sCurriculumId: code, sCourseName: `Môn ${code}`, sCredits: credits });
const failed = (studentId: string, code: string) => ({ student_id: studentId, courseCode: code, courseName: `Môn ${code}`, credits: courses.find(course => course.sCourseCode === code)!.credits,
  academicYear: "2025-2026", termCode: "HK02", isPass: false, notScore: false, scoreStatus: "graded", specialCode: null, letterCode: "F", score10: 2, score4: 0, source_payload: null });

function fakeDatabase(t: { after: (fn: () => void) => void }) {
  const state = { dataUpdatedAt: new Date("2026-10-01T00:00:00Z"), decisionUpdatedAt: new Date("2026-09-01T00:00:00Z"), offeringReads: 0, failOfferings: 0 };
  const mock = (target: object, key: string, replacement: (query: never) => unknown) => {
    const record = target as Record<string, unknown>, old = record[key];
    record[key] = async (query: never) => replacement(query);
    t.after(() => { record[key] = old; });
  };
  type IdFilter = { where: { studentId?: { in: string[] }; academicTermId?: { in: string[] }; id?: { in: string[] } } };
  const students = [student("A"), student("B", { progressCohortCode: "K46", progressCohortFromYear: "2022-2023" }), student("C"), student("D"), student("E")];
  const offerings = [offering("B", "2026-2027:1", "M5", 10), offering("D", "2026-2027:1", "M5", 15), offering("E", "2026-2027:1", "M1", 15)];
  const suspension = { studentId: "C", decisionId: "leave", decisionNumber: "1", fromYear: "2025-2026", fromTerm: 1, effectiveAt: new Date("2025-09-01"),
    returnDecisionId: null, returnYear: null, returnTerm: null, returnEffectiveAt: null, isRevoked: false, fromCalendarActive: true, returnCalendarActive: false };
  const leave = { id: "leave", studentId: "C", academicTermId: "2025-2026:1", decisionTypeId: 1, sDecisionNumber: "1", sSignDate: new Date("2025-09-01"),
    sDecisionName: "Nghỉ học tạm thời", sFullText: "Cho sinh viên nghỉ học tạm thời, nghỉ 1 học kỳ", sourcePayload: {} };

  mock(prisma.academicTerm, "findMany", () => termRows);
  mock(prisma.academicTerm, "findFirst", () => termRows[3]);
  mock(prisma.academicTerm, "findUnique", (query: { where: { id: string } }) => termRows.find(term => term.id === query.where.id));
  mock(prisma.academicYear, "findMany", () => yearRows);
  mock(prisma.academicYear, "findUnique", (query: { where: { id: string } }) => yearRows.find(year => year.id === query.where.id));
  mock(prisma.student, "findMany", (query: IdFilter) => query.where.id ? students.filter(row => query.where.id!.in.includes(row.id)) : students.map(row => ({ id: row.id })));
  mock(prisma.class, "findMany", () => [{ id: "class-1", classId: "CTK1", cohortId: "cohort-1" }]);
  mock(prisma.cohort, "findMany", () => [{ id: "cohort-1", sCohortName: "Khóa 1 (2024-2028)" }]);
  mock(prisma.studentDecision, "findMany", (query: { where: { studentId?: { in: string[] } } }) => query.where.studentId?.in.includes("C") || !query.where.studentId ? [leave] : []);
  mock(prisma.studentDecision, "aggregate", () => ({ _max: { updatedAt: state.decisionUpdatedAt } }));
  mock(prisma.decisionType, "findMany", () => [{ decisionTypeId: 1, decisionName: "Nghỉ học" }]);
  mock(prisma.studentStudySuspension, "findMany", (query: IdFilter) => query.where.studentId!.in.includes("C") ? [suspension] : []);
  mock(prisma.studentStudySuspension, "aggregate", () => ({ _max: { updatedAt: null } }));
  mock(prisma.studentTermSummary, "findMany", () => []);
  mock(prisma.academicWarningRun, "findMany", () => []);
  mock(prisma.academicWarningRun, "findFirst", () => null);
  mock(prisma.academicWarningStudentResult, "findMany", () => []);
  mock(prisma.academicWarningPolicy, "findMany", () => []);
  mock(prisma.academicWarningPolicy, "findFirst", () => null);
  mock(prisma.syncRun, "findFirst", () => ({ status: "completed", completedAt: state.dataUpdatedAt }));
  mock(prisma.studentCourseOffering, "findMany", (query: IdFilter) => {
    state.offeringReads++;
    if (state.failOfferings > 0) { state.failOfferings--; throw new Error("database unavailable"); }
    return offerings.filter(row => query.where.studentId!.in.includes(row.studentId) && query.where.academicTermId!.in.includes(row.academicTermId));
  });
  mock(prisma.studentCourseOffering, "findFirst", () => ({ id: "any" }));
  mock(prisma.studentConductRecord, "findMany", () => []);
  const program = { id: "program", sProgramCode: "TEST1", sStudyType: "Chính quy" };
  mock(prisma.trainingProgram, "findMany", () => [program]);
  mock(prisma.trainingProgram, "findUnique", () => program);
  mock(prisma.trainingProgram, "findFirst", () => null);
  mock(prisma.trainingProgramCourse, "findMany", () => courses.map(course => ({ trainingProgramId: "program", courseId: course.id, sSemesterNo: course.semester,
    sCredits: course.credits, sRequirementType: "Bắt Buộc" })));
  mock(prisma.course, "findMany", () => courses);
  mock(prisma.unscopedGradeRecord, "findMany", () => []);
  const attempts = [...["M1", "M2", "M3", "M4"].flatMap(code => [failed("D", code), failed("E", code)]),
    { ...failed("D", "M5"), isPass: null, letterCode: null, score10: null, score4: null }];
  mock(prisma, "$queryRaw", () => attempts);
  clearSignalSnapshotCache();
  t.after(clearSignalSnapshotCache);
  return state;
}

const codes = (signals: Array<{ code: string }>) => signals.map(signal => signal.code);

test("each student gets the signals of the term in progress", async t => {
  fakeDatabase(t);
  const snapshot = await computeTermSignals(["A", "B", "C", "D", "E"], NOW);
  assert.deepEqual(snapshot.term, { id: "2026-2027:1", label: "HK01 2026-2027", isSummer: false });
  assert.equal(snapshot.dataUpdatedAt, "2026-10-01T00:00:00.000Z");
  const of = (id: string) => snapshot.students.get(id)!;

  assert.deepEqual([codes(of("A").signals), of("A").level], [["NO_REGISTRATION_TWO_TERMS"], "URGENT"]);
  assert.deepEqual([of("A").studentCode, of("A").fullName, of("A").classId, of("A").classCode], ["SV-A", "Người A", "class-1", "CTK1"]);
  // B is in the last planned semester, so a light load says nothing.
  assert.equal(codes(of("B").signals).includes("UNDER_MIN"), false);
  assert.equal(of("B").forecast?.registeredCredits, 10);
  assert.deepEqual([codes(of("C").signals), of("C").forecast], [["LEAVE_EXPIRED"], null]);
  assert.match(of("C").signals[0].text, /HK01 2025-2026/);
  // An unfinished debt calculation claims nothing.
  assert.deepEqual([codes(of("D").signals), of("D").forecast?.debtCredits], [[], null]);
  // Without a saved policy the default watch level of 13 credits applies.
  assert.deepEqual(codes(of("E").signals), ["DEBT_NOT_REGISTERED", "DEBT_NEAR_LIMIT"]);
  assert.match(of("E").signals[0].text, /^Chưa đăng ký lại 3 học phần còn nợ: Môn M2 \(M2\), Môn M3 \(M3\), Môn M4 \(M4\)$/);
  assert.equal(of("E").forecast?.debtCredits, 13);
});

test("the snapshot is computed once until the data changes, and a failed run is not kept", async t => {
  const state = fakeDatabase(t);
  const [first, second] = await Promise.all([loadSignalSnapshot(NOW), loadSignalSnapshot(NOW)]);
  assert.equal(first, second);
  assert.equal(await loadSignalSnapshot(NOW), first);
  assert.equal(state.offeringReads, 1);

  state.dataUpdatedAt = new Date("2026-10-02T00:00:00Z");
  await loadSignalSnapshot(NOW);
  assert.equal(state.offeringReads, 2);

  state.decisionUpdatedAt = new Date("2026-10-03T00:00:00Z");
  await loadSignalSnapshot(NOW);
  assert.equal(state.offeringReads, 3);

  state.decisionUpdatedAt = new Date("2026-10-04T00:00:00Z");
  state.failOfferings = 1;
  await assert.rejects(loadSignalSnapshot(NOW), /database unavailable/);
  assert.equal((await loadSignalSnapshot(NOW)).students.size, 5);
  assert.equal(state.offeringReads, 5);
});
