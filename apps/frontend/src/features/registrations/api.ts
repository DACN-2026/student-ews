import { z } from "zod";
import { fetchJSON, getCurrentAcademicTerm } from "../../shared/api/client";

const registrationSchema = z.object({
  id: z.number(), student_id: z.string(), name: z.string(),
  academic_year_id: z.number(), academic_term_id: z.number(), year_study: z.string(), term_code: z.string(), class_code: z.string(),
  study_unit_id: z.string(), schedule_study_unit_id: z.string(), course_code: z.string(), course_name: z.string(), credits: z.number(),
  curriculum_group_code: z.string(), study_program_code: z.string(),
  is_non_accumulating: z.boolean(), is_civic_activity: z.boolean(), result_status: z.string(),
});
const pagination = z.object({ page: z.number(), page_size: z.number(), total_count: z.number() });
const comparisonSummarySchema = z.object({
  status: z.string(), out_of_plan: z.number(), missing_mandatory: z.number(), short_groups: z.number(), credits_differ: z.number(), review_count: z.number(),
});
const termSummarySchema = z.object({
  student_id: z.string(), name: z.string(), academic_year_id: z.number(), academic_term_id: z.number(), year_study: z.string(), term_code: z.string(),
  class_code: z.string(), study_program_code: z.string(), course_count: z.number(), civic_activities: z.number(),
  accumulating_credits: z.number(), non_accumulating_credits: z.number(), without_score: z.number(), not_passed: z.number(), comparison: comparisonSummarySchema,
});
export type CourseRegistrationTermSummary = z.infer<typeof termSummarySchema>;
const termSummaryPageSchema = z.object({
  items: z.array(termSummarySchema), pagination,
  study_programs: z.array(z.string()),
});
export const studentTermsSchema = z.object({
  student_id: z.string(), name: z.string(), class_code: z.string(), program_code: z.string(), terms: z.array(termSummarySchema),
  not_passed: z.array(z.object({
    course_code: z.string(), course_name: z.string(), credits: z.number(), plan_rule: z.string(), retaking: z.boolean(),
    attempts: z.array(z.object({ year_study: z.string(), term_code: z.string(), result_status: z.string() })),
  })),
  unrecorded_results: z.number(),
});
export type NotPassedCourse = z.infer<typeof studentTermsSchema>["not_passed"][number];

const importSchema = z.object({
  student_id: z.string(), study_program_code: z.string(),
  total: z.number(), create: z.number(), update: z.number(), unchanged: z.number(), missing_from_file: z.number(),
  terms: z.array(z.object({
    year_study: z.string(), term_code: z.string(), rows: z.number(), credits: z.number(),
    non_accumulating_credits: z.number(), civic_activities: z.number(), without_score: z.number(),
  })),
  recognitions: z.array(z.object({
    row: z.number(), kind: z.string(), year_study: z.string(), term_code: z.string(), course_code: z.string(),
    course_name: z.string(), credits: z.number(), letter_grade: z.string(), action: z.string(),
  })),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
  warnings: z.array(z.string()),
  preview_token: z.string(), needs_confirmation: z.boolean(), confirmed: z.boolean(),
});
export type CourseRegistrationImportResult = z.infer<typeof importSchema>;

const termSchema = z.object({ academic_term_id: z.number(), year_study: z.string(), term_code: z.string() });
const comparisonSchema = z.object({
  student_id: z.string(), status: z.string(), terms: z.array(termSchema), term: termSchema.nullable(),
  study_program_code: z.string(), plan_version_id: z.number(), plan_code: z.string(),
  items: z.array(registrationSchema.extend({
    plan_status: z.string(), plan_credits: z.number().nullable(), credits_differ: z.boolean(),
    attempt: z.number(), attempt_total: z.number(), attempt_kind: z.string(),
  })),
  missing_mandatory: z.array(z.object({ course_code: z.string(), course_name: z.string(), credits: z.number(), registered_in: z.array(z.string()) })),
  groups: z.array(z.object({ code: z.string(), name: z.string(), minimum_credits: z.number().nullable(), registered_credits: z.number(), status: z.string() })),
  credits: z.object({ total: z.number(), accumulating: z.number(), non_accumulating: z.number() }),
});
export type RegistrationComparison = z.infer<typeof comparisonSchema>;
export type ComparedRegistration = RegistrationComparison["items"][number];

export const listCourseRegistrationTerms = (params: URLSearchParams) => fetchJSON("/api/v1/course-registrations/term-summaries?" + params, termSummaryPageSchema);
// The term both registration pages open on: the newest one with a registration the account may see,
// which the list names first, or the current term while nothing is registered.
export async function defaultRegistrationTerm() {
  const newest = (await listCourseRegistrationTerms(new URLSearchParams({ page: "1", page_size: "1" }))).items[0];
  if (newest) return { yearId: newest.academic_year_id, termId: newest.academic_term_id };
  const current = await getCurrentAcademicTerm();
  return typeof current?.academic_year_id === "number" ? { yearId: current.academic_year_id, termId: current.id } : null;
}
export const studentRegistrationTerms = (studentId: string) => fetchJSON("/api/v1/students/" + encodeURIComponent(studentId) + "/course-registrations/terms", studentTermsSchema);
export const courseRegistrationHistory = (id: number, page: number) => fetchJSON(
  `/api/v1/course-registrations/${id}/history?page=${page}&page_size=20`,
  z.object({ items: z.array(z.object({ id: z.number(), action: z.string(), admin_id: z.number(), occurred_at: z.string(), before_data: z.unknown(), after_data: z.unknown() })), pagination }),
);
export const importCourseRegistrations = (contents: string, confirm: boolean, token = "") => fetchJSON(
  "/api/v1/course-registrations/imports/" + (confirm ? "confirm" : "preview") + "?" + new URLSearchParams({ preview_token: token }),
  importSchema, { method: "POST", headers: { "Content-Type": "application/json" }, body: contents },
);
export const registrationComparison = (studentId: string, termId?: number) => fetchJSON(
  "/api/v1/students/" + encodeURIComponent(studentId) + "/course-registrations/comparison" + (termId === undefined ? "" : "?academic_term_id=" + termId),
  comparisonSchema,
);

const missingCourseSchema = z.object({ course_code: z.string(), course_name: z.string(), credits: z.number(), registered_in: z.array(z.string()) });
const progressSchema = z.object({
  student_class_id: z.number(), class_code: z.string(), academic_term_id: z.number(), year_study: z.string(), term_code: z.string(),
  term_has_data: z.boolean(), completed: z.number(),
  counts: z.record(z.string(), z.number()),
  items: z.array(z.object({
    student_id: z.string(), class_code: z.string(), name: z.string(), study_status: z.string(), active: z.boolean(), study_program_code: z.string(),
    plan_status: z.string(), plan_code: z.string(), registered: z.boolean(), course_count: z.number(), credits: z.number(), plan_credits: z.number().nullable(), out_of_plan: z.number(), out_of_plan_courses: z.array(missingCourseSchema),
    missing_mandatory: z.array(missingCourseSchema), completed_earlier: z.array(missingCourseSchema),
    short_groups: z.array(comparisonSchema.shape.groups.element.extend({ passed_earlier: z.array(missingCourseSchema) })),
    outstanding_debts: studentTermsSchema.shape.not_passed,
    program_ended: z.boolean(),
    curriculum_short_groups: z.array(z.object({ code: z.string(), name: z.string(), credits: z.number(), minimum_credits: z.number() })),
    status: z.string(),
  })),
});
export type RegistrationProgressReport = z.infer<typeof progressSchema>;
export type StudentRegistrationProgress = RegistrationProgressReport["items"][number];
export const registrationProgress = (params: URLSearchParams) => fetchJSON("/api/v1/course-registrations/progress?" + params, progressSchema);
