import type { SyncTable } from "./dataset";

/** soft: marked deleted; delete: removed after its copy is kept in the history; never: system data hangs on it. */
export type Removal = "soft" | "delete" | "never";
type Rule = { removal: Removal; preserve: string[] };

const rule = (removal: Removal, ...preserve: string[]): Rule => ({ removal, preserve: [...preserve, "gradeImportBatchId"] });

/** `preserve` lists system-owned fields a sync neither compares nor overwrites; "a.b" is a key inside a JSON field. */
export const TABLE_RULES: Record<SyncTable, Rule> = {
  cohorts: rule("never"),
  classes: rule("never"),
  students: rule("soft", "leftClassDecisionId", "leftClassFromYear", "leftClassFromTerm", "leftClassEffectiveAt", "progressCohortCode", "progressCohortFromYear"),
  trainingPrograms: rule("soft", "isActive", "status"),
  courses: rule("soft"),
  academicYears: rule("never", "startDate", "endDate"),
  academicTerms: rule("never", "startDate", "endDate", "gradesFinalizedAt"),
  trainingProgramCourses: rule("delete"),
  studentCourseOfferings: rule("delete"),
  studentCourseGrades: rule("delete"),
  unscopedGradeRecords: rule("delete"),
  studentTermSummaries: rule("delete"),
  studentConductRecords: rule("delete"),
  studentCumulativeSummaries: rule("delete"),
  decisionTypes: rule("never"),
  studentDecisions: rule("soft", "sourcePayload.academicStandingReview"),
  feePolicyTypes: rule("never"),
  studentFeePolicies: rule("soft", "sFeeObjectId"),
};
