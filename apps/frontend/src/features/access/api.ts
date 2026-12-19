import { z } from "zod";
import { fetchJSON, roleCodes, type RoleCode } from "../../shared/api/client";

const base = "/api/v1/access";
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const roleSchema = z.object({ code: z.enum(roleCodes), name: z.string(), full_scope: z.boolean(), permissions: z.array(z.string()) });
export type AccessRole = z.infer<typeof roleSchema>;
const accountSchema = z.object({
  id: z.number(), username: z.string(), full_name: z.string(), email: z.string(), is_active: z.boolean(),
  must_change_password: z.boolean(), last_login_at: z.string().nullable(), created_at: z.string(), roles: z.array(z.enum(roleCodes)),
});
export type Account = z.infer<typeof accountSchema>;
const assignmentSchema = z.object({
  id: z.number(), account_id: z.number(), student_class_id: z.number(), academic_year_id: z.number(), created_at: z.string(),
  username: z.string(), full_name: z.string(), is_active: z.boolean(), has_advisor_role: z.boolean(),
  class_code: z.string(), class_name: z.string(), academic_year_code: z.string(),
});
export type AdvisorAssignment = z.infer<typeof assignmentSchema>;
const accountDetailSchema = accountSchema.extend({ assignments: z.array(assignmentSchema) });
const historySchema = z.array(z.object({
  id: z.number(), action: z.string(), admin_id: z.number(), actor_username: z.string(), occurred_at: z.string(),
  before_data: z.unknown(), after_data: z.unknown(),
}));

export type AccountInput = { username: string; full_name: string; email: string; roles: RoleCode[]; password: string };
export type AccountUpdate = Partial<{ full_name: string; email: string; roles: RoleCode[]; is_active: boolean }>;

export const listRoles = () => fetchJSON(base + "/roles", z.array(roleSchema));
export function listAccounts(filters: { q?: string; role?: string; active?: string } = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value) as [string, string][]);
  return fetchJSON(base + "/accounts?" + query, z.array(accountSchema));
}
export const createAccount = (body: AccountInput) => fetchJSON(base + "/accounts", accountDetailSchema, json("POST", body));
export const updateAccount = (id: number, body: AccountUpdate) => fetchJSON(base + "/accounts/" + id, accountDetailSchema, json("PATCH", body));
export const resetPassword = (id: number, password: string) => fetchJSON(base + "/accounts/" + id + "/reset-password", z.null(), json("POST", { password }));
export async function accountHistory(id: number) {
  const items = await fetchJSON(base + "/accounts/" + id + "/history", historySchema);
  return { items, pagination: { total_count: items.length } };
}

export function listAssignments(filters: { academic_year_id?: number; student_class_id?: number; account_id?: number } = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, String(value));
  return fetchJSON(base + "/advisor-assignments?" + query, z.array(assignmentSchema));
}
export const createAssignments = (body: { academic_year_id: number; student_class_id: number; account_ids: number[] }) =>
  fetchJSON(base + "/advisor-assignments", z.array(z.unknown()), json("POST", body));
export const deleteAssignment = (id: number) => fetchJSON(base + "/advisor-assignments/" + id, z.null(), { method: "DELETE" });
export const copyAssignments = (body: { from_academic_year_id: number; to_academic_year_id: number }) =>
  fetchJSON(base + "/advisor-assignments/copy", z.object({ copied: z.number() }), json("POST", body));

export const myAssignments = () => fetchJSON("/api/v1/auth/me/assignments", z.array(assignmentSchema));

export const permissionLabels: Record<string, string> = {
  "catalog.write": "Danh mục",
  "curriculum.write": "Học phần, CTĐT, kế hoạch học kỳ",
  "students.import": "Nhập hồ sơ sinh viên",
  "students.contacts.write": "Cập nhật liên hệ sinh viên",
  "students.notes.write": "Ghi chú sinh viên",
  "decisions.import": "Nhập quyết định sinh viên",
  "tuition.import": "Nhập miễn giảm học phí",
  "conduct.import": "Nhập điểm rèn luyện",
  "activities.import": "Nhập dữ liệu hoạt động",
  "registrations.import": "Nhập đăng ký học phần",
  "scores.import": "Nhập điểm học phần",
  "warnings.criteria.write": "Bộ tiêu chí cảnh báo",
  "warnings.run": "Chạy đợt đánh giá cảnh báo",
  "warnings.review": "Xem xét kết quả cảnh báo",
  "curriculum_progress.run": "Chạy kiểm tra hoàn thành khung CTĐT",
  "accounts.manage": "Tài khoản, vai trò, phân công GVCN",
};

// System log (SPEC 13 §5.3).
export type LogFilters = Partial<{
  page: number; account_id: number; event_type: string; entity_type: string; action: string; request_id: string; from: string; to: string;
}>;
const logQuery = (filters: LogFilters) => {
  const query = new URLSearchParams({ page_size: "20" });
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, String(value));
  return query;
};
const pagination = z.object({ page: z.number(), page_size: z.number(), total_count: z.number() });
const authEventSchema = z.object({
  id: z.number(), event_type: z.string(), admin_id: z.number().nullable(), request_id: z.string().nullable(), occurred_at: z.string(),
  username: z.string(), full_name: z.string(),
});
export type AuthEvent = z.infer<typeof authEventSchema>;
const auditEventSchema = z.object({
  id: z.number(), entity_type: z.string(), entity_id: z.number(), action: z.string(), admin_id: z.number(),
  actor_username: z.string(), actor_full_name: z.string(), request_id: z.string().nullable(), occurred_at: z.string(),
});
export type AuditEvent = z.infer<typeof auditEventSchema>;
const auditEventDetailSchema = auditEventSchema.extend({ before_data: z.unknown(), after_data: z.unknown() });

export const listAuthEvents = (filters: LogFilters) =>
  fetchJSON(base + "/auth-events?" + logQuery(filters), z.object({ items: z.array(authEventSchema), pagination }));
export const listAuditEvents = (filters: LogFilters) =>
  fetchJSON(base + "/audit-events?" + logQuery(filters), z.object({ items: z.array(auditEventSchema), pagination }));
export const auditEventKinds = () =>
  fetchJSON(base + "/audit-events/kinds", z.array(z.object({ entity_type: z.string(), action: z.string(), events: z.number() })));
export const getAuditEvent = (id: number) => fetchJSON(base + "/audit-events/" + id, auditEventDetailSchema);
