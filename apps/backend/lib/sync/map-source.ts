import { createHash } from "node:crypto";
import { isOfficialWarningDecision } from "../academic-decision-classifier.cjs";
import { sourceGradeStatus } from "../source-grade-status.cjs";
import { TABLE_ORDER, type SourceDataset, type SourceRow, type SyncTable } from "./dataset";
import type { SourceData, SourceRecord } from "./source-fetch";
import { clean, marker, normalizeTerm, nullable, parseDate, parseInteger, parseNumber, validYear } from "./values";

type Refs = SourceRow["refs"];
const canonical = (value: unknown): string => value && typeof value === "object" && !Array.isArray(value)
  ? `{${Object.keys(value as object).sort().map(key => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`).join(",")}}`
  : Array.isArray(value) ? `[${value.map(canonical).join(",")}]` : JSON.stringify(value) ?? "null";
const sha256 = (value: unknown) => createHash("sha256").update(canonical(value)).digest("hex");
const isConditionalCourse = (code: unknown, name: unknown) =>
  /^(?:QP\d|(?:25)?TC\d|SHCD)/i.test(clean(code)) || /giáo dục (?:thể chất|quốc phòng)|sinh hoạt công dân/i.test(clean(name));
const termOrder = (termCode: string) => Number(termCode.slice(-1));
const termCodeOf = (value: unknown) => { try { return normalizeTerm(value); } catch { return null; } };

function cohortForClass(classCode: string) {
  const match = classCode.match(/K(\d{2})/);
  if (!match) throw new Error(`Cannot derive cohort from class ${classCode}`);
  const startYear = 1976 + Number(match[1]);
  return { code: `K${match[1]}`, name: `Khóa ${Number(match[1])} (${startYear}-${startYear + 4})` };
}

function scoreParts(value: unknown, max: number) {
  const text = clean(value).toUpperCase();
  if (!text) return { value: null, special: null };
  const number = Number(text.replace(",", "."));
  if (Number.isFinite(number) && number >= 0 && number <= max) return { value: number, special: null };
  return { value: null, special: text.slice(0, 16) };
}

/** Turns the source answers into rows keyed by natural key. Nothing is invented: curricula are exactly the source's. */
export function mapSource(source: SourceData): SourceDataset {
  const tables = Object.fromEntries(TABLE_ORDER.map(table => [table, new Map<string, SourceRow>()])) as Record<SyncTable, Map<string, SourceRow>>;
  const put = (table: SyncTable, key: string, data: Record<string, unknown>, refs: Refs = {}) => tables[table].set(key, { key, data, refs });
  const ref = (table: SyncTable, key: string): [SyncTable, string] => [table, key];

  for (const { classCode } of source.classResults) {
    const cohort = cohortForClass(classCode);
    if (!tables.cohorts.has(cohort.code)) put("cohorts", cohort.code, { sCohortCode: cohort.code, sCohortName: cohort.name });
    put("classes", classCode, { classId: classCode, className: classCode }, { cohortId: ref("cohorts", cohort.code) });
  }

  for (const item of source.students) {
    const code = clean(item.StudentID);
    const birthDate = parseDate(item.BirthDay);
    if (!birthDate) throw new Error(`Missing birth date for student ${code}`);
    put("students", code, {
      sStudentId: code, sFirstName: clean(item.FirstName), sLastName: clean(item.LastName),
      sFullName: clean(item.StudentNameWithoutID) || clean(item.StudentName) || `${clean(item.LastName)} ${clean(item.FirstName)}`.trim(),
      sBirthDate: birthDate, sBirthPlace: nullable(item.BirthPlace), sGender: nullable(item.Gender), sClassRoleId: parseInteger(item.ClassRoleID),
      sPermanentResidence: nullable(item.PermanentResidence), sIsInClass: item.IsInClass !== false,
      sClassStudentId: nullable(item.ClassStudentID), sStudyProgramId: nullable(item.StudyProgramID),
    });
  }

  // Programs: only codes the source gives curriculum rows or students for.
  const programSource = new Map<string, SourceRecord>();
  for (const row of source.curricula) { const code = clean(row.MaCTDT); if (code && !programSource.has(code)) programSource.set(code, row); }
  const studentPrograms = new Set(source.students.map(item => clean(item.StudyProgramID)));
  for (const code of source.programCodes) {
    if (!programSource.has(code) && !studentPrograms.has(code)) continue;
    const row = programSource.get(code) || {};
    put("trainingPrograms", code, { sProgramCode: code, sProgramName: clean(row.TenCTDT) || code, sDegreeLevel: clean(row.TrinhDoDaoTao) || "Đại học",
      sMajor: clean(row.ChuyenNganhDaoTao) || "Công nghệ thông tin", sStudyType: clean(row.HinhThucDaoTao) || "Chính quy", s_faculty_code: nullable(row.Khoa) });
  }

  const courseNames = new Map<string, string>();
  for (const row of source.curricula) { const code = clean(row.MaHP); if (code) courseNames.set(code, clean(row.TenHP) || code); }
  for (const { grade } of [...source.gradeRows, ...source.unscopedGradeRows]) {
    const code = clean(grade.CurriculumID);
    if (code && !courseNames.has(code)) courseNames.set(code, clean(grade.CurriculumNamePrint) || clean(grade.CurriculumName) || code);
  }
  for (const [code, name] of courseNames) put("courses", code, { sCourseCode: code, sCourseName: name });

  // A year known anywhere in the source always has its three standard terms.
  const years = new Set<string>();
  const seen = (year: unknown, term: unknown) => { if (validYear(year) && termCodeOf(term)) years.add(clean(year)); };
  for (const row of source.curricula) seen(row.YearStudy, row.TermID);
  for (const row of source.gradeRows) seen(row.yearCode, row.termCode);
  for (const row of source.conductRows) seen(row.yearCode, row.termCode);
  for (const row of [...source.decisions, ...source.feePolicies]) seen(row.YearStudy, row.TermID);
  const current = source.gradeRows.map(row => `${row.yearCode}|${row.termCode}`).filter(key => !key.endsWith("|HK03")).sort().at(-1);
  if (!current) throw new Error("No main academic term with source registrations was found");
  for (const year of [...years].sort()) {
    const isCurrentYear = current.startsWith(`${year}|`);
    put("academicYears", year, { sYearCode: year, status: isCurrentYear ? "open" : "draft", isCurrent: isCurrentYear });
    for (const code of ["HK01", "HK02", "HK03"]) {
      const key = `${year}|${code}`;
      put("academicTerms", key, { sTermCode: code, sTermName: code === "HK03" ? "Học kỳ hè" : `Học kỳ ${termOrder(code)}`, sTermOrder: termOrder(code),
        sIsSummer: code === "HK03", status: key === current ? "open" : "draft", isCurrent: key === current }, { academicYearId: ref("academicYears", year) });
    }
  }

  for (const row of source.curricula) {
    const program = clean(row.MaCTDT), course = clean(row.MaHP);
    if (!tables.trainingPrograms.has(program) || !tables.courses.has(course)) continue;
    const year = validYear(row.YearStudy) ? clean(row.YearStudy) : null;
    const term = termCodeOf(row.TermID);
    const semester = clean(row.HocKy).match(/(\d+)/);
    const termRef = year && term && tables.academicTerms.has(`${year}|${term}`) ? ref("academicTerms", `${year}|${term}`) : null;
    put("trainingProgramCourses", `${program}|${course}`, {
      sSemesterNo: semester ? Number(semester[1]) : 1, sCredits: parseInteger(row.STC, 1), sTheoryHours: parseNumber(row.LT, 0, 32767),
      sPracticeHours: parseNumber(row.TH, 0, 32767), sRequirementType: clean(row.BatBuoc) || "Bắt Buộc", sNote: nullable(row.GhiChu),
      sYearStudy: year, sTermId: term, sDepartmentCode: nullable(row.BoMon), sFacultyCode: nullable(row.Khoa),
      ...(termRef ? {} : { academicTermId: null }),
    }, { trainingProgramId: ref("trainingPrograms", program), courseId: ref("courses", course), ...(termRef ? { academicTermId: termRef } : {}) });
  }

  const registered: Array<{ student: string; program: string; period: string; credits: number }> = [];
  const summaries = new Map<string, { student: string; program: string; year: string; term: string; grade: SourceRecord }>();
  for (const item of source.gradeRows) {
    const grade = item.grade;
    const student = clean(grade.StudentID) || item.studentId;
    const course = clean(grade.CurriculumID);
    const termKey = `${item.yearCode}|${item.termCode}`;
    if (!tables.students.has(student) || !tables.academicTerms.has(termKey) || !tables.courses.has(course)) {
      throw new Error(`Cannot resolve grade dependencies for ${student}/${course}`);
    }
    const studyUnit = clean(grade.StudyUnitID), schedule = clean(grade.ScheduleStudyUnitID);
    const key = `${student}|${termKey}|${course}|${studyUnit}|${schedule}`;
    const previous = tables.studentCourseOfferings.get(key);
    if (previous && canonical(previous.data.sourcePayload) !== canonical(grade)) {
      throw new Error(`Conflicting source attempt for ${student}/${termKey}/${course}; reconciliation required`);
    }
    if (previous) continue;
    const credits = parseInteger(grade.Credits);
    const name = clean(grade.CurriculumNamePrint) || clean(grade.CurriculumName) || course;
    put("studentCourseOfferings", key, {
      sStudentId: student, sProgramCode: nullable(grade.StudyProgramID), sCurriculumId: course, sStudyUnitId: studyUnit, sScheduleStudyUnitId: schedule,
      sCourseName: name, sCourseNameEng: nullable(grade.EnglishCurriculumName), sCourseGroup: nullable(clean(grade.CurriculumGroupID).toUpperCase()),
      sCredits: credits, sourcePayload: grade, sourceMd5: nullable(grade.MD5),
    }, { studentId: ref("students", student), academicYearId: ref("academicYears", item.yearCode), academicTermId: ref("academicTerms", termKey), courseId: ref("courses", course) });

    const score10 = scoreParts(grade.DiemTK_10, 10), score4 = scoreParts(grade.DiemTK_4, 4);
    let letter = nullable(grade.DiemTK_Chu);
    let special: string | null = score10.special || score4.special;
    if (letter && (letter.toUpperCase() === "VT" || (score10.value == null && score4.value == null && letter.toUpperCase() !== "N/A"))) {
      special ||= letter.slice(0, 16);
      letter = null;
    }
    const notScore = marker(grade.NotScore);
    put("studentCourseGrades", key, {
      score10: score10.value, score4: score4.value, letterCode: letter, specialCode: special, isPass: marker(grade.IsPass), isGather: marker(grade.IsGather),
      notScore, notComputeAverageScore: marker(grade.NotComputeAverageScore), note: nullable(grade.Note),
      scoreStatus: sourceGradeStatus({ notScore, special, score10: score10.value, score4: score4.value, letter, isPass: marker(grade.IsPass) }),
      sourcePayload: grade, sourceMd5: nullable(grade.MD5),
    }, { offeringId: ref("studentCourseOfferings", key) });

    const program = clean(grade.StudyProgramID);
    const summaryKey = `${student}|${program}|${termKey}`;
    if (!summaries.has(summaryKey)) summaries.set(summaryKey, { student, program, year: item.yearCode, term: item.termCode, grade });
    if (!isConditionalCourse(course, name)) registered.push({ student, program, period: termKey, credits });
  }

  const unscopedCourse = (grade: SourceRecord) => nullable(grade.CurriculumID);
  for (const item of source.unscopedGradeRows) {
    const grade = item.grade;
    const student = clean(grade.StudentID) || item.studentId;
    if (!tables.students.has(student)) throw new Error(`Cannot resolve unscoped grade student ${student}`);
    const credits = parseNumber(grade.Credits, 0, 32767);
    put("unscopedGradeRecords", `${student}|${item.reason}|${sha256(grade)}`, {
      sStudentId: student, sCourseCode: unscopedCourse(grade), sCourseName: nullable(grade.CurriculumNamePrint) || nullable(grade.CurriculumName),
      sCredits: credits == null ? null : Math.trunc(credits), reason: item.reason, sourcePayload: grade, sourceMd5: nullable(grade.MD5),
    }, { studentId: ref("students", student) });
  }

  const conductByPeriod = new Map<string, { statusId: string | null; lastScore: number | null }>();
  for (const item of source.conductRows) {
    const record = item.record;
    const student = clean(record.StudentID);
    const termKey = `${item.yearCode}|${item.termCode}`;
    if (!tables.students.has(student) || !tables.academicTerms.has(termKey)) continue;
    const order = parseNumber(record.Orders, -32768, 32767);
    const row = {
      sStudentId: student, sClassStudentId: nullable(record.ClassStudentID) || item.classCode, orders: order == null ? null : Math.trunc(order),
      studentScore: parseNumber(record.StudentScore), classScore: parseNumber(record.ClassScore), departmentScore: parseNumber(record.DepartmentScore),
      statusId: nullable(record.StatusID), lastScore: parseNumber(record.LastScore), sourceUpdateDay: nullable(record.UpdateDay),
      sourceUpdateStaff: nullable(record.UpdateStaff), sourcePayload: record,
    };
    put("studentConductRecords", `${student}|${termKey}`, row,
      { studentId: ref("students", student), academicYearId: ref("academicYears", item.yearCode), academicTermId: ref("academicTerms", termKey) });
    conductByPeriod.set(`${student}|${termKey}`, row);
  }

  const latest = new Map<string, { key: string; period: string; grade: SourceRecord; student: string; program: string; year: string }>();
  for (const [key, summary] of summaries) {
    const { student, program, grade } = summary;
    const period = `${summary.year}|${summary.term}`;
    const conduct = conductByPeriod.get(`${student}|${period}`);
    put("studentTermSummaries", key, {
      sProgramCode: program, creditsEarned: parseNumber(grade.Dat_HK),
      registeredCredits: registered.filter(row => row.student === student && row.program === program && row.period === period).reduce((sum, row) => sum + row.credits, 0),
      gpa10: parseNumber(grade.TB_HK_10, 0, 10), gpa4: parseNumber(grade.TB_HK_4, 0, 4), cumulativeCredits: parseNumber(grade.Dat_TL_HK),
      cumulativeGpa10: parseNumber(grade.TB_TL_HK_10, 0, 10), cumulativeGpa4: parseNumber(grade.TB_TL_HK_4, 0, 4),
      // An approved conduct record is the official score for the term.
      conductScore: conduct?.statusId === "1" && conduct.lastScore != null ? conduct.lastScore : parseNumber(grade.DiemRenLuyenHK),
      classificationName: nullable(grade.TenXepLoai), sourcePayload: grade,
    }, { studentId: ref("students", student), academicTermId: ref("academicTerms", period) });
    const owner = `${student}|${program}`;
    if (!latest.has(owner) || period > latest.get(owner)!.period) latest.set(owner, { key, period, grade, student, program, year: summary.year });
  }
  const registeredByOwner = new Map<string, Array<{ period: string; credits: number }>>();
  for (const row of registered) {
    const owner = `${row.student}|${row.program}`;
    if (!registeredByOwner.has(owner)) registeredByOwner.set(owner, []);
    registeredByOwner.get(owner)!.push(row);
  }
  for (const [owner, item] of latest) {
    put("studentCumulativeSummaries", owner, {
      sProgramCode: item.program, cumulativeCredits: parseNumber(item.grade.Dat_TL_HK), cumulativeGpa10: parseNumber(item.grade.TB_TL_HK_10, 0, 10),
      cumulativeGpa4: parseNumber(item.grade.TB_TL_HK_4, 0, 4),
      cumulativeRegisteredCredits: (registeredByOwner.get(owner) || []).filter(row => row.period <= item.period).reduce((sum, row) => sum + row.credits, 0),
    }, { studentId: ref("students", item.student), sourceTermSummaryId: ref("studentTermSummaries", item.key),
      sourceAcademicYearId: ref("academicYears", item.year), sourceAcademicTermId: ref("academicTerms", item.period) });
  }

  for (const item of source.decisions) {
    const type = parseInteger(item.DecisionTypeID);
    if (type > 0 && !tables.decisionTypes.has(String(type))) {
      put("decisionTypes", String(type), { decisionTypeId: type, decisionName: clean(item.DecisionName) || `Loại quyết định ${type}` });
    }
  }
  for (const item of source.decisions) {
    const student = clean(item.StudentID), year = clean(item.YearStudy), term = termCodeOf(item.TermID);
    const type = parseInteger(item.DecisionTypeID), number = clean(item.DecisionNumber);
    const key = `${student}|${number}`;
    if (!term || !tables.students.has(student) || !tables.academicTerms.has(`${year}|${term}`)
      || !tables.decisionTypes.has(String(type)) || tables.studentDecisions.has(key)) continue;
    const signed = parseDate(item.SignDate);
    put("studentDecisions", key, {
      decisionTypeId: type, sStudentId: student, sYearStudy: year, sTermId: term, sDecisionNumber: number, sDecisionAlias: clean(item.DecisionAlias),
      sSignStaff: clean(item.SignStaff), sSignDate: signed, sDecisionName: clean(item.DecisionName), sReason: clean(item.Reason), sFullText: clean(item.FullText),
      sUpdateStaff: nullable(item.UpdateStaff), sUpdateDate: parseDate(item.UpdateDate), sourcePayload: item,
      isAcademicWarning: isOfficialWarningDecision({ number, signedAt: signed?.toISOString() ?? null, name: clean(item.DecisionName),
        typeName: tables.decisionTypes.get(String(type))!.data.decisionName as string, fullText: clean(item.FullText) }),
    }, { studentId: ref("students", student), academicYearId: ref("academicYears", year), academicTermId: ref("academicTerms", `${year}|${term}`) });
  }

  for (const item of source.feePolicies) {
    const id = clean(item.FeeObjectDicID);
    if (id && !tables.feePolicyTypes.has(id)) put("feePolicyTypes", id, { feeObjectDicId: id, feeObjectDicName: clean(item.FeeObjectDicName) || id });
  }
  for (const item of source.feePolicies) {
    const student = clean(item.StudentID), year = clean(item.YearStudy), term = termCodeOf(item.TermID), type = clean(item.FeeObjectDicID);
    if (!term || !tables.students.has(student) || !tables.academicTerms.has(`${year}|${term}`) || !tables.feePolicyTypes.has(type)) continue;
    const coefficient = clean(item.Coefficient);
    const objectId = clean(item.FeeObjectID) || "0";
    put("studentFeePolicies", `${student}|${objectId}`, {
      feeObjectDicId: type, sStudentId: student, sFeeObjectId: BigInt(objectId), sYearStudy: year, sTermId: term,
      sFeeObjectDicName: clean(item.FeeObjectDicName) || type, sCoefficient: coefficient,
      coefficientPercent: parseNumber(coefficient.replace("%", ""), 0, 100) ?? 0, sDecisionNumber: clean(item.DecisionNumber), sourcePayload: item,
    }, { studentId: ref("students", student), academicYearId: ref("academicYears", year), academicTermId: ref("academicTerms", `${year}|${term}`) });
  }

  return Object.fromEntries(TABLE_ORDER.map(table => [table, [...tables[table].values()]])) as SourceDataset;
}
