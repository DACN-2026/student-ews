import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";
import { reportSchema } from "../reports/api";
import { termRefSchema } from "../scores/api";
import { cohortComparisonSchema } from "../progress/api";

const bucketSchema = z.object({ key: z.string(), label: z.string(), metric: z.string(), students: z.number() });

const trendSchema = z.object({
  academic_term_id: z.number(), academic_year_id: z.number(), year_study: z.string(), term_code: z.string(),
  students: z.number(), with_term_result: z.number(), average_term_gpa_4: z.number().nullable(), average_cumulative_gpa_4: z.number().nullable(),
  with_conduct_score: z.number(), average_conduct_score: z.number().nullable(), scores_finalized: z.boolean(),
  warning_run: z.boolean(), warning_scores_finalized: z.boolean(), warning_levels: z.array(z.number()), flagged: z.number(),
});
export type DashboardTrendPoint = z.infer<typeof trendSchema>;

const dashboardSchema = z.object({
  academic_year_id: z.number(), snapshot: reportSchema, result_term: termRefSchema.nullable(), results: reportSchema.nullable(),
  warning_term: termRefSchema.nullable(), warnings: reportSchema.nullable(), trends: z.array(trendSchema),
});
export type FacultyDashboard = z.infer<typeof dashboardSchema>;

const curriculumSchema = z.object({ active: z.number(), evaluated: z.number(), completed: z.number(), statuses: z.array(bucketSchema) });
export type DashboardCurriculum = z.infer<typeof curriculumSchema>;
const planSchema = z.object({ term_has_data: z.boolean(), checked: z.number(), short: z.number(), counts: z.record(z.string(), z.number()) });
export type DashboardPlan = z.infer<typeof planSchema>;

const registrationReasonsSchema = z.object({ missing_mandatory: z.number(), short_groups: z.number(), outstanding_debts: z.number(), out_of_plan: z.number() });
export type DashboardRegistrationReasons = z.infer<typeof registrationReasonsSchema>;

const progressSchema = z.object({
  academic_term_id: z.number(), plan: planSchema,
  reasons: registrationReasonsSchema,
});
export type DashboardProgress = z.infer<typeof progressSchema>;

const frameworkSchema = z.object({
  academic_term_id: z.number(), framework_term: termRefSchema.nullable(), framework_code: z.string(), framework_name: z.string(), graduation_credits: z.number().nullable(),
  coverage: z.object({ active: z.number(), evaluated: z.number(), not_run: z.number(), no_data: z.number(), undetermined: z.number(), data_issue_students: z.number() }),
  bands: z.array(bucketSchema),
  cohorts: z.array(z.object({
    cohort_id: z.number(), cohort_code: z.string(), scope: z.string(), students: z.number(), average_counted_credits: z.number(),
    average_ratio: z.number().nullable(), bands: z.record(z.string(), z.number()),
  })),
  blocks: z.array(z.object({ code: z.string(), name: z.string(), required_credits: z.number().nullable() })),
  heatmap: z.array(z.object({ cohort_code: z.string(), scope: z.string(), block_code: z.string(), students: z.number(), completed: z.number(), average_counted_credits: z.number(), average_progress: z.number().nullable() })),
  top_not_passed: z.array(z.object({ course_code: z.string(), course_name: z.string(), semester: z.number(), not_passed: z.number(), not_taken: z.number() })),
  comparison: cohortComparisonSchema,
});
export type DashboardFramework = z.infer<typeof frameworkSchema>;

const classStudentSchema = z.object({
  student_id: z.string(), name: z.string(), tier: z.string(), term_gpa_4: z.number().nullable(), cumulative_gpa_4: z.number().nullable(),
  cumulative_credits: z.number().nullable(), conduct_score: z.number().nullable(), registered_credits: z.number(), plan_status: z.string(), curriculum_status: z.string(),
  warning_level: z.number().nullable(), warning_review_status: z.string(),
  reasons: z.array(z.object({ key: z.string(), label: z.string(), detail: z.string() })),
});
export type ClassDashboardStudent = z.infer<typeof classStudentSchema>;

const classDashboardSchema = z.object({
  academic_year_id: z.number(), snapshot: reportSchema, result_term: termRefSchema.nullable(), results: reportSchema.nullable(),
  warning_term: termRefSchema.nullable(), warnings: reportSchema.nullable(), plan: planSchema, reasons: registrationReasonsSchema,
  curriculum: curriculumSchema, students: z.array(classStudentSchema), trends: z.array(trendSchema),
});
export type ClassDashboard = z.infer<typeof classDashboardSchema>;

export const facultyDashboard = (params: URLSearchParams) => fetchJSON("/api/v1/dashboard?" + params, dashboardSchema);
export const facultyDashboardProgress = (params: URLSearchParams) => fetchJSON("/api/v1/dashboard/progress?" + params, progressSchema);
export const facultyDashboardFramework = (params: URLSearchParams) => fetchJSON("/api/v1/dashboard/curriculum?" + params, frameworkSchema);
export const classDashboard = (params: URLSearchParams) => fetchJSON("/api/v1/dashboard/class?" + params, classDashboardSchema);

// A share of a population as a rounded percentage, or null when nobody is counted.
export const rate = (part: number, whole: number) => whole > 0 ? Math.round((part / whole) * 1000) / 10 : null;
