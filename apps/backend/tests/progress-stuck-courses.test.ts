import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { workbookBuffer } from "../lib/services/export";
import { stuckExportTable, stuckHoldings, stuckRows } from "../lib/services/progress-stuck-courses";
import { evaluateStudentTrainingProgress, type StudentGradeAttempt, type TrainingProgressCourse } from "../lib/services/student-training-progress";

// Made-up students and courses.
const course = (courseCode: string, extra: object = {}) =>
  ({ courseCode, courseName: `Học phần ${courseCode}`, semesterNo: 3, credits: 3, requirementType: "mandatory", isConditional: false,
    status: "FAILED", isCurrentlyStudying: false, hasPendingAttempt: false, ...extra });
const block = (code: string, dueShortfallCredits: number, extra: object = {}) =>
  ({ code, requiredCredits: 9, passedCredits: 9 - dueShortfallCredits, dueSemesterNo: 3, dueShortfallCredits, ...extra });
const student = (n: number, holdings: ReturnType<typeof stuckHoldings>, className = "Lớp A") =>
  ({ id: `id${n}`, studentId: `S${n}`, fullName: `Sinh viên ${n}`, className, cohortCode: "K47", holdings });
const failedOf = (...failedCourses: ReturnType<typeof course>[]) => stuckHoldings({ programCode: "P", failedCourses, missingRequiredCourses: [], electiveGroups: [] });

test("every compulsory course in the failed list is held; elective and conditional ones are not", () => {
  const found = failedOf(course("A1"), course("A2", { failedByAbsence: true }), course("E1", { requirementType: "elective" }),
    course("GD", { requirementType: "conditional", isConditional: true }));
  assert.deepEqual(found.map(item => [item.code, item.absent]), [["A1", undefined], ["A2", true]]);
  assert.deepEqual([found[0].kind, found[0].name, found[0].semesterNo], ["course", "Học phần A1", 3]);
});

const lesson = (courseCode: string, semesterNo: number): TrainingProgressCourse =>
  ({ courseId: courseCode, courseCode, courseName: courseCode, credits: 3, requirementType: "mandatory", semesterNo });
const attempt = (courseCode: string, extra: Partial<StudentGradeAttempt> = {}): StudentGradeAttempt =>
  ({ courseCode, academicYear: "2025-2026", termCode: "HK01", scoreStatus: "graded", isPass: false, letterCode: "F", ...extra });
const absence = (courseCode: string, extra: Partial<StudentGradeAttempt> = {}) =>
  attempt(courseCode, { scoreStatus: "special", letterCode: "VT", specialCode: "VT", ...extra });

test("a student needs a compulsory course they failed, missed the exam of, or never registered in a past semester", () => {
  const result = evaluateStudentTrainingProgress({
    student: { id: "s", studentCode: "S1", fullName: "Sinh viên 1", classCode: "L", cohortCode: "K47", programCode: "TEST" },
    timeline: { currentAcademicYear: "2026-2027", currentTermCode: "HK01", expectedYear: 4, expectedSemester: "HK1", expectedSemesterNo: 7 },
    curriculum: [lesson("ROT", 1), lesson("VANG", 2), lesson("CHUAHOC", 3), lesson("DANGHOC", 4), lesson("SOM", 8), lesson("DAT", 1), lesson("HAILAN", 2),
      lesson("KYSAU", 8), lesson("MOIDANGKY", 5)],
    grades: [
      attempt("ROT"), absence("VANG"), attempt("DANGHOC"), attempt("SOM"), attempt("DAT"), absence("HAILAN"),
      attempt("DANGHOC", { academicYear: "2026-2027", scoreStatus: "pending", notScore: true, isPass: null, letterCode: null }),
      attempt("DAT", { academicYear: "2025-2026", termCode: "HK02", isPass: true, letterCode: "B" }),
      attempt("HAILAN", { termCode: "HK02" }),
      attempt("MOIDANGKY", { academicYear: "2026-2027", scoreStatus: "pending", notScore: true, isPass: null, letterCode: null }),
    ],
  });
  const found = stuckHoldings({ programCode: "TEST", failedCourses: result.courseStatus.failed,
    missingRequiredCourses: result.scheduleProgress.missingRequiredCourses, electiveGroups: [] });
  assert.deepEqual(found.map(item => [item.code, item.absent ? "VT" : item.unregistered ? "chưa đăng ký" : "rớt"]).sort(),
    [["CHUAHOC", "chưa đăng ký"], ["HAILAN", "rớt"], ["ROT", "rớt"], ["SOM", "rớt"], ["VANG", "VT"]]);
});

test("a past compulsory course counts as unregistered only when there is no attempt at all", () => {
  const found = stuckHoldings({ programCode: "P", failedCourses: [course("F1", { attemptCount: 1 })], electiveGroups: [], missingRequiredCourses: [
    course("F1", { attemptCount: 1 }), course("N1", { status: "NOT_COMPLETED", attemptCount: 0 }),
    course("W1", { status: "NO_SCORE", attemptCount: 1, hasPendingAttempt: true }), course("U1", { status: "NOT_COMPLETED", attemptCount: 1 })] });
  assert.deepEqual(found.map(item => [item.code, item.unregistered ?? false]), [["F1", false], ["N1", true]]);
});

test("an elective block is held only when it is short once due", () => {
  const found = stuckHoldings({
    programCode: "CQ22CT-PM",
    failedCourses: [], missingRequiredCourses: [],
    electiveGroups: [block("A6:9", 3), block("A7:6", 0), block("B2:25", 0, { dueSemesterNo: 8 })],
  });
  assert.equal(found.length, 1);
  assert.deepEqual([found[0].kind, found[0].key, found[0].shortCredits], ["elective", "elective:CQ22CT-PM:A6:9", 3]);
});

test("a student counts once per row, and rows show courses before electives, the most students first", () => {
  const rows = stuckRows([
    student(1, stuckHoldings({ programCode: "P", failedCourses: [course("A1"), course("A2")], missingRequiredCourses: [], electiveGroups: [block("A6:9", 3)] })),
    student(2, failedOf(course("A2"), course("A2"))),
    student(3, failedOf(course("A2"))),
    student(4, []),
  ]);
  assert.deepEqual(rows.map(row => [row.code ?? row.name, row.students.length]), [["A2", 3], ["A1", 1], ["Nhóm tự chọn A6", 1]]);
  assert.deepEqual(rows[0].students.map(item => item.studentCode), ["S1", "S2", "S3"]);
  assert.equal(rows[2].kind, "elective");
  assert.equal(rows[2].students[0].shortCredits, 3);
});

const electiveOnly = (programCode: string, courses: ReturnType<typeof course>[] = []) =>
  stuckHoldings({ programCode, failedCourses: [], missingRequiredCourses: [], electiveGroups: [block("A6:9", 3, { courses })] });
const choice = (courseCode: string, courseName: string, credits = 3) => course(courseCode, { courseName, credits, requirementType: "elective", status: "NOT_COMPLETED" });

test("an elective row names its block as the curriculum does, and says whose it is: cohort and specialization", () => {
  const label = (programCode: string) => {
    const [row] = stuckRows([student(1, electiveOnly(programCode))]);
    return [row.name, row.groupLabel];
  };
  assert.deepEqual(label("CQ22CT-PM"), ["Toán học, Tin học, Khoa học tự nhiên", "K47, Kỹ thuật phần mềm"]);
  assert.deepEqual(label("CQ23CT-MMT"), ["Toán học, Tin học, Khoa học tự nhiên", "K47, Mạng máy tính"]);
  assert.deepEqual(label("CQ24CT"), ["Toán học, Tin học, Khoa học tự nhiên", "K47, chương trình chung"]);
  assert.deepEqual(label("P"), ["Nhóm tự chọn A6", "K47, P"]);
});

test("an elective row lists each course of the block once, by name; a compulsory row has no such list", () => {
  const rows = stuckRows([
    student(1, [...electiveOnly("P", [choice("E2", "Môn B", 4), choice("E1", "Môn A")]), ...failedOf(course("A1"))]),
    { ...student(2, electiveOnly("P", [choice("E1", "Môn A"), choice("E3", "Môn C")])), cohortCode: "K46" },
  ]);
  const elective = rows.find(row => row.kind === "elective")!;
  assert.deepEqual(elective.options, [{ code: "E1", name: "Môn A", credits: 3 }, { code: "E2", name: "Môn B", credits: 4 }, { code: "E3", name: "Môn C", credits: 3 }]);
  assert.equal(elective.groupLabel, "K46, K47, P");
  const compulsory = rows.find(row => row.kind === "course")!;
  assert.deepEqual([compulsory.options, compulsory.groupLabel], [undefined, undefined]);
});

test("students without holdings, or evaluated without the list, give no rows", () => {
  assert.deepEqual(stuckRows([student(1, [])]), []);
  assert.deepEqual(stuckRows([{ id: "x", studentId: "S9", fullName: "Sinh viên 9", className: "Lớp A", cohortCode: "K47" }]), []);
});

test("the export has one line per student and requirement, saying why, and sums each row as a number", () => {
  const rows = stuckRows([
    student(1, stuckHoldings({ programCode: "P", failedCourses: [course("A1")], missingRequiredCourses: [], electiveGroups: [block("A6:9", 3)] })),
    student(2, failedOf(course("A1", { failedByAbsence: true }))),
    student(3, stuckHoldings({ programCode: "P", failedCourses: [], electiveGroups: [],
      missingRequiredCourses: [course("A1", { status: "NOT_COMPLETED", attemptCount: 0 })] })),
  ]);
  const table = stuckExportTable("Học kỳ 1 năm 2026-2027", "Khóa K47", rows);
  assert.equal(table.sheetName, "Môn đang kẹt");
  assert.deepEqual(table.rows.map(row => [row.studentCode, row.state]), [["S1", "Rớt môn"], ["S2", "Vắng thi (VT)"], ["S3", "Chưa đăng ký học"]]);
  assert.deepEqual(table.summary, [["A1 Học phần A1", 3], ["Tự chọn: Nhóm tự chọn A6, K47, P", 1]]);
  assert.match(table.subtitle ?? "", /Học kỳ 1 năm 2026-2027/);
  assert.match(table.subtitle ?? "", /Khóa K47/);
});

test("the workbook keeps compulsory courses and short elective credits on separate sheets", async () => {
  const rows = stuckRows([student(1, stuckHoldings({ programCode: "CQ22CT-PM", failedCourses: [course("A1")], missingRequiredCourses: [], electiveGroups: [block("A6:9", 3)] }))]);
  const book = new ExcelJS.Workbook();
  const body = await workbookBuffer(stuckExportTable("Học kỳ 1 năm 2026-2027", "Khóa K47", rows));
  await book.xlsx.load(body as unknown as Parameters<typeof book.xlsx.load>[0]);
  assert.deepEqual(book.worksheets.map(sheet => sheet.name), ["Môn đang kẹt", "Thiếu TC tự chọn", "Tổng hợp"]);
  const line = (name: string, number: number) => (book.getWorksheet(name)!.getRow(number).values as unknown[]).slice(1);
  assert.deepEqual(line("Môn đang kẹt", 4), ["Mã HP", "Học phần", "Học kỳ CTĐT", "MSSV", "Họ tên", "Lớp", "Tình trạng"]);
  assert.equal(book.getWorksheet("Môn đang kẹt")!.rowCount, 5);
  assert.deepEqual(line("Thiếu TC tự chọn", 4), ["Khóa, chuyên ngành", "Khối kiến thức", "MSSV", "Họ tên", "Lớp", "Tình trạng", "Môn cần học lại"]);
  assert.deepEqual(line("Thiếu TC tự chọn", 5), ["K47, Kỹ thuật phần mềm", "Toán học, Tin học, Khoa học tự nhiên", "S1", "Sinh viên 1", "Lớp A", "Thiếu 3 TC", "Chưa rớt môn nào trong khối"]);
});

const studying = (courseCode: string, credits: number, extra: object = {}) =>
  course(courseCode, { credits, requirementType: "elective", status: "NO_SCORE", isCurrentlyStudying: true, ...extra });
const shortBlock = (short: number, courses: ReturnType<typeof course>[]) =>
  stuckHoldings({ programCode: "P", failedCourses: [], missingRequiredCourses: [], electiveGroups: [block("A6:9", short, { courses })] });

test("a short elective block is not held when the credits being studied or awaiting a result would fill it", () => {
  assert.deepEqual(shortBlock(3, [studying("E1", 3)]), []);
  assert.deepEqual(shortBlock(3, [studying("E1", 2), course("E2", { credits: 2, status: "NO_SCORE", hasPendingAttempt: true })]), []);
});

test("a student studying too few elective credits still needs the rest", () => {
  const [part] = shortBlock(6, [studying("E1", 2)]);
  assert.deepEqual([part.shortCredits, part.pendingCredits], [6, 2]);
  assert.deepEqual(stuckExportTable("HK", "K", stuckRows([student(1, [part])])).extraSheets?.[0].rows.map(row => row.state),
    ["Thiếu 6 TC, đang học hoặc chờ điểm 2 TC"]);
});

test("passed courses being improved and failed courses not retaken fill nothing", () => {
  const [none] = shortBlock(3, [studying("E1", 3, { status: "PASSED" }), course("E2")]);
  assert.deepEqual([none.shortCredits, none.pendingCredits], [3, undefined]);
});

test("rows of a block shared by all programs carry one block key; a specialization block stays with its specialization", () => {
  const keys = (programCode: string, group: string) => {
    const [row] = stuckRows([student(1, stuckHoldings({ programCode, failedCourses: [], missingRequiredCourses: [], electiveGroups: [block(group, 3)] }))]);
    return [row.blockKey, row.specialization];
  };
  assert.deepEqual(keys("CQ22CT-PM", "A6:9"), ["A6", undefined]);
  assert.deepEqual(keys("CQ23CT-MMT", "A6:9"), ["A6", undefined]);
  assert.deepEqual(keys("CQ22CT-PM", "B2:25"), ["B2:Kỹ thuật phần mềm", "Kỹ thuật phần mềm"]);
  assert.deepEqual(keys("CQ22CT-MMT", "B2:25"), ["B2:Mạng máy tính", "Mạng máy tính"]);
  assert.deepEqual(keys("P", "A6:9"), ["elective:P:A6:9", undefined]);
});

const failedElective = (courseCode: string, extra: object = {}) => course(courseCode, { requirementType: "elective", ...extra });

test("a short elective block says which of its courses the student failed or missed", () => {
  const [held] = stuckHoldings({ programCode: "P", missingRequiredCourses: [],
    failedCourses: [failedElective("E2", { failedByAbsence: true }), failedElective("E3"), failedElective("KHAC")],
    electiveGroups: [block("A6:9", 3, { courses: [choice("E1", "Môn A"), choice("E2", "Môn B"), choice("E3", "Môn C")] })] });
  assert.deepEqual(held.failed, [{ code: "E2", absent: true }, { code: "E3" }]);
  assert.deepEqual(stuckRows([student(1, [held])])[0].students[0].failed, held.failed);
});

test("the export names the courses to retake, and sums a shared block over every program that is short of it", () => {
  const holdings = (programCode: string, failed: ReturnType<typeof course>[]) => stuckHoldings({ programCode, missingRequiredCourses: [], failedCourses: failed,
    electiveGroups: [block("A6:9", 3, { courses: [choice("E1", "Môn A"), choice("E2", "Môn B")] })] });
  const table = stuckExportTable("HK", "K", stuckRows([
    student(1, holdings("CQ22CT-PM", [failedElective("E1"), failedElective("E2", { failedByAbsence: true })])),
    student(2, holdings("CQ23CT-MMT", [])),
  ]));
  assert.deepEqual(table.extraSheets?.[0].rows.map(row => [row.studentCode, row.retake]).sort(), [["S1", "Môn A; Môn B (VT)"], ["S2", "Chưa rớt môn nào trong khối"]]);
  assert.deepEqual(table.summary, [["Tự chọn: Toán học, Tin học, Khoa học tự nhiên", 2]]);
});

test("registrations still waiting for scores are not read as falling behind", () => {
  const waiting = attempt("MOT", { academicYear: "2026-2027", scoreStatus: "pending", notScore: true, isPass: null, letterCode: null });
  const judge = (grades: StudentGradeAttempt[], semesterNo = 7) => evaluateStudentTrainingProgress({
    student: { id: "s", studentCode: "S1", fullName: "Sinh viên 1", classCode: "L", cohortCode: "K47", programCode: "TEST" },
    timeline: { currentAcademicYear: "2026-2027", currentTermCode: "HK01", expectedYear: 4, expectedSemester: "HK1", expectedSemesterNo: semesterNo },
    curriculum: [lesson("MOT", 1), lesson("HAI", 2)], grades,
  }).scheduleProgress;
  const unjudged = judge([waiting]);
  assert.equal(unjudged.progressStatus, "UNKNOWN");
  assert.match(unjudged.statusReason ?? "", /chờ điểm/);
  assert.equal(judge([waiting, attempt("HAI")]).progressStatus, "BEHIND");
  assert.equal(judge([waiting], 1).progressStatus, "ON_TRACK");
});

test("a student waiting for transfer recognition holds nothing back", () => {
  const owed = { programCode: "CQ23CT", failedCourses: [course("A")], missingRequiredCourses: [course("B", { attemptCount: 0 })], electiveGroups: [] };
  assert.equal(stuckHoldings(owed).length, 2);
  assert.deepEqual(stuckHoldings({ ...owed, awaitingTransferCredit: true }), []);
});
