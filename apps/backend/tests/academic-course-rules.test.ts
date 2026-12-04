import assert from "node:assert/strict";
import test from "node:test";
import { assessCertificateRequirements, courseOutcome, warningCourseOutcome, sourcePassOutcome, curriculumElectiveGroup, type CertificateAttempt } from "../lib/academic-course-rules";
import { calculateAssessmentTermFailedCredits } from "../lib/services/academic-warning-capabilities";
import { evaluateProgress } from "../lib/services/training-progress";
import { gradeImportRowKey, GradesService } from "../lib/services/grades";
import { calculateAcademicDebt } from "../lib/services/academic-debt";
import { evaluateStudentTrainingProgress } from "../lib/services/student-training-progress";
import { semesterProgressDisplay } from "../../frontend/lib/semester-progress-display";
import { assessTeachingSemester, teachingSemesterCredits } from "../lib/semester-teaching-requirements";

const pass = (courseCode: string, credits = 1): CertificateAttempt & { courseCode: string } => ({ courseCode, credits, isPass: true, scoreStatus: "graded", letterCode: "D" });

test("explicit School IsPass with NotScore=false settles the outcome without inventing numeric grades", () => {
  for (const [IsPass, expected] of [["", "failed"], ["x", "passed"]] as const) {
    const grade = { sourcePayload: { IsPass, NotScore: "0" }, isPass: false, notScore: false, scoreStatus: "unknown", score10: null, score4: null };
    const before = JSON.stringify(grade);
    assert.equal(courseOutcome(grade), expected);
    assert.equal(courseOutcome({ ...grade, notScore: true, scoreStatus: "pending" }), "pending");
    assert.equal(courseOutcome({ ...grade, sourcePayload: { IsPass: null, NotScore: "0" } }), "unknown");
    const ratio = calculateAssessmentTermFailedCredits("t", [{ offeringId: "o", academicTermId: "t", credits: 3,
      scoreStatus: "unknown", hasFinalGrade: false, isPass: IsPass === "x", notScore: false }]);
    assert.equal(ratio.dataStatus, "COMPLETE");
    assert.equal(ratio.failedCredits, IsPass === "x" ? 0 : 3);
    assert.equal(JSON.stringify(grade), before);
  }
});

test("VT credit outcomes use source IsPass and do not fabricate numeric grades", () => {
  for (const [marker, expected] of [["", false], ["x", true], ["0", false], [false, false], [true, true]] as const) assert.equal(sourcePassOutcome({ IsPass: marker }), expected);
  for (const payload of [{}, { IsPass: null }, { IsPass: "unexpected" }, null]) assert.equal(sourcePassOutcome(payload), null);
  const vt = { specialCode: "VT", scoreStatus: "special", notScore: false, isPass: sourcePassOutcome({ IsPass: "" }), score10: null, score4: null };
  const before = JSON.stringify(vt);
  assert.equal(warningCourseOutcome(vt), "failed");
  assert.equal(warningCourseOutcome({ ...vt, isPass: true }), "passed");
  assert.equal(warningCourseOutcome({ ...vt, notScore: true }), "failed");
  assert.equal(warningCourseOutcome({ ...vt, isPass: null }), "unknown");
  assert.equal(JSON.stringify(vt), before);
  const courses = [{ courseId: "academic", courseCode: "HP1", courseName: "Academic", credits: 4, requirementType: "mandatory", semesterNo: 1 }];
  const attempt = { ...vt, courseCode: "HP1", credits: 4 };
  const debt = calculateAcademicDebt([attempt, attempt], courses, "CQ22CT-PM");
  assert.equal(debt.dataStatus, "COMPLETE");
  assert.equal(debt.accumulatedDebtCredits, 4);
  assert.equal(debt.reasonCode, null);
  const settled = calculateAcademicDebt([attempt, { ...pass("HP1", 4), credits: 4 }], courses, "CQ22CT-PM");
  assert.equal(settled.accumulatedDebtCredits, 0);
  const ratioAttempt = { ...attempt, offeringId: "vt", academicTermId: "t", hasFinalGrade: false };
  const ratio = calculateAssessmentTermFailedCredits("t", [ratioAttempt, ratioAttempt]);
  assert.equal(ratio.dataStatus, "COMPLETE");
  assert.equal(ratio.failedCreditRatio, 1);
  assert.equal(ratio.absenceCourseCount, 1);
  assert.equal(ratio.failedCredits, 4);
  assert.equal(calculateAssessmentTermFailedCredits("t", [{ ...ratioAttempt, isPass: true }]).failedCreditRatio, 0);
  assert.equal(calculateAssessmentTermFailedCredits("t", [{ ...ratioAttempt, notScore: true }]).dataStatus, "COMPLETE");
  assert.equal(calculateAssessmentTermFailedCredits("t", [{ ...ratioAttempt, isPass: null }]).dataStatus, "PARTIAL");
});

const planCourse = (code: string, credits: number, requirementType = "elective", status = "PASSED") => ({ courseId: code, courseCode: code, courseName: code, credits, requirementType, status, semesterNo: 2 });
const semester2Pool = [planCourse("20TN1202",4,"mandatory"),planCourse("20CT1202",4,"mandatory"),planCourse("LC1102D",2,"mandatory"),
  planCourse("20CT1103",3),planCourse("20CT1203",3),planCourse("20TN1201",3,"elective","NOT_COMPLETED"),planCourse("TC1002D",1,"conditional")];

test("HK2 screenshot: 10 compulsory + 6 elective credits is 16/16, with GDTC separate", () => {
  const semester = evaluateStudentTrainingProgress({
    student:{id:"s",studentCode:"s",fullName:"Test",classCode:null,cohortCode:"K46",programCode:"CQ22CT-PM"},
    curriculum:semester2Pool,grades:semester2Pool.filter(c=>c.status==='PASSED').map(c=>({...pass(c.courseCode,c.credits),academicYear:'2022-2023',termCode:'HK02'})),
    rules:{requiredTotalCredits:150,requiredElectiveCredits:46},
    timeline:{currentAcademicYear:"2026-2027",currentTermCode:"HK01",expectedYear:5,expectedSemester:"HK1",expectedSemesterNo:9},
  }).semesters.find(s=>s.semesterNo===2)!;
  assert.equal(semester.plannedCredits,16);
  assert.equal(semester.completedCredits,16);
  assert.equal(semester.electivePlannedCredits,6);
  assert.equal(semester.remainingCredits,0);
  assert.equal(semesterProgressDisplay(semester).label,'Đạt kỳ');
  assert.equal(semester.courses.find(c=>c.courseCode==='TC1002D')?.status,'PASSED');
});

test("all teaching-plan quotas cover semesters 1–9 and specialization is not guessed", () => {
  assert.deepEqual(Array.from({length:9},(_,i)=>teachingSemesterCredits(i+1,'CQ22CT-PM')),[13,16,18,16,16,19,18,18,18]);
  assert.equal(teachingSemesterCredits(6,'CQ23CT-MMT'),17);
  assert.equal(teachingSemesterCredits(6,'CQ24CT-KHDL'),16);
  assert.equal(teachingSemesterCredits(6,'CQ24CT'),null);
  assert.equal(teachingSemesterCredits(7,'CQ23CT'),null);
  assert.equal(teachingSemesterCredits(2,'CQ26CT'),null);
});

test("HK6 PM: extra branch electives cannot replace the Python supporting-group requirement", () => {
  const courses=[planCourse('20CT3101D',3,'mandatory'),planCourse('20CT3132D',3,'mandatory'),planCourse('20CT3103D',4,'mandatory'),
    planCourse('20CT3106D',3,'elective','FAILED'),planCourse('20CT3104D',3),planCourse('20CT3105D',3),planCourse('20CT3208',3)];
  const result=assessTeachingSemester(6,'CQ22CT-PM',courses)!;
  assert.equal(result.curriculumConfirmed,true);
  assert.equal(result.plannedCredits,19);
  assert.equal(courses.filter(c=>c.status==='PASSED').reduce((sum,c)=>sum+c.credits,0),19);
  assert.equal(result.remainingCredits,3);
  assert.equal(result.groups[0].remainingCredits,3);
});

test("a missing specialization pool is not completed at zero credits", () => {
  const result=evaluateStudentTrainingProgress({
    student:{id:'s',studentCode:'s',fullName:'Test',classCode:null,cohortCode:'K47',programCode:'CQ23CT'},
    curriculum:semester2Pool,grades:semester2Pool.filter(c=>c.status==='PASSED').map(c=>pass(c.courseCode,c.credits)),
    rules:{requiredTotalCredits:150,requiredElectiveCredits:46},
    timeline:{currentAcademicYear:'2026-2027',currentTermCode:'HK01',expectedYear:4,expectedSemester:'HK1',expectedSemesterNo:7},
  });
  const semester=result.semesters.find(s=>s.semesterNo===6)!;
  assert.equal(semester.status,'UNKNOWN');
  assert.equal(semester.plannedCredits,null);
  assert.equal(semesterProgressDisplay(semester).isCompleted,false);
  assert.equal(semesterProgressDisplay(semester).plannedCreditsLabel,'—');
  assert.equal(semesterProgressDisplay(semester).label,'Chưa thể kết luận');
});

test("K49 HK2 offers the PDF-confirmed blockchain elective without adding conditional credits", () => {
  const courses=[...semester2Pool.map(c=>({...c,status:c.requirementType==='elective'?'NOT_COMPLETED':c.status})),planCourse('25BC0001',3),planCourse('20CT1103',3)];
  const result=assessTeachingSemester(2,'CQ25CT',courses)!;
  assert.equal(result.curriculumConfirmed,true);
  assert.equal(result.plannedCredits,16);
  assert.equal(result.remainingCredits,0);
});

const semester4Courses = [
  {code:"20CT2201",credits:4,kind:"mandatory"}, {code:"20CT2203",credits:4,kind:"mandatory"},
  {code:"20CT2204",credits:3,kind:"mandatory"}, {code:"LC2102D",credits:2,kind:"mandatory"},
  {code:"20NV0002",credits:3,kind:"elective"}, {code:"20QT0006",credits:3,kind:"elective"}, {code:"20SP0001",credits:3,kind:"elective"},
].map(c=>({courseId:c.code,courseCode:c.code,courseName:c.code,credits:c.credits,requirementType:c.kind,semesterNo:4}));

function evaluateSemester4(grades: Parameters<typeof evaluateStudentTrainingProgress>[0]["grades"]) {
  return evaluateStudentTrainingProgress({
    student:{id:"s",studentCode:"s",fullName:"Test",classCode:null,cohortCode:"K46",programCode:"CQ22CT-PM"},
    curriculum:semester4Courses,grades,
    rules:{requiredTotalCredits:150,requiredElectiveCredits:46},
    timeline:{currentAcademicYear:"2026-2027",currentTermCode:"HK01",expectedYear:5,expectedSemester:"HK1",expectedSemesterNo:9},
    semesterPlans:new Map([[9,18]]),
  }).semesters.find(s=>s.semesterNo===4)!;
}

const semester4MandatoryPasses = semester4Courses.filter(c=>c.requirementType==='mandatory').map(c=>({courseCode:c.courseCode,isPass:true,scoreStatus:'graded',letterCode:'D'}));

test("HK4 screenshot: 13 mandatory credits plus 3/9 elective credits means 13/16 and a 3-credit deficit", () => {
  const failed = {courseCode:'20NV0002',isPass:false,scoreStatus:'graded',letterCode:'F'};
  const pending = {courseCode:'20SP0001',isPass:false,notScore:true,scoreStatus:'pending'};
  const sem = evaluateSemester4([...semester4MandatoryPasses,failed,pending]);
  assert.equal(sem.plannedCredits,16);
  assert.equal(sem.mandatoryCredits,13);
  assert.equal(sem.completedCredits,13);
  assert.equal(sem.remainingCredits,3);
  assert.equal(sem.status,'INCOMPLETE');
  const display = semesterProgressDisplay(sem);
  assert.equal(display.label,'Thiếu 3 TC tự chọn');
  assert.equal(display.isCompleted,false);
  assert.equal(sem.courses.find(c=>c.courseCode==='20NV0002')?.status,'FAILED');
  assert.equal(sem.courses.find(c=>c.courseCode==='20SP0001')?.status,'NO_SCORE');
});

test("HK4: a permitted alternative satisfies the elective quota without deleting another option's F", () => {
  const failed = {courseCode:'20NV0002',isPass:false,scoreStatus:'graded',letterCode:'F'};
  const sem = evaluateSemester4([...semester4MandatoryPasses,failed,{courseCode:'20SP0001',isPass:true,scoreStatus:'graded',letterCode:'D'}]);
  assert.equal(sem.completedCredits,16);
  assert.equal(sem.remainingCredits,0);
  assert.equal(sem.status,'COMPLETED');
  const display = semesterProgressDisplay(sem);
  assert.equal(display.isCompleted,true);
  assert.equal(display.label,'Đạt kỳ');
  assert.equal(sem.courses.find(c=>c.courseCode==='20NV0002')?.countedLetterCode,'F');
  assert.equal(sem.failedCourses,1);
});

test("HK4: extra electives cannot replace an unpassed compulsory course or render a zero-credit debt badge", () => {
  const grades = semester4MandatoryPasses.filter(g=>g.courseCode!=='20CT2204');
  const sem = evaluateSemester4([...grades,...['20SP0001','20QT0006'].map(courseCode=>({courseCode,isPass:true,scoreStatus:'graded',letterCode:'D'}))]);
  assert.equal(sem.completedCredits,16);
  assert.equal(sem.remainingCredits,3);
  const display = semesterProgressDisplay(sem);
  assert.equal(display.isCompleted,false);
  assert.equal(display.label,'Nợ môn bắt buộc');
  assert.equal(display.remainingCredits,3);
});

test("K44 requirement assessment stays independent of the visible semester credit totals", () => {
  const curriculum = [
    {courseId:"mandatory",courseCode:"M",courseName:"Compulsory before final",credits:86,requirementType:"mandatory",semesterNo:8},
    {courseId:"final",courseCode:"FINAL",courseName:"Final",credits:18,requirementType:"mandatory",semesterNo:9},
    ...[["20CT1103",9,3],["20QT0001",6,4],["20CT4104D",25,8],["20CT3107D",6,6]].map(([code,credits,semester]) => ({courseId:String(code),courseCode:String(code),courseName:String(code),credits:Number(credits),requirementType:"elective",semesterNo:Number(semester)})),
  ];
  const result = evaluateStudentTrainingProgress({
    student:{id:"s",studentCode:"s",fullName:"Test",classCode:null,cohortCode:"K46",programCode:"CQ22CT-PM"},
    curriculum,grades:curriculum.filter(c=>c.semesterNo<9).map(c=>({courseCode:c.courseCode,isPass:true,scoreStatus:"graded"})),
    rules:{requiredTotalCredits:150,requiredElectiveCredits:46},
    timeline:{currentAcademicYear:"2026-2027",currentTermCode:"HK01",expectedYear:5,expectedSemester:"HK1",expectedSemesterNo:9},
    semesterPlans:new Map([[9,18]]),
  });
  const pastSemesters = result.semesters.filter(semester => semester.semesterNo < 9);
  assert.equal(result.scheduleProgress.expectedCreditsToDate, pastSemesters.reduce((sum, semester) => sum + (semester.plannedCredits ?? semester.requiredCredits), 0));
  assert.equal(result.scheduleProgress.earnedCreditsToDate, pastSemesters.reduce((sum, semester) => sum + semester.completedCredits, 0));
  assert.equal(result.scheduleProgress.expectedElectiveCredits,46);
  assert.equal(result.scheduleProgress.progressStatus,"ON_TRACK");
  assert.equal(result.scheduleProgress.currentPlanCredits,18);
});

test("missing degree-total configuration cannot create a two-credit deficit after every elective block is satisfied", () => {
  const curriculum = [
    { courseId: "mandatory", courseCode: "M", courseName: "Academic compulsory", credits: 86, requirementType: "mandatory", semesterNo: 8 },
    { courseId: "final", courseCode: "FINAL", courseName: "Final semester", credits: 18, requirementType: "mandatory", semesterNo: 9 },
    ...[["20CT1103", 9, 3], ["20QT0001", 9, 4], ["20CT4104D", 28, 8], ["20CT3107D", 6, 6]].map(([code, credits, semesterNo]) => ({
      courseId: String(code), courseCode: String(code), courseName: String(code), credits: Number(credits), requirementType: "elective", semesterNo: Number(semesterNo),
    })),
  ];
  const input = {
    student: { id: "s", studentCode: "s", fullName: "Test", classCode: null, cohortCode: "K46", programCode: "CQ22CT-PM" },
    curriculum,
    grades: curriculum.filter(course => course.semesterNo < 9).map(course => ({ courseCode: course.courseCode, isPass: true, scoreStatus: "graded" })),
    timeline: { currentAcademicYear: "2026-2027", currentTermCode: "HK01", expectedYear: 5, expectedSemester: "HK1", expectedSemesterNo: 9 },
    semesterPlans: new Map([[1, 13], [2, 16], [3, 18], [4, 16], [5, 16], [6, 19], [7, 18], [8, 18], [9, 18]]),
  };
  const result = evaluateStudentTrainingProgress(input);
  assert.equal([...input.semesterPlans].filter(([semester]) => semester < 9).reduce((sum, [, credits]) => sum + credits, 0), 134);
  assert.equal(result.summary.requiredCredits, null);
  assert.equal(result.scheduleProgress.expectedCreditsToDate, 134);
  assert.equal(result.scheduleProgress.earnedCreditsToDate, 138);
  assert.equal(result.scheduleProgress.expectedElectiveCredits, 46);
  assert.equal(result.scheduleProgress.creditDifference, 4);
  assert.equal(result.scheduleProgress.creditDifferenceText, "Cao hơn kế hoạch 4 TC");
  assert.equal(result.scheduleProgress.isAhead, true);
  assert.equal(result.summary.completedCredits, 132);
  assert.equal(result.scheduleProgress.overdueCredits, 0);
  assert.equal(result.scheduleProgress.progressStatus, "ON_TRACK");
  assert.equal(result.scheduleProgress.electiveCreditDeficit, 0);

  // Surplus in another block must never conceal a real elective shortfall.
  const missingElective = evaluateStudentTrainingProgress({ ...input, grades: input.grades.filter(grade => grade.courseCode !== "20CT3107D") });
  assert.equal(missingElective.scheduleProgress.progressStatus, "BEHIND");
  assert.equal(missingElective.scheduleProgress.electiveCreditDeficit, 6);
  assert.match(missingElective.scheduleProgress.statusReason ?? "", /Thiếu 6 TC tự chọn/);
  // The block that is short is named, with the semester it fell due; blocks that are met owe nothing.
  const dueShortfalls = missingElective.electiveGroups.filter(group => group.dueShortfallCredits > 0);
  assert.deepEqual(dueShortfalls.map(group => [group.code, group.dueShortfallCredits, group.dueSemesterNo]), [["B3:6", 6, 6]]);
  assert.deepEqual(result.electiveGroups.filter(group => group.dueShortfallCredits > 0), []);
  assert.equal(missingElective.scheduleProgress.creditDifference, -2);
  assert.equal(missingElective.scheduleProgress.overdueCredits, 6);
  const missingMandatory = evaluateStudentTrainingProgress({ ...input, grades: input.grades.filter(grade => grade.courseCode !== "M") });
  assert.equal(missingMandatory.scheduleProgress.progressStatus, "BEHIND");
  assert.equal(missingMandatory.scheduleProgress.missingRequiredCredits, 86);

  const surplusWithMissingBlock = evaluateStudentTrainingProgress({
    ...input,
    curriculum: input.curriculum.map(course => course.courseCode === "20QT0001" ? { ...course, credits: 15 } : course),
    grades: input.grades.filter(grade => grade.courseCode !== "20CT3107D"),
  });
  assert.equal(surplusWithMissingBlock.scheduleProgress.creditDifference, 4);
  assert.equal(surplusWithMissingBlock.scheduleProgress.progressStatus, "BEHIND");
  assert.equal(surplusWithMissingBlock.scheduleProgress.overdueCredits, 6);

  const retakesAndPending = evaluateStudentTrainingProgress({
    ...input,
    curriculum: [...input.curriculum, { courseId: "qp", courseCode: "QP2101D", courseName: "GDQP", credits: 3, requirementType: "conditional", semesterNo: 1 }],
    grades: [...input.grades, input.grades[0], { courseCode: "QP2101D", isPass: true, scoreStatus: "graded" }, { courseCode: "FINAL", isPass: false, scoreStatus: "pending" }],
  });
  assert.equal(retakesAndPending.scheduleProgress.earnedCreditsToDate, 138);
  assert.equal(retakesAndPending.scheduleProgress.creditDifference, 4);
});

test("GDQP requires all four distinct parts, accepts PDF/API credit differences and retakes cannot fill a missing part", () => {
  const attempts = [pass("QP2101D", 3), pass("QP2102D", 2), pass("QP2103D", 1.5), pass("QP2104D", 2)];
  assert.equal(assessCertificateRequirements(attempts).defense.status, "PASSED");
  assert.equal(assessCertificateRequirements([...attempts.slice(0, 3), pass("QP2101D", 3)]).defense.status, "NOT_PASSED");
});

test("GDTC recognizes three one-credit requirements and deduplicates alternatives/retakes", () => {
  const attempts = [pass("25TC1001"), pass("TC1001D"), pass("25TC2001"), pass("25TC2002")];
  assert.equal(assessCertificateRequirements(attempts).physical.status, "NOT_PASSED");
  assert.equal(assessCertificateRequirements(attempts).physical.recognizedCredits, 2);
  assert.equal(assessCertificateRequirements([...attempts, pass("25TC3003")]).physical.status, "PASSED");
  assert.equal(assessCertificateRequirements([pass("TC1001D", 0), pass("TC1002C"), pass("TC2003D")]).physical.status, "NOT_PASSED");
});

test("VT respects IsPass despite a pending flag; a pending certificate requires all missing parts to be registered", () => {
  const vt = { courseCode: "QP2104D", isPass: true, notScore: true, scoreStatus: "pending", specialCode: "VT" };
  assert.equal(courseOutcome(vt), "passed");
  const attempts = [pass("QP2101D", 3), pass("QP2102D", 2), pass("QP2103D", 2)];
  assert.equal(assessCertificateRequirements([...attempts, vt]).defense.status, "PASSED");
  assert.equal(assessCertificateRequirements([...attempts, { courseCode: "QP2104D", notScore: true }]).defense.status, "PENDING");
});

test("semester registration and warning ratio exclude GDTC/GDQP but keep certificate-group completion", () => {
  const courses = [
    { courseId: "a", courseCode: "HP1", courseName: "Academic", credits: 3, requirementType: "mandatory", choiceGroupCode: null, isRegistrationRequired: true },
    { courseId: "p", courseCode: "25TC3001", courseName: "GDTC", credits: 1, requirementType: "elective", choiceGroupCode: "PHYSICAL:1", isRegistrationRequired: false },
  ];
  const result = evaluateProgress(courses, courses, false);
  assert.equal(result.mandatoryRegisteredCredits, 3);
  assert.equal(result.registeredElectiveCredits, 0);
  assert.equal(result.choiceGroupResults[0].status, "pass");
  const failed = calculateAssessmentTermFailedCredits("t", courses.map((c) => ({ offeringId: c.courseId, academicTermId: "t", credits: c.credits, courseCode: c.courseCode, scoreStatus: "graded", hasFinalGrade: true, isPass: false })));
  assert.equal(failed.registeredCredits, 3);
  assert.equal(failed.failedCredits, 3);
});

test("blank source IDs do not merge different courses", () => {
  const row = { StudentID: "S", StudyProgramID: "P", CurriculumID: "QP2101D", StudyUnitID: "", ScheduleStudyUnitID: "", Credits: "3" };
  assert.notEqual(gradeImportRowKey("2023-2024", "HK01", row), gradeImportRowKey("2023-2024", "HK01", { ...row, CurriculumID: "QP2102D" }));
});

test("failed, VT and pending conditional courses never make academic debt or semester ratio incomplete", () => {
  const conditional = [
    { courseCode: "QP2101D", courseName: "Giáo dục quốc phòng", credits: 3, scoreStatus: "graded", isPass: false, letterCode: "F" },
    { courseCode: "TC1002D", courseName: "Giáo dục thể chất", credits: 1, scoreStatus: "special", specialCode: "VT", isPass: false },
    { courseCode: "25TC3001", courseName: "Giáo dục thể chất", credits: 1, scoreStatus: "pending", notScore: true },
  ];
  const attempts = [{ courseCode: "HP1", courseName: "Academic", credits: 3, scoreStatus: "graded", isPass: false, letterCode: "F" }, ...conditional];
  const debt = calculateAcademicDebt(attempts, [{ courseId: "academic", courseCode: "HP1", courseName: "Academic", credits: 3, requirementType: "mandatory", semesterNo: 1 }], "CQ22CT-PM");
  assert.equal(debt.dataStatus, "COMPLETE");
  assert.equal(debt.reasonCode, null);
  assert.equal(debt.accumulatedDebtCredits, 3);
  assert.deepEqual(debt.outstandingCourses, ["HP1"]);
  const ratio = calculateAssessmentTermFailedCredits("t", attempts.map((attempt, index) => ({ ...attempt, offeringId: String(index), academicTermId: "t", hasFinalGrade: attempt.scoreStatus === "graded", isPass: attempt.isPass ?? null })));
  assert.equal(ratio.dataStatus, "COMPLETE");
  assert.equal(ratio.registeredCredits, 3);
  assert.equal(ratio.failedCreditRatio, 1);
  assert.deepEqual(ratio.reasonCodes, []);
});

test("conflicting programs for the same source attempt are rejected before any database write", async () => {
  const row = { StudentID: "S", CurriculumID: "HP1", StudyUnitID: "U", ScheduleStudyUnitID: "V", Credits: "3", CurriculumName: "Course" };
  await assert.rejects(GradesService.importGrades([{ NamHoc: "2025-2026", DanhSachDiem: [{ HocKy: "HK01", DanhSachDiemHK: [
    { ...row, StudyProgramID: "CQ23CT-PM" }, { ...row, StudyProgramID: "CQ23CT-MMT" },
  ] }] }]), (error: unknown) => error instanceof Error && "code" in error && error.code === "AMBIGUOUS_GRADE_ATTEMPT");
});

test("debt is computed at the supplied cutoff; pending retake retains F, summer D clears it", () => {
  const courses = [{ courseId: "1", courseCode: "HP1", courseName: "Academic", credits: 3, requirementType: "mandatory", semesterNo: 1 }];
  const failed = { courseCode: "HP1", credits: 3, isPass: false, scoreStatus: "graded", letterCode: "F" };
  assert.equal(calculateAcademicDebt([failed], courses, "CQ22CT-PM").accumulatedDebtCredits, 3);
  assert.equal(calculateAcademicDebt([failed, { courseCode: "HP1", credits: 3, notScore: true }], courses, "CQ22CT-PM").accumulatedDebtCredits, 3);
  assert.equal(calculateAcademicDebt([failed, pass("HP1", 3) as typeof failed], courses, "CQ22CT-PM").accumulatedDebtCredits, 0);
  assert.equal(failed.letterCode, "F");
});

test("failed courses outside the current curriculum create no debt; extra credits in one block do not settle another", () => {
  const courses = [
    { courseId: "a", courseCode: "20CT1103", courseName: "A6 elective", credits: 9, requirementType: "elective", semesterNo: 1 },
    { courseId: "b", courseCode: "20QT0001", courseName: "A7 elective", credits: 3, requirementType: "elective", semesterNo: 1 },
  ];
  const debt = calculateAcademicDebt([pass("20CT1103", 9) as { courseCode: string; credits: number }, { courseCode: "20QT0001", credits: 3, isPass: false, scoreStatus: "graded", letterCode: "F", score4: 0 }], courses, "CQ22CT-PM");
  assert.equal(debt.accumulatedDebtCredits, 3);
  const unknown = calculateAcademicDebt([{ courseCode: "OTHER", credits: 3, isPass: false, scoreStatus: "graded", letterCode: "F" }], courses, "CQ22CT-PM");
  assert.equal(unknown.dataStatus, "COMPLETE");
  assert.equal(unknown.accumulatedDebtCredits, 0);
  assert.equal(calculateAcademicDebt([{ courseCode: "OTHER", credits: 3, scoreStatus: "unknown" }], courses, "CQ22CT-PM").dataStatus, "PARTIAL");
});

test("K49 blockchain elective is recognized in A6 without being applied to older programs", () => {
  assert.equal(curriculumElectiveGroup("25BC0001", "CQ25CT"), "A6:9");
  assert.equal(curriculumElectiveGroup("25BC0001", "CQ25CT-PM"), "A6:9");
  assert.equal(curriculumElectiveGroup("25BC0001", "CQ24CT"), null);
  assert.equal(curriculumElectiveGroup("25BC0001", "CQ26CT"), null);
});

test("K49 progress recognizes passed blockchain credits and keeps its original course code", () => {
  const curriculum = [...semester2Pool, planCourse("25BC0001", 3), { ...planCourse("20TN2102", 3), semesterNo: 3 }];
  const result = evaluateStudentTrainingProgress({
    student: { id: "k49", studentCode: "k49", fullName: "K49", classCode: null, cohortCode: "K49", programCode: "CQ25CT" },
    curriculum,
    grades: [...semester2Pool.filter(c => c.status === "PASSED"), planCourse("25BC0001", 3)]
      .map(c => ({ ...pass(c.courseCode, c.credits), academicYear: "2025-2026", termCode: "HK02" })),
    rules: { requiredTotalCredits: 150, requiredElectiveCredits: 46 },
    timeline: { currentAcademicYear: "2026-2027", currentTermCode: "HK01", expectedYear: 2, expectedSemester: "HK1", expectedSemesterNo: 3 },
  });
  const group = result.electiveGroups.find(g => g.code === "A6:9")!;
  assert.equal(group.requiredCredits, 9);
  assert.equal(group.passedCredits, 9);
  assert.equal(group.creditedCredits, 9);
  assert.equal(group.courses.find(c => c.courseCode === "25BC0001")?.credits, 3);
  assert.equal(result.electiveGroups.some(g => g.code === "CHUNG"), false);
  assert.equal(result.warnings.some(w => w.includes("UNKNOWN_REQUIREMENT")), false);
  assert.equal(result.scheduleProgress.progressStatus, "ON_TRACK");
  assert.equal(result.semesters.find(s => s.semesterNo === 2)?.completedCredits, 19);
});

test("failed or pending blockchain attempts do not satisfy the A6 credit minimum", () => {
  const curriculum = [...semester2Pool, planCourse("25BC0001", 3)];
  for (const outcome of ["failed", "pending"] as const) {
    const result = evaluateStudentTrainingProgress({
      student: { id: "k49", studentCode: "k49", fullName: "K49", classCode: null, cohortCode: "K49", programCode: "CQ25CT" },
      curriculum,
      grades: [
        ...semester2Pool.filter(c => c.status === "PASSED").map(c => pass(c.courseCode, c.credits)),
        { courseCode: "25BC0001", credits: 3, scoreStatus: outcome === "failed" ? "graded" : "pending", isPass: false,
          score10: outcome === "failed" ? 3 : null, letterCode: outcome === "failed" ? "F" : null, notScore: outcome === "pending" },
      ],
      rules: { requiredTotalCredits: 150, requiredElectiveCredits: 46 },
      timeline: { currentAcademicYear: "2026-2027", currentTermCode: "HK01", expectedYear: 2, expectedSemester: "HK1", expectedSemesterNo: 3 },
    });
    assert.equal(result.electiveGroups.find(g => g.code === "A6:9")?.passedCredits, 6);
    assert.equal(result.electiveGroups.find(g => g.code === "A6:9")?.remainingCredits, 3);
    assert.equal(result.scheduleProgress.progressStatus, "BEHIND");
    assert.equal(result.semesters.find(s => s.semesterNo === 2)?.completedCredits, 16);
  }
});

// QĐ600 Điều 13.6: a repeated or improved course counts once, with its highest result.
test("a repeated course shows its highest result, not the last one", () => {
  const graded = (courseCode: string, academicYear: string, score10: number, score4: number, letterCode: string) =>
    ({ courseCode, academicYear, termCode: "HK02", score10, score4, letterCode, isPass: score10 >= 4, scoreStatus: "graded" });
  const pending = { courseCode: "LC2102D", academicYear: "2026-2027", termCode: "HK01", isPass: false, notScore: true, scoreStatus: "pending" };
  const sem = evaluateSemester4([
    graded("20CT2201", "2024-2025", 6.3, 2, "C"), graded("20CT2201", "2025-2026", 0.7, 0, "F"),
    graded("20CT2203", "2024-2025", 4.5, 1, "D"), graded("20CT2203", "2025-2026", 8, 3, "B"),
    graded("20CT2204", "2024-2025", 3, 0, "F"), graded("20CT2204", "2025-2026", 1, 0, "F"),
    graded("LC2102D", "2024-2025", 7, 3, "B"), pending,
    graded("20NV0002", "2024-2025", 2, 0, "F"), { ...pending, courseCode: "20NV0002" },
  ]);
  const shown = (code: string) => {
    const c = sem.courses.find(course => course.courseCode === code)!;
    return [c.status, c.countedScore10, c.countedScore4, c.countedLetterCode, c.passedAcademicYear];
  };
  assert.deepEqual(shown("20CT2201"), ["PASSED", 6.3, 2, "C", "2024-2025"]);
  assert.deepEqual(shown("20CT2203"), ["PASSED", 8, 3, "B", "2024-2025"]);
  assert.deepEqual(shown("20CT2204"), ["FAILED", 3, 0, "F", null]);
  assert.deepEqual(shown("LC2102D"), ["PASSED", 7, 3, "B", "2024-2025"]);
  // A failed course being retaken stays blank until the new result arrives.
  assert.deepEqual(shown("20NV0002"), ["NO_SCORE", null, null, null, null]);
});
