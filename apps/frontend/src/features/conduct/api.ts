import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

const sourceSchema = z.object({
 YearStudy:z.string(),TermId:z.string(),Id:z.string(),Orders:z.number(),StudentID:z.string(),
 LastName:z.string(),FirstName:z.string(),BirthDay:z.string().nullable(),ClassStudentID:z.string(),
 StudentScore:z.number().nullable(),ClassScore:z.number().nullable(),DepartmentScore:z.number().nullable(),LastScore:z.number().nullable(),
 StatusID:z.number().nullable(),UpdateDay:z.string().nullable(),UpdateStaff:z.string().nullable(),
});
const scoreSchema = z.object({
 id:z.number(),student_id:z.string(),name:z.string(),academic_year_id:z.number(),academic_term_id:z.number(),student_class_id:z.number(),year_study:z.string(),term_id:z.string(),class_code:z.string(),
 source_data:sourceSchema,created_at:z.string(),updated_at:z.string(),imported_by:z.number().optional(),
});
export type ConductScore = z.infer<typeof scoreSchema>;
const pagination = z.object({ page: z.number(), page_size: z.number(), total_count: z.number() });
const pageSchema = z.object({
  items: z.array(scoreSchema), pagination,
  // Set only when the chosen term holds no score: where the latest ones are.
  latest_term: z.object({ academic_year_id: z.number(), academic_term_id: z.number(), year_study: z.string(), term_code: z.string() }).nullish(),
});
const importSchema = z.object({
  total: z.number(), create: z.number(), update: z.number(), unchanged: z.number(),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
  changes: z.array(z.object({row:z.number(),student_id:z.string(),before_data:sourceSchema.nullable(),after_data:sourceSchema,warnings:z.array(z.string())})),
  confirmed: z.boolean(), preview_token: z.string(), needs_confirmation: z.boolean(),
});
export type ConductScoreImportResult = z.infer<typeof importSchema>;
export const listConductScores = (params: URLSearchParams, studentId?: string) => fetchJSON(
  (studentId ? "/api/v1/students/" + encodeURIComponent(studentId) + "/conduct-scores" : "/api/v1/conduct-scores") + "?" + params, pageSchema,
);
// One row per term, so a single page of 100 covers every term of a student.
// The summer term HK03 is never assessed for conduct, so a student's terms leave it out.
export const studentConductScores = async (studentId: string) => {
  const page = await listConductScores(new URLSearchParams({ page: "1", page_size: "100" }), studentId);
  return { ...page, items: page.items.filter((item) => item.term_id !== "HK03") };
};
export const conductScoreHistory = (id: number, page: number) => fetchJSON(
  `/api/v1/conduct-scores/${id}/history?page=${page}&page_size=20`,
  z.object({ items: z.array(z.object({ id: z.number(), action: z.string(), admin_id: z.number(), occurred_at: z.string(), before_data: z.unknown(), after_data: z.unknown() })), pagination }),
);
export const importConductScores = (contents: string, confirm: boolean, token = "") => fetchJSON(
  "/api/v1/conduct-scores/imports/" + (confirm ? "confirm" : "preview") + "?" + new URLSearchParams({ preview_token: token }),
  importSchema, { method: "POST", headers: { "Content-Type": "application/json" }, body: contents },
);

const catalogPageSchema = z.object({
 items:z.array(z.object({id:z.number(),code:z.string(),name:z.string().nullable().optional(),academic_year_id:z.number().optional(),cohort_id:z.number().optional()})),
 pagination,
});
// Load every page so choices remain available beyond the catalog's 100-row limit.
export async function conductCatalogOptions(resource: "academic-years" | "academic-terms" | "cohorts" | "student-classes", parentId?: number) {
 const items: z.infer<typeof catalogPageSchema>["items"] = [];
 for (let page = 1; ; page++) {
  const params = new URLSearchParams({page:String(page),page_size:"100"});
  if(parentId !== undefined)params.set("parent_id",String(parentId));
  // An advisor is only offered the classes assigned to them.
  if(resource === "student-classes")params.set("assigned","1");
  const result = await fetchJSON("/api/v1/catalog/" + resource + "?" + params, catalogPageSchema);
  items.push(...result.items);
  if(items.length >= result.pagination.total_count || result.items.length === 0)return items;
 }
}
