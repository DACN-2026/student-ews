import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

const sourceSchema = z.object({
  YearStudy: z.string(), TermID: z.string(), StudentID: z.string(),
  DecisionNumber: z.string(), DecisionAlias: z.string(), SignStaff: z.string(),
  SignDate: z.string(), DecisionTypeID: z.number().int(), DecisionName: z.string(),
  Reason: z.string(), FullText: z.string(), UpdateStaff: z.string().nullable(), UpdateDate: z.string(),
});
export const decisionSchema = z.object({
  academic_year_id: z.number(), academic_term_id: z.number(),
  id: z.number(), student_id: z.string(), name: z.string(), decision_number: z.string(),
  year_study: z.string(), term_id: z.string(), decision_type_id: z.number(),
  is_academic_warning: z.boolean(),
  sign_date: z.string(), source_update_date: z.string(), source_data: sourceSchema,
  created_at: z.string(), updated_at: z.string(), imported_by: z.number().optional(),
});
export type Decision = z.infer<typeof decisionSchema>;
const pagination = z.object({ page: z.number(), page_size: z.number(), total_count: z.number() });
const pageSchema = z.object({
  items: z.array(decisionSchema), pagination,
  summary: z.object({ academic_warning_count: z.number(), academic_warning_student_count: z.number() }),
});
const importSchema = z.object({
  total: z.number(), create: z.number(), update: z.number(), unchanged: z.number(),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
  confirmed: z.boolean(), preview_token: z.string(), needs_confirmation: z.boolean(),
});
export type DecisionImportResult = z.infer<typeof importSchema>;
export const listDecisions = (params: URLSearchParams, studentId?: string) => fetchJSON(
  (studentId ? "/api/v1/students/" + encodeURIComponent(studentId) + "/decisions" : "/api/v1/student-decisions") + "?" + params, pageSchema,
);
export const getDecision = (id: number) => fetchJSON("/api/v1/student-decisions/" + id, decisionSchema);
export const decisionHistory = (id: number, page: number) => fetchJSON(
  `/api/v1/student-decisions/${id}/history?page=${page}&page_size=20`,
  z.object({ items: z.array(z.object({ id: z.number(), action: z.string(), admin_id: z.number(), occurred_at: z.string(), before_data: z.unknown(), after_data: z.unknown() })), pagination }),
);
export const importDecisions = (contents: string, confirm: boolean, token = "") => fetchJSON(
  "/api/v1/student-decisions/imports/" + (confirm ? "confirm" : "preview") + "?" + new URLSearchParams({ preview_token: token }),
  importSchema, { method: "POST", headers: { "Content-Type": "application/json" }, body: contents },
);
