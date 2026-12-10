import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

const sourceSchema = z.object({
 StudentID:z.string(),FeeObjectID:z.number().int(),YearStudy:z.string(),TermID:z.string(),
 FeeObjectDicID:z.string(),FeeObjectDicName:z.string(),Coefficient:z.string(),DecisionNumber:z.string(),
});
const exemptionSchema = z.object({
 id:z.number(),student_id:z.string(),name:z.string(),fee_object_id:z.number(),
 year_study:z.string(),term_id:z.string(),fee_object_dic_id:z.string(),coefficient_basis_points:z.number(),decision_number:z.string(),
 source_data:sourceSchema,created_at:z.string(),updated_at:z.string(),imported_by:z.number().optional(),
});
export type TuitionExemption = z.infer<typeof exemptionSchema>;
const pagination = z.object({ page: z.number(), page_size: z.number(), total_count: z.number() });
const pageSchema = z.object({
  items: z.array(exemptionSchema), pagination,
});
const importSchema = z.object({
  total: z.number(), create: z.number(), update: z.number(), unchanged: z.number(),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
  confirmed: z.boolean(), preview_token: z.string(), needs_confirmation: z.boolean(),
});
export type TuitionExemptionImportResult = z.infer<typeof importSchema>;
export const listTuitionExemptions = (params: URLSearchParams, studentId?: string) => fetchJSON(
  (studentId ? "/api/v1/students/" + encodeURIComponent(studentId) + "/tuition-exemptions" : "/api/v1/tuition-exemptions") + "?" + params, pageSchema,
);
export const getTuitionExemption = (id: number) => fetchJSON("/api/v1/tuition-exemptions/" + id, exemptionSchema);
export const tuitionExemptionHistory = (id: number, page: number) => fetchJSON(
  `/api/v1/tuition-exemptions/${id}/history?page=${page}&page_size=20`,
  z.object({ items: z.array(z.object({ id: z.number(), action: z.string(), admin_id: z.number(), occurred_at: z.string(), before_data: z.unknown(), after_data: z.unknown() })), pagination }),
);
export const importTuitionExemptions = (contents: string, confirm: boolean, token = "") => fetchJSON(
  "/api/v1/tuition-exemptions/imports/" + (confirm ? "confirm" : "preview") + "?" + new URLSearchParams({ preview_token: token }),
  importSchema, { method: "POST", headers: { "Content-Type": "application/json" }, body: contents },
);

export const exemptionCategories = () => fetchJSON("/api/v1/tuition-exemptions/categories", z.array(z.object({ code:z.string(),name:z.string() })));
