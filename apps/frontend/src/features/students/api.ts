import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";
import { decisionSchema } from "../decisions/api";
import { summarySchema } from "../progress/api";
import { studentTermsSchema } from "../registrations/api";
import { noteSchema } from "./notesApi";
import { termRefSchema } from "../scores/api";

const studentSchema = z.object({
  student_id: z.string(),
  note_count: z.number().int().nonnegative().optional(),
  student_class_id: z.number().nullable().optional(),
  cohort_id: z.number().nullable().optional(),
  name: z.string(),
  class_code: z.string(),
  course_code: z.string(),
  status: z.string(),
  status_code: z.string().optional(),
  is_in_class: z.boolean().optional(),
  program_code: z.string(),
  birthday: z.string(),
  gender: z.string(),
  custom_student_phone: z.string(),
  custom_temporary_address: z.string(),
  custom_parent_phone: z.string(),
  imported_at: z.string(),
  custom_updated_at: z.string().nullable(),
  overview: z.record(z.string(), z.unknown()).optional(),
  detail: z.record(z.string(), z.unknown()).optional(),
});
export type Student = z.infer<typeof studentSchema>;
export type Contacts = Pick<
  Student,
  "custom_student_phone" | "custom_temporary_address" | "custom_parent_phone"
>;
const pageSchema = z.object({
  items: z.array(studentSchema),
  pagination: z.object({
    page: z.number(),
    page_size: z.number(),
    total_count: z.number(),
  }),
});
const importSchema = z.object({
  total: z.number(),
  create: z.number(),
  update: z.number(),
  unchanged: z.number(),
  confirmed: z.boolean(),
  class_codes: z.array(z.string()),
  missing_students: z.array(
    z.object({
      student_id: z.string(),
      name: z.string(),
      class_code: z.string(),
    }),
  ),
  missing_token: z.string(),
  needs_confirmation: z.boolean(),
  marked_absent: z.number(),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
});
export type ImportResult = z.infer<typeof importSchema>;
export const listStudents = (params: URLSearchParams) =>
  fetchJSON("/api/v1/students?" + params, pageSchema);
export const getStudent = (id: string) =>
  fetchJSON("/api/v1/students/" + encodeURIComponent(id), studentSchema);
export const saveContacts = (id: string, contacts: Contacts) =>
  fetchJSON(
    "/api/v1/students/" + encodeURIComponent(id) + "/contacts",
    studentSchema,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(contacts),
    },
  );
export async function importStudents(
  kind: string,
  contents: string,
  confirm: boolean,
  classCodes: string[],
  confirmMissing = false,
  missingToken = "",
) {
  const query = new URLSearchParams();
  for (const code of classCodes) query.append("class_code", code);
  if (confirmMissing) query.set("confirm_missing", "true");
  if (missingToken) query.set("missing_token", missingToken);
  return fetchJSON(
    "/api/v1/students/imports/" +
      kind +
      (confirm ? "/confirm" : "/preview") +
      "?" +
      query,
    importSchema,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: contents,
    },
  );
}

export const studentHistory = (id: string) =>
  fetchJSON(
    "/api/v1/students/" + encodeURIComponent(id) + "/history",
    z.object({
      items: z.array(
        z.object({
          id: z.number(),
          action: z.string(),
          admin_id: z.number(),
          occurred_at: z.string(),
          before_data: z.unknown(),
          after_data: z.unknown(),
        }),
      ),
    }),
  );

const statusesSchema = z.object({
  items: z.array(z.object({ code: z.string(), name: z.string(), count: z.number() })),
});
export const listStudentStatuses = () =>
  fetchJSON("/api/v1/students/statuses", statusesSchema);

const optionalNumber = z.number().nullable();
const dashboardSchema = z.object({
  academic_term_id: z.number(),
  year_study: z.string(),
  term_code: z.string(),
  scores_finalized: z.boolean(),
  latest_finalized_term: termRefSchema.nullable(),
  terms: z.array(
    z.object({
      academic_term_id: z.number(),
      year_study: z.string(),
      term_code: z.string(),
      scores_finalized: z.boolean(),
      term_gpa_4: optionalNumber,
      cumulative_gpa_4: optionalNumber,
      term_passed_credits: optionalNumber,
      cumulative_passed_credits: optionalNumber,
      classification: z.string(),
      registered_credits: optionalNumber,
      not_passed: optionalNumber,
      conduct_score: optionalNumber,
      conduct_rank: z.string(),
    }),
  ),
  attention: z
    .object({
      plan_status: z.string(),
      curriculum_status: z.string(),
      warning_level: z.number().nullable(),
      warning_review_status: z.string(),
      reasons: z.array(
        z.object({ key: z.string(), label: z.string(), detail: z.string() }),
      ),
    })
    .nullable(),
  attention_note: z.string(),
  curriculum: summarySchema
    .extend({
      year_study: z.string(),
      term_code: z.string(),
      blocks: z.array(
        z.object({
          code: z.string(),
          parent: z.string(),
          name: z.string(),
          required_credits: optionalNumber,
          counted_credits: z.number(),
          non_accumulating: z.boolean(),
          completed: z.boolean(),
        }),
      ),
    })
    .nullable(),
  curriculum_note: z.string(),
  not_passed: studentTermsSchema.shape.not_passed,
  repeated_courses: z.number(),
  decisions: z.object({
    total: z.number(),
    academic_warnings: z.number(),
    recent: z.array(decisionSchema),
  }),
  notes: z.object({ total: z.number(), latest: noteSchema.nullable() }),
  tuition_exemptions: z.object({ total: z.number() }),
});
export type StudentDashboard = z.infer<typeof dashboardSchema>;
export const studentDashboard = (id: string, termId?: number) =>
  fetchJSON(
    "/api/v1/students/" +
      encodeURIComponent(id) +
      "/dashboard" +
      (termId ? "?academic_term_id=" + termId : ""),
    dashboardSchema,
  );
