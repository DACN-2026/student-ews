/** Synced tables, parents before children: rows are written in this order and removed in reverse. */
export const TABLE_ORDER = [
  "cohorts", "classes", "students", "trainingPrograms", "courses", "academicYears", "academicTerms", "trainingProgramCourses",
  "studentCourseOfferings", "studentCourseGrades", "unscopedGradeRecords", "studentTermSummaries", "studentConductRecords",
  "studentCumulativeSummaries", "decisionTypes", "studentDecisions", "feePolicyTypes", "studentFeePolicies",
] as const;
export type SyncTable = typeof TABLE_ORDER[number];

/** One record as the source describes it. `refs` name other rows by natural key; ids are resolved when applying. */
export type SourceRow = { key: string; data: Record<string, unknown>; refs: Record<string, [SyncTable, string]> };
export type SourceDataset = Record<SyncTable, SourceRow[]>;
