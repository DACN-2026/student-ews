import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

const criterionSchema = z.object({
  criterion_type: z.string(), params: z.record(z.string(), z.unknown()), is_enabled: z.boolean(), sort_order: z.number(),
});
export type Criterion = z.infer<typeof criterionSchema>;
const criterionTypeSchema = z.object({
  criterion_type: z.string(), name: z.string(), description: z.string(), default_params: z.record(z.string(), z.unknown()),
});
export type CriterionType = z.infer<typeof criterionTypeSchema>;
const criteriaSetSchema = z.object({
  id: z.number(), code: z.string(), name: z.string(), description: z.string(), is_default: z.boolean(), criteria: z.array(criterionSchema),
  created_at: z.string(), updated_at: z.string(),
});
export type CriteriaSet = z.infer<typeof criteriaSetSchema>;
export type CriteriaSetInput = Pick<CriteriaSet, "code" | "name" | "description"> & {
  criteria: Omit<Criterion, "sort_order">[];
};
const runSchema = z.object({
  id: z.number(), academic_year_id: z.number(), academic_term_id: z.number(), year_code: z.string(), term_code: z.string(),
  criteria_set_id: z.number(), criteria_set_code: z.string(), criteria_set_name: z.string(),
  criteria_snapshot: z.object({ criteria: z.array(criterionSchema) }),
  cohort_ids: z.array(z.number()), student_class_ids: z.array(z.number()), cohort_codes: z.array(z.string()), class_codes: z.array(z.string()),
  student_count: z.number(), scores_finalized: z.boolean(), level_counts: z.array(z.number()), created_at: z.string(),
  // True when the two counts are withheld: they cover the whole faculty.
  totals_hidden: z.boolean().optional(),
  // The term the score criteria were copied from (SPEC 09 §5.1).
  copy_source: z.object({ academic_term_id: z.number(), academic_year_id: z.number(), year_code: z.string(), term_code: z.string(), criteria: z.array(z.string()) }).nullable(),
});
export type Run = z.infer<typeof runSchema>;
const debtCourseSchema = z.object({ course_code: z.string(), course_name: z.string(), credits: z.number(), status: z.string(), note: z.string().optional() });
export type DebtCourse = z.infer<typeof debtCourseSchema>;
const evidenceSchema = z.object({
  // Results stored before scores existed have none.
  criterion_type: z.string(), status: z.string(), level: z.number().nullable(), score: z.number().nullish(), value: z.number().nullable(), threshold: z.number().nullable(), detail: z.string(),
  courses: z.array(debtCourseSchema).optional(),
  // Set when the criterion was copied from the stored result of another term (SPEC 09 §5.1).
  copied_from: z.object({ academic_term_id: z.number(), year_code: z.string(), term_code: z.string(), assessment_id: z.number().nullable(), run_id: z.number().nullable() }).optional(),
});
export type Evidence = z.infer<typeof evidenceSchema>;
const resultSchema = z.object({
  id: z.number(), student_id: z.string(), student_name: z.string(), class_code: z.string(), level: z.number().nullable(), score: z.number().nullable(),
  at_risk_count: z.number(), evidence: z.array(evidenceSchema),
  has_official_warning: z.boolean(), review_status: z.string(), review_note: z.string(), reviewed_at: z.string().nullable(),
  run_id: z.number(), scores_finalized: z.boolean(), updated_at: z.string(),
});
export type WarningResult = z.infer<typeof resultSchema>;
const resultPageSchema = z.object({
  items: z.array(resultSchema), level_counts: z.array(z.number()), unleveled: z.number(),
  pagination: z.object({ page: z.number(), page_size: z.number(), total_count: z.number() }),
});
const historyTermSchema = z.object({
  id: z.number(), academic_term_id: z.number(), academic_year_id: z.number(), year_study: z.string(), term_code: z.string(), class_code: z.string(),
  level: z.number().nullable(), score: z.number().nullable(), at_risk_count: z.number(), evidence: z.array(evidenceSchema), has_official_warning: z.boolean(),
  review_status: z.string(), review_note: z.string(), reviewed_at: z.string().nullable(), updated_at: z.string(),
  run_id: z.number(), run_created_at: z.string(), criteria_set_code: z.string(), scores_finalized: z.boolean(),
  term_gpa_4: z.number().nullable(), cumulative_gpa_4: z.number().nullable(), cumulative_passed_credits: z.number().nullable(), year_level: z.number().nullable(),
});
export type HistoryTerm = z.infer<typeof historyTermSchema>;
const historySchema = z.object({
  terms: z.array(historyTermSchema),
  observations: z.array(z.object({ kind: z.string(), tone: z.string(), text: z.string() })),
});
export type StudentWarningHistory = z.infer<typeof historySchema>;
const copySourceSchema = z.object({ academic_term_id: z.number(), academic_year_id: z.number(), year_code: z.string(), term_code: z.string(), student_count: z.number() });
export type CopySource = z.infer<typeof copySourceSchema>;
const runPreviewSchema = z.object({
  scores_finalized: z.boolean(), student_count: z.number(), registered_students: z.number(), pending_students: z.number(), term_result_students: z.number(),
  copy_sources: z.array(copySourceSchema), copy_source_students: z.number(),
});
export type RunPreview = z.infer<typeof runPreviewSchema>;
export type RunScope = { cohort_ids: number[]; student_class_ids: number[] };
export type RunCopy = { copy_source_term_id: number; copied_criteria: string[] };
const reviewSchema = z.object({ id: z.number(), review_status: z.string(), review_note: z.string(), reviewed_at: z.string().nullable() });

export const criterionNames: Record<string, string> = {
  TERM_FAILED_CREDIT_RATIO: "TC không đạt trong kỳ",
  OUTSTANDING_FAILED_CREDITS: "TC nợ đọng",
  TERM_GPA: "TB học kỳ",
  NO_REGISTRATION: "Không đăng ký học phần",
  CUMULATIVE_GPA_BY_YEAR: "TB tích lũy theo trình độ năm",
};
// The criteria an early run may copy from a finalized term (SPEC 09 §5.1). Outstanding credits can
// also be evaluated on the term itself, so they are not copied unless chosen.
export const copyCriteria = ["TERM_FAILED_CREDIT_RATIO", "OUTSTANDING_FAILED_CREDITS", "TERM_GPA", "CUMULATIVE_GPA_BY_YEAR"];
export const copiedByDefault = (type: string) => type !== "OUTSTANDING_FAILED_CREDITS";
export const termName = (term: { term_code: string; year_code: string }) => `${term.term_code} ${term.year_code}`;
// Levels 0–4 of SPEC 09 §3; level 4 is the regulation threshold and 3 and above need attention.
// Their colours are one ordinal ramp, the warning-level-N classes of styles.css.
export const levels = [{ label: "An toàn" }, { label: "Theo dõi" }, { label: "Chú ý" }, { label: "Nguy cơ" }, { label: "Vi phạm" }];
export const atRiskLevel = 3;
// An toàn and Theo dõi wait for no review; a student without a level still does.
export const needsReview = (level: number | null) => level === null || level >= 2;
// A score on 0–1 shown as a percentage; 80% is the regulation threshold (SPEC 09 §3.3).
export const scorePercent = (score: number | null | undefined) => typeof score === "number" ? `${Math.round(score * 100)}%` : "—";
export const reviewStatuses: Record<string, { label: string; color?: string }> = {
  PENDING: { label: "Chờ xem xét", color: "blue" }, CONFIRMED: { label: "Xác nhận", color: "red" }, DISMISSED: { label: "Bỏ qua" },
};
export const debtStatuses: Record<string, { label: string; color?: string }> = {
  OUTSTANDING: { label: "Còn nợ", color: "red" }, RECOGNIZED: { label: "Đã miễn / chuyển điểm", color: "green" }, REPLACED: { label: "Đã thay thế", color: "green" },
};

const num = (value: unknown) => typeof value === "number" ? String(value) : "?";
const nums = (value: unknown) => Array.isArray(value) ? value.map(num).join(" / ") : "?";
const percent = (value: unknown) => typeof value === "number" ? `${Math.round(value * 1000) / 10}%` : "?";
const list = (value: unknown) => Array.isArray(value) ? value : [];

// criterionRule states when a criterion is violated, from its parameters (SPEC 09 §3.1).
export function criterionRule(criterion: Pick<Criterion, "criterion_type" | "params">) {
  const p = criterion.params;
  switch (criterion.criterion_type) {
    case "TERM_FAILED_CREDIT_RATIO":
      return `TC không đạt trên ${typeof p.max_ratio === "number" ? Math.round(p.max_ratio * 1000) / 10 : "?"}% TC đăng ký trong kỳ`;
    case "OUTSTANDING_FAILED_CREDITS":
      return `TC nợ đọng từ đầu khóa trên ${num(p.max_credits)} TC; môn đã miễn, chuyển điểm hoặc thay bằng môn cùng nhóm tự chọn không tính nợ`;
    case "TERM_GPA":
      return `TB học kỳ dưới ${num(p.first_term_min)} ở học kỳ đầu, dưới ${num(p.min)} ở các kỳ sau`;
    case "NO_REGISTRATION": {
      const skip = Array.isArray(p.skip_term_codes) && p.skip_term_codes.length > 0 ? `; không xét ${p.skip_term_codes.join(", ")}` : "";
      return `Đã học kỳ trước nhưng không đăng ký học phần trong kỳ${skip}`;
    }
    case "CUMULATIVE_GPA_BY_YEAR":
      return `TB tích lũy dưới ${nums(p.min_by_year)} theo trình độ năm (mốc ${nums(p.credit_milestones)} TC tích lũy)`;
  }
  return "";
}

// levelRanges describes the range of levels 1–3 of a criterion; level 4 is its rule (SPEC 09 §3).
export function levelRanges(criterion: Pick<Criterion, "criterion_type" | "params">): string[] {
  const p = criterion.params;
  switch (criterion.criterion_type) {
    case "TERM_FAILED_CREDIT_RATIO":
    case "OUTSTANDING_FAILED_CREDITS": {
      const format = criterion.criterion_type === "TERM_FAILED_CREDIT_RATIO" ? percent : (v: unknown) => `${num(v)} TC`;
      const max = criterion.criterion_type === "TERM_FAILED_CREDIT_RATIO" ? p.max_ratio : p.max_credits;
      const [c1, c2, c3] = list(p.level_cuts);
      return [`trên ${format(c1)}`, `trên ${format(c2)}`, `trên ${format(c3)} đến ${format(max)}`];
    }
    case "TERM_GPA":
    case "CUMULATIVE_GPA_BY_YEAR": {
      const [m1, m2, m3] = list(p.level_margins);
      return [`dưới ngưỡng + ${num(m1)}`, `dưới ngưỡng + ${num(m2)}`, `dưới ngưỡng + ${num(m3)}`];
    }
  }
  return [];
}

export const evidenceStatuses: Record<string, { label: string; color?: string }> = {
  VIOLATED: { label: "Vi phạm", color: "red" }, MET: { label: "Đạt", color: "green" },
  NO_DATA: { label: "Chưa đủ dữ liệu", color: "orange" }, NOT_APPLICABLE: { label: "Không áp dụng" },
  PENDING_SCORES: { label: "Kỳ chưa chốt điểm", color: "gold" },
};

const json = (method: string, body?: unknown): RequestInit => ({
  method, headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body),
});
// warningApi binds the calls the two kinds of warnings share to one of them.
export function warningApi(name: "academic-warnings" | "conduct-warnings") {
  const base = `/api/v1/${name}`;
  return {
    listCriterionTypes: () => fetchJSON(base + "/criteria-types", z.array(criterionTypeSchema)),
    listCriteriaSets: () => fetchJSON(base + "/criteria-sets", z.array(criteriaSetSchema)),
    saveCriteriaSet: (id: number | undefined, body: CriteriaSetInput) =>
      fetchJSON(base + "/criteria-sets" + (id ? "/" + id : ""), criteriaSetSchema, json(id ? "PUT" : "POST", body)),
    deleteCriteriaSet: (id: number) => fetchJSON(base + "/criteria-sets/" + id, z.null(), { method: "DELETE" }),
    makeDefaultCriteriaSet: (id: number) => fetchJSON(base + "/criteria-sets/" + id + "/make-default", criteriaSetSchema, { method: "POST" }),
    listRuns: (termId: number) => fetchJSON(base + "/runs?academic_term_id=" + termId, z.array(runSchema)),
    listAssessments: (params: URLSearchParams) => fetchJSON(base + "/assessments?" + params, resultPageSchema),
    reviewResult: (id: number, body: { review_status: string; review_note: string }) =>
      fetchJSON(base + "/assessments/" + id, reviewSchema, json("PATCH", body)),
    studentHistory: (studentId: string) => fetchJSON(`/api/v1/students/${encodeURIComponent(studentId)}/${name}`, historySchema),
  };
}
export const {
  listCriterionTypes, listCriteriaSets, saveCriteriaSet, deleteCriteriaSet, makeDefaultCriteriaSet, listRuns, listAssessments, reviewResult,
  studentHistory: studentWarningHistory,
} = warningApi("academic-warnings");

// A run and its preview differ between the kinds; these are the academic ones.
const base = "/api/v1/academic-warnings";
export const createRun = (termId: number, setId: number, scope: RunScope, copy?: RunCopy) =>
  fetchJSON(base + "/runs", runSchema, json("POST", { academic_term_id: termId, criteria_set_id: setId, ...scope, ...copy }));
export const previewRun = (termId: number, scope: RunScope, sourceTermId?: number) =>
  fetchJSON(base + "/run-preview?" + new URLSearchParams({
    academic_term_id: String(termId), cohort_ids: scope.cohort_ids.join(","), student_class_ids: scope.student_class_ids.join(","),
    ...(sourceTermId ? { copy_source_term_id: String(sourceTermId) } : {}),
  }), runPreviewSchema);

const conductBase = "/api/v1/conduct-warnings";
const conductRunPreviewSchema = z.object({ student_count: z.number(), scored_students: z.number(), excluded_students: z.number() });
export const createConductRun = (termId: number, setId: number, scope: RunScope) =>
  fetchJSON(conductBase + "/runs", runSchema, json("POST", { academic_term_id: termId, criteria_set_id: setId, ...scope }));
export const previewConductRun = (termId: number, scope: RunScope) =>
  fetchJSON(conductBase + "/run-preview?" + new URLSearchParams({
    academic_term_id: String(termId), cohort_ids: scope.cohort_ids.join(","), student_class_ids: scope.student_class_ids.join(","),
  }), conductRunPreviewSchema);

// What the 0-100% index of a result means, shown beside it.
export const scoreHelp = "Vị trí của sinh viên giữa các mốc mức, không phải xác suất bị cảnh báo: 80% là ngưỡng quy chế, mỗi mức rộng 20 điểm. Chỉ số chung là chỉ số cao nhất trong các tiêu chí.";
