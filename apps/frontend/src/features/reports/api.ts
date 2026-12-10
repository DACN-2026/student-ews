import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";
import { termRefSchema } from "../scores/api";

const bucketSchema = z.object({ key: z.string(), label: z.string(), metric: z.string(), students: z.number() });
export type StatisticsBucket = z.infer<typeof bucketSchema>;

const unfinishedSchema = z.object({
  course_code: z.string(), course_name: z.string(), metric: z.string(), students: z.number(), failed: z.number(), absent: z.number(), no_result: z.number(),
});
export type UnfinishedCourse = z.infer<typeof unfinishedSchema>;

const classSchema = z.object({
  student_class_id: z.number(), class_code: z.string(), total: z.number(), active: z.number(), with_result: z.number(),
  average_term_gpa_4: z.number().nullable(), average_conduct_score: z.number().nullable(), not_registered: z.number(), unfinished: z.number(), violation: z.number(), at_risk: z.number(),
});
export type ClassStatistics = z.infer<typeof classSchema>;

export const reportSchema = z.object({
  academic_term_id: z.number(), year_study: z.string(), term_code: z.string(),
  cohort_id: z.number(), cohort_code: z.string(), student_class_id: z.number(), class_code: z.string(),
  specialization_id: z.number(), specialization_code: z.string(), program_code: z.string(), generated_at: z.string(),
  scores_finalized: z.boolean(), latest_finalized_term: termRefSchema.nullable(),
  sources: z.object({
    students: z.string().nullable(), course_registrations: z.string().nullable(), term_results: z.string().nullable(),
    conduct_scores: z.string().nullable(), student_decisions: z.string().nullable(), warning_run: z.string().nullable(),
  }),
  enrollment: z.object({ total: bucketSchema, active: bucketSchema, inactive: bucketSchema, statuses: z.array(bucketSchema), specializations: z.array(bucketSchema) }),
  academic: z.object({
    with_result: z.number(), average_term_gpa_4: z.number().nullable(), average_cumulative_gpa_4: z.number().nullable(), classifications: z.array(bucketSchema),
    term_gpa_bands: z.array(bucketSchema), cumulative_gpa_bands: z.array(bucketSchema), credit_bands: z.array(bucketSchema),
  }),
  conduct: z.object({ with_score: z.number(), average_score: z.number().nullable(), ranks: z.array(bucketSchema) }),
  registration: z.object({
    registered_credits: z.number(), passed_credits: z.number(), unfinished_credits: z.number(),
    statuses: z.array(bucketSchema), top_unfinished: z.array(unfinishedSchema),
  }),
  warning: z.object({
    run: z.object({ id: z.number(), created_at: z.string(), criteria_set_code: z.string(), criteria_set_name: z.string(), scores_finalized: z.boolean() }).nullable(),
    levels: z.array(bucketSchema), reviews: z.array(bucketSchema), official_warnings: bucketSchema,
    criteria: z.array(z.object({ criterion_type: z.string(), label: z.string(), violated: bucketSchema, at_risk: bucketSchema, levels: z.array(bucketSchema) })),
    decisions: z.array(bucketSchema),
  }),
  data_issues: z.array(bucketSchema),
  by_class: z.array(classSchema),
});
export type StatisticsReport = z.infer<typeof reportSchema>;

const studentSchema = z.object({
  student_id: z.string(), name: z.string(), class_code: z.string(), specialization_code: z.string(), active: z.boolean(), status: z.string(),
  classification: z.string(), term_gpa_4: z.number().nullable(), cumulative_gpa_4: z.number().nullable(), conduct_score: z.number().nullable(),
  registered_credits: z.number(), unfinished_credits: z.number(), warning_level: z.number().nullable(), detail: z.string(),
  warning_criteria: z.array(z.string()),
});
export type StatisticsStudent = z.infer<typeof studentSchema>;

export const statisticsPrograms = () => fetchJSON("/api/v1/reports/programs", z.object({ items: z.array(z.object({ code: z.string(), students: z.number() })) }));
export const statisticsReport = (params: URLSearchParams) => fetchJSON("/api/v1/reports/statistics?" + params, reportSchema);
export const statisticsStudents = (params: URLSearchParams) =>
  fetchJSON("/api/v1/reports/statistics/students?" + params, z.object({ metric: z.string(), items: z.array(studentSchema) }));

const mappingSchema = z.object({ course_code: z.string(), course_name: z.string(), framework_code: z.string(), students: z.number() });
export type MappingCourse = z.infer<typeof mappingSchema>;
const frameworkBlockSchema = z.object({
  code: z.string(), parent: z.string(), name: z.string(), required_credits: z.number().nullable(), non_accumulating: z.boolean(),
  students: z.number(), average_counted_credits: z.number().nullable(), completed: z.number(),
});
export type FrameworkBlock = z.infer<typeof frameworkBlockSchema>;
const frameworkRequirementSchema = z.object({
  course_code: z.string(), course_name: z.string(), block_code: z.string(), credits: z.number(), non_accumulating: z.boolean(),
  semester: z.number(), students: z.number(), statuses: z.record(z.string(), z.number()),
});
export type FrameworkRequirement = z.infer<typeof frameworkRequirementSchema>;
const groupChoiceSchema = z.object({ course_code: z.string(), course_name: z.string(), credits: z.number(), passed: z.number(), in_progress: z.number() });
export type GroupChoice = z.infer<typeof groupChoiceSchema>;
const frameworkGroupSchema = z.object({
  code: z.string(), name: z.string(), block_code: z.string(), minimum_credits: z.number().nullable(),
  students: z.number(), average_earned_credits: z.number().nullable(), met: z.number(), short: z.number(), choices: z.array(groupChoiceSchema),
});
export type FrameworkGroup = z.infer<typeof frameworkGroupSchema>;

const curriculumReportSchema = z.object({
  academic_term_id: z.number(), year_study: z.string(), term_code: z.string(),
  cohort_id: z.number(), cohort_code: z.string(), student_class_id: z.number(), class_code: z.string(),
  specialization_id: z.number(), specialization_code: z.string(), generated_at: z.string(),
  frameworks: z.array(z.object({ code: z.string(), name: z.string(), students: z.number() })),
  framework_code: z.string(), framework_name: z.string(), graduation_credits: z.number().nullable(),
  active: z.number(), statuses: z.array(bucketSchema), evaluated: z.number(), tracks: z.array(bucketSchema),
  average_counted_credits: z.number().nullable(), credit_bands: z.array(bucketSchema), scopes: z.array(bucketSchema),
  blocks: z.array(frameworkBlockSchema), requirements: z.array(frameworkRequirementSchema), groups: z.array(frameworkGroupSchema),
  outside_program: z.array(mappingSchema), outside_track: z.array(mappingSchema),
  issues: z.array(bucketSchema),
});
export type CurriculumStatisticsReport = z.infer<typeof curriculumReportSchema>;

const curriculumStudentSchema = z.object({
  student_id: z.string(), name: z.string(), class_code: z.string(), specialization_code: z.string(), study_program_code: z.string(),
  track: z.string(), status: z.string(), evaluation_semester: z.number().nullable(), counted_credits: z.number(),
  graduation_credits: z.number().nullable(), scope: z.string(), in_progress_credits: z.number(), detail: z.string(),
});
export type CurriculumStatisticsStudent = z.infer<typeof curriculumStudentSchema>;

export const curriculumStatistics = (params: URLSearchParams) => fetchJSON("/api/v1/reports/curriculum?" + params, curriculumReportSchema);
export const curriculumStatisticsStudents = (params: URLSearchParams) =>
  fetchJSON("/api/v1/reports/curriculum/students?" + params, z.object({ metric: z.string(), items: z.array(curriculumStudentSchema) }));
