import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

export const summarySchema = z.object({
  student_id: z.string(), name: z.string(), class_code: z.string(), cohort_code: z.string(), active: z.boolean(), study_status: z.string(),
  study_program_code: z.string(), program_status: z.string(), scope: z.string(), track: z.string(), evaluation_semester: z.number().nullable(),
  counted_credits: z.number(), graduation_credits: z.number().nullable(),
  common_counted_credits: z.number(), common_required_credits: z.number(), track_counted_credits: z.number(), track_required_credits: z.number(),
  passed_credits: z.number(), in_progress_credits: z.number(),
  remaining_required: z.number(), remaining_groups: z.number(), data_issues: z.number(), status: z.string(),
});
export type CurriculumProgressSummary = z.infer<typeof summarySchema>;

const runSchema = z.object({
  id: z.number(), academic_year_id: z.number(), academic_term_id: z.number(), year_code: z.string(), term_code: z.string(),
  cohort_ids: z.array(z.number()), student_class_ids: z.array(z.number()), cohort_codes: z.array(z.string()), class_codes: z.array(z.string()),
  student_count: z.number(), status_counts: z.record(z.string(), z.number()), created_by: z.string(), created_at: z.string(),
  // True when the two counts are withheld: they cover the whole faculty.
  totals_hidden: z.boolean().optional(),
});
export type CurriculumProgressRun = z.infer<typeof runSchema>;
export type RunScope = { cohort_ids: number[]; student_class_ids: number[] };

const reportSchema = z.object({
  academic_term_id: z.number(), year_study: z.string(), term_code: z.string(), scores_finalized: z.boolean(),
  student_class_id: z.number(), class_code: z.string(), cohort_id: z.number(), cohort_code: z.string(),
  latest_run: runSchema.nullable(),
  // Set only when this term has no run: where to find the latest results.
  latest_assessed_term: z.object({ academic_year_id: z.number(), academic_term_id: z.number(), year_study: z.string(), term_code: z.string() }).nullable(),
  counts: z.record(z.string(), z.number()),
  items: z.array(summarySchema),
});

const attemptSchema = z.object({
  course_code: z.string(), course_name: z.string(), credits: z.number(), year_study: z.string(), term_code: z.string(), result_status: z.string(),
  recognition_kind: z.string().optional(),
});
const requirementSchema = z.object({
  course_code: z.string(), course_name: z.string(), credits: z.number(), block_code: z.string(), track: z.string(), required: z.boolean(), non_accumulating: z.boolean(),
  semester: z.number(), status: z.string(), attempts: z.array(attemptSchema),
});
export type CurriculumRequirement = z.infer<typeof requirementSchema>;
const outsideSchema = attemptSchema.extend({ framework_code: z.string() });
export type CurriculumOutsideCourse = z.infer<typeof outsideSchema>;

const detailSchema = summarySchema.extend({
  academic_term_id: z.number(), year_study: z.string(), term_code: z.string(),
  framework_code: z.string(), framework_name: z.string(), program_parts: z.array(z.string()),
  blocks: z.array(z.object({
    code: z.string(), parent: z.string(), name: z.string(), required_credits: z.number().nullable(),
    counted_credits: z.number(), non_accumulating: z.boolean(), completed: z.boolean(),
  })),
  requirements: z.array(requirementSchema),
  groups: z.array(z.object({
    code: z.string(), name: z.string(), block_code: z.string(), track: z.string(), minimum_credits: z.number().nullable(),
    earned_credits: z.number(), in_progress_credits: z.number(), offered_credits: z.number(),
    status: z.string(), courses: z.array(requirementSchema),
  })),
  outside_program: z.array(outsideSchema),
  outside_track: z.array(outsideSchema),
  issues: z.array(z.object({ kind: z.string(), message: z.string() })),
});
export type CurriculumProgressDetail = z.infer<typeof detailSchema>;

const termSchema = z.object({
  academic_term_id: z.number(), year_study: z.string(), term_code: z.string(), class_code: z.string(), study_program_code: z.string(), scope: z.string(),
  evaluation_semester: z.number().nullable(), counted_credits: z.number(), graduation_credits: z.number().nullable(),
  common_counted_credits: z.number(), common_required_credits: z.number(), track_counted_credits: z.number(), track_required_credits: z.number(),
  status: z.string(), updated_at: z.string(),
});
export type CurriculumProgressTerm = z.infer<typeof termSchema>;
const studentResultSchema = z.object({ assessed: z.boolean(), progress: detailSchema.nullable(), updated_at: z.string().nullable(), terms: z.array(termSchema) });

export const cohortComparisonSchema = z.object({
  rows: z.array(z.object({
    cohort_code: z.string(), semester: z.number(), students: z.number(), average_counted_credits: z.number(), average_framework_ratio: z.number(),
    average_common_ratio: z.number(), common_required_credits: z.number(), common_completed: z.number(), track_students: z.number(), blocks_completed: z.record(z.string(), z.number()),
    framework_completed: z.number(), graduation_credits: z.number(),
  })),
});
export type CohortSemesterRow = z.infer<typeof cohortComparisonSchema>["rows"][number];

const base = "/api/v1/curriculum-progress";
export const curriculumProgress = (params: URLSearchParams) => fetchJSON(base + "?" + params, reportSchema);
export const listProgressRuns = (termId: number) => fetchJSON(base + "/runs?academic_term_id=" + termId, z.array(runSchema));
export const createProgressRun = (termId: number, scope: RunScope) => fetchJSON(base + "/runs", runSchema, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ academic_term_id: termId, ...scope }),
});
export const cohortComparison = () => fetchJSON(base + "/cohort-comparison", cohortComparisonSchema);
const cohortStudentSchema = z.object({
  student_id: z.string(), name: z.string(), class_code: z.string(), cohort_code: z.string(), year_study: z.string(), term_code: z.string(),
  counted_credits: z.number(), graduation_credits: z.number().nullable(), common_counted_credits: z.number(), common_required_credits: z.number(), status: z.string(),
});
export type CohortSemesterStudent = z.infer<typeof cohortStudentSchema>;
// Who the comparison counts for one cohort at semester N.
export const cohortComparisonStudents = (semester: number, cohort: string) => fetchJSON(
  base + "/cohort-comparison/students?" + new URLSearchParams({ semester: String(semester), cohort_code: cohort }),
  z.object({ semester: z.number(), items: z.array(cohortStudentSchema) }),
);
export const studentCurriculumProgress = (studentId: string, termId?: number) => fetchJSON(
  "/api/v1/students/" + encodeURIComponent(studentId) + "/curriculum-progress" + (termId === undefined ? "" : "?academic_term_id=" + termId),
  studentResultSchema,
);
