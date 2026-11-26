import type { Prisma, PrismaClient } from "@prisma/client";
import { TABLE_ORDER, type SyncTable } from "./dataset";
import type { ExistingRow } from "./diff";
import { clean, sha256 } from "./values";

export type SyncDb = PrismaClient | Prisma.TransactionClient;
export type ExistingData = Record<SyncTable, ExistingRow[]>;
type Stored = Record<string, unknown>;

/** Database table (Prisma delegate) and primary key of each synced table. */
export const MODELS: Record<SyncTable, { model: string; id: string }> = {
  cohorts: { model: "cohort", id: "id" }, classes: { model: "class", id: "id" }, students: { model: "student", id: "id" },
  trainingPrograms: { model: "trainingProgram", id: "id" }, courses: { model: "course", id: "id" }, academicYears: { model: "academicYear", id: "id" },
  academicTerms: { model: "academicTerm", id: "id" }, trainingProgramCourses: { model: "trainingProgramCourse", id: "id" },
  studentCourseOfferings: { model: "studentCourseOffering", id: "id" }, studentCourseGrades: { model: "studentCourseGrade", id: "offeringId" },
  unscopedGradeRecords: { model: "unscopedGradeRecord", id: "id" }, studentTermSummaries: { model: "studentTermSummary", id: "id" },
  studentConductRecords: { model: "studentConductRecord", id: "id" }, studentCumulativeSummaries: { model: "studentCumulativeSummary", id: "id" },
  decisionTypes: { model: "decisionType", id: "decisionTypeId" }, studentDecisions: { model: "studentDecision", id: "id" },
  feePolicyTypes: { model: "feePolicyType", id: "feeObjectDicId" }, studentFeePolicies: { model: "studentFeePolicy", id: "id" },
};

const fields = (...names: string[]) => names;
const COLUMNS: Record<SyncTable, string[]> = {
  cohorts: fields("sCohortCode", "sCohortName"),
  classes: fields("classId", "className", "cohortId"),
  students: fields("sStudentId", "sFirstName", "sLastName", "sFullName", "sBirthDate", "sBirthPlace", "sGender", "sClassRoleId", "sPermanentResidence", "sIsInClass", "sClassStudentId", "sStudyProgramId"),
  trainingPrograms: fields("sProgramCode", "sProgramName", "sDegreeLevel", "sMajor", "sStudyType", "s_faculty_code"),
  courses: fields("sCourseCode", "sCourseName"),
  academicYears: fields("sYearCode", "status", "isCurrent"),
  academicTerms: fields("academicYearId", "sTermCode", "sTermName", "sTermOrder", "sIsSummer", "status", "isCurrent"),
  trainingProgramCourses: fields("trainingProgramId", "courseId", "academicTermId", "sSemesterNo", "sCredits", "sTheoryHours", "sPracticeHours", "sRequirementType", "sNote", "sYearStudy", "sTermId", "sDepartmentCode", "sFacultyCode"),
  studentCourseOfferings: fields("studentId", "academicYearId", "academicTermId", "courseId", "sStudentId", "sProgramCode", "sCurriculumId", "sStudyUnitId", "sScheduleStudyUnitId", "sCourseName", "sCourseNameEng", "sCourseGroup", "sCredits", "sourcePayload", "sourceMd5"),
  studentCourseGrades: fields("offeringId", "score10", "score4", "letterCode", "specialCode", "isPass", "isGather", "notScore", "notComputeAverageScore", "note", "scoreStatus", "sourcePayload", "sourceMd5"),
  unscopedGradeRecords: fields("studentId", "sStudentId", "sCourseCode", "sCourseName", "sCredits", "reason", "sourcePayload", "sourceMd5"),
  studentTermSummaries: fields("studentId", "academicTermId", "sProgramCode", "creditsEarned", "registeredCredits", "gpa10", "gpa4", "cumulativeCredits", "cumulativeGpa10", "cumulativeGpa4", "conductScore", "classificationName", "sourcePayload"),
  studentConductRecords: fields("studentId", "academicYearId", "academicTermId", "sStudentId", "sClassStudentId", "orders", "studentScore", "classScore", "departmentScore", "statusId", "lastScore", "sourceUpdateDay", "sourceUpdateStaff", "sourcePayload"),
  studentCumulativeSummaries: fields("studentId", "sProgramCode", "cumulativeCredits", "cumulativeGpa10", "cumulativeGpa4", "sourceTermSummaryId", "sourceAcademicYearId", "sourceAcademicTermId", "cumulativeRegisteredCredits"),
  decisionTypes: fields("decisionTypeId", "decisionName"),
  studentDecisions: fields("studentId", "academicYearId", "academicTermId", "decisionTypeId", "sStudentId", "sYearStudy", "sTermId", "sDecisionNumber", "sDecisionAlias", "sSignStaff", "sSignDate", "sDecisionName", "sReason", "sFullText", "sUpdateStaff", "sUpdateDate", "sourcePayload", "isAcademicWarning"),
  feePolicyTypes: fields("feeObjectDicId", "feeObjectDicName"),
  studentFeePolicies: fields("studentId", "academicYearId", "academicTermId", "feeObjectDicId", "sStudentId", "sFeeObjectId", "sYearStudy", "sTermId", "sFeeObjectDicName", "sCoefficient", "coefficientPercent", "sDecisionNumber", "sourcePayload"),
};

/** Reads every synced table and spells its rows the way the source mapping does: references become natural keys. */
export async function loadExisting(db: SyncDb): Promise<ExistingData> {
  const stored = {} as Record<SyncTable, Stored[]>;
  for (const table of TABLE_ORDER) {
    const { model, id } = MODELS[table];
    const softDeleted = ["cohorts", "classes", "students", "trainingPrograms", "courses", "academicYears", "academicTerms", "decisionTypes", "studentDecisions", "feePolicyTypes", "studentFeePolicies"].includes(table);
    const select = Object.fromEntries([id, ...COLUMNS[table], ...(softDeleted ? ["deletedAt"] : [])].map(name => [name, true]));
    stored[table] = await (db as unknown as Record<string, { findMany(query: object): Promise<Stored[]> }>)[model].findMany({ select });
  }

  // A program with a training plan in use is kept: the plan is the system's own record.
  const planned = new Set((await db.trainingProgressPlan.findMany({ where: { status: { not: "archived" } }, select: { trainingProgramId: true } }))
    .map(plan => plan.trainingProgramId));

  const keys = {} as Record<SyncTable, Map<unknown, string>>;
  const named = (table: SyncTable, key: (row: Stored) => string) => {
    keys[table] = new Map(stored[table].map(row => [row[MODELS[table].id], key(row)]));
  };
  const of = (table: SyncTable, id: unknown) => id == null ? null : keys[table].get(id) ?? `missing:${String(id)}`;
  named("cohorts", row => String(row.sCohortCode));
  named("classes", row => String(row.classId));
  named("students", row => String(row.sStudentId));
  named("trainingPrograms", row => String(row.sProgramCode));
  named("courses", row => String(row.sCourseCode));
  named("academicYears", row => String(row.sYearCode));
  named("academicTerms", row => `${of("academicYears", row.academicYearId)}|${row.sTermCode}`);
  named("trainingProgramCourses", row => `${of("trainingPrograms", row.trainingProgramId)}|${of("courses", row.courseId)}`);
  named("studentCourseOfferings", row => [of("students", row.studentId), of("academicTerms", row.academicTermId), row.sCurriculumId, row.sStudyUnitId, row.sScheduleStudyUnitId].join("|"));
  named("studentCourseGrades", row => of("studentCourseOfferings", row.offeringId)!);
  named("unscopedGradeRecords", row => `${of("students", row.studentId)}|${row.reason}|${sha256(row.sourcePayload)}`);
  named("studentTermSummaries", row => `${of("students", row.studentId)}|${row.sProgramCode}|${of("academicTerms", row.academicTermId)}`);
  named("studentConductRecords", row => `${of("students", row.studentId)}|${of("academicTerms", row.academicTermId)}`);
  named("studentCumulativeSummaries", row => `${of("students", row.studentId)}|${row.sProgramCode}`);
  named("decisionTypes", row => String(row.decisionTypeId));
  named("studentDecisions", row => `${of("students", row.studentId)}|${row.sDecisionNumber}`);
  named("feePolicyTypes", row => String(row.feeObjectDicId));
  named("studentFeePolicies", row => `${of("students", row.studentId)}|${clean((row.sourcePayload as Stored | null)?.FeeObjectID) || "0"}`);

  const references: Record<string, SyncTable> = {
    cohortId: "cohorts", studentId: "students", trainingProgramId: "trainingPrograms", courseId: "courses", academicYearId: "academicYears",
    academicTermId: "academicTerms", offeringId: "studentCourseOfferings", sourceTermSummaryId: "studentTermSummaries",
    sourceAcademicYearId: "academicYears", sourceAcademicTermId: "academicTerms",
  };
  return Object.fromEntries(TABLE_ORDER.map(table => [table, stored[table].map(row => ({
    id: String(row[MODELS[table].id]),
    key: keys[table].get(row[MODELS[table].id])!,
    data: Object.fromEntries(COLUMNS[table].map(name => [name, references[name] ? of(references[name], row[name]) : row[name] ?? null])),
    deletedAt: (row.deletedAt as Date | null) ?? null,
    ...(table === "trainingPrograms" && planned.has(row.id as string) ? { anchored: true } : {}),
  }))])) as ExistingData;
}
