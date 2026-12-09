import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

const number = z.number().nullable();
const termResultSchema = z.object({
  student_id: z.string(), name: z.string(), academic_year_id: z.number(), academic_term_id: z.number(),
  year_study: z.string(), term_code: z.string(), class_code: z.string(),
  term_gpa_4: number, term_gpa_10: number, term_passed_credits: number,
  cumulative_gpa_4: number, cumulative_gpa_10: number, cumulative_passed_credits: number, cumulative_studied_credits: number,
  classification: z.string(),
});
export type TermResult = z.infer<typeof termResultSchema>;
const termResultPageSchema = z.object({
  items: z.array(termResultSchema),
  pagination: z.object({ page: z.number(), page_size: z.number(), total_count: z.number() }),
});
const courseScoreSchema = z.object({
  id: z.number(), course_code: z.string(), course_name: z.string(), credits: z.number(),
  is_non_accumulating: z.boolean(), is_civic_activity: z.boolean(), result_status: z.string(),
  score_imported: z.boolean(), score_10: number, score_4: number, letter_grade: z.string(), attempt: z.number(), attempt_total: z.number(),
});
export type CourseScore = z.infer<typeof courseScoreSchema>;
const recognitionSchema = z.object({
  id: z.number(), kind: z.string(), year_study: z.string(), term_code: z.string(),
  course_code: z.string(), course_name: z.string(), credits: z.number(), is_non_accumulating: z.boolean(),
  score_10: number, score_4: number, letter_grade: z.string(),
});
export type CourseRecognition = z.infer<typeof recognitionSchema>;
const studentScoresSchema = z.object({
  student_id: z.string(), name: z.string(), class_code: z.string(), program_code: z.string(),
  recognitions: z.array(recognitionSchema),
  terms: z.array(z.object({
    academic_term_id: z.number(), year_study: z.string(), term_code: z.string(), scores_finalized: z.boolean(),
    result: termResultSchema.nullable(), courses: z.array(courseScoreSchema),
  })),
});
export type StudentScoreTerm = z.infer<typeof studentScoresSchema>["terms"][number];
const importSchema = z.object({
  student_id: z.string(), total: z.number(), create: z.number(), update: z.number(), unchanged: z.number(), missing_from_file: z.number(),
  terms_create: z.number(), terms_update: z.number(), terms_unchanged: z.number(),
  terms: z.array(z.object({
    year_study: z.string(), term_code: z.string(), rows: z.number(), scored: z.number(), absent: z.number(),
    term_gpa_4: number, cumulative_gpa_4: number, classification: z.string(),
  })),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
  preview_token: z.string(), needs_confirmation: z.boolean(), confirmed: z.boolean(),
});
export type CourseScoreImportResult = z.infer<typeof importSchema>;

export const termRefSchema = z.object({ academic_term_id: z.number(), academic_year_id: z.number(), year_study: z.string(), term_code: z.string() });
export type TermRef = z.infer<typeof termRefSchema>;
const termScoreStatusSchema = termRefSchema.extend({
  is_current: z.boolean(), finalized: z.boolean(), finalized_at: z.string().nullable(), finalized_by: z.string(),
  // Null for an account limited to its classes: the counts cover the whole faculty.
  check: z.object({ registered_students: z.number(), pending_students: z.number(), term_results: z.number(), zero_gpa_students: z.number(), without_term_result: z.number() }).nullable(),
  latest_finalized: termRefSchema.nullable(),
});
export type TermScoreStatus = z.infer<typeof termScoreStatusSchema>;

export const recognitionKind: Record<string, string> = { TRANSFER: "Chuyển điểm", EXEMPT: "Miễn", RECOGNIZED: "Công nhận điểm" };

// attemptTerm names where an attempt was taken; a transfer or exemption has no term (SPEC 08 §3.4).
export const attemptTerm = (row: { year_study: string; term_code: string; recognition_kind?: string }) => {
  const term = row.year_study ? `${row.year_study}/${row.term_code}` : "";
  return row.recognition_kind ? [recognitionKind[row.recognition_kind] ?? row.recognition_kind, term].filter(Boolean).join(" ") : term;
};

// Source values are shown as exported: an empty value is "—", never 0.
export const gpa = (value: number | null) => value === null ? "—" : value.toFixed(2);
export const amount = (value: number | null) => value === null ? "—" : String(value);

export const listTermResults = (params: URLSearchParams) => fetchJSON("/api/v1/course-scores/term-results?" + params, termResultPageSchema);
export const studentCourseScores = (studentId: string) => fetchJSON("/api/v1/students/" + encodeURIComponent(studentId) + "/course-scores", studentScoresSchema);
export const importCourseScores = (contents: string, confirm: boolean, token = "") => fetchJSON(
  "/api/v1/course-scores/imports/" + (confirm ? "confirm" : "preview") + "?" + new URLSearchParams({ preview_token: token }),
  importSchema, { method: "POST", headers: { "Content-Type": "application/json" }, body: contents },
);
// Score finalization of a term (SPEC 08 §6).
export const termScoreStatus = (termId: number) => fetchJSON(`/api/v1/course-scores/terms/${termId}/finalization`, termScoreStatusSchema);
export const setTermScoresFinalized = (termId: number, finalize: boolean) =>
  fetchJSON(`/api/v1/course-scores/terms/${termId}/${finalize ? "finalize" : "reopen"}`, termScoreStatusSchema, { method: "POST" });
