import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

const importSchema = z.object({
  activities: z.number(), participations: z.number(), evidence: z.number(), replaced: z.number(),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
  confirmed: z.boolean(),
});
export type ActivityImportResult = z.infer<typeof importSchema>;
export type ActivityLists = Record<"activities" | "participations" | "evidence", unknown[]>;
const termSchema = z.object({ academic_term_id: z.number(), term_code: z.string(), year_code: z.string() });
const studentActivitiesSchema = z.object({
  // Null when the chosen term, or any term, has no activity data.
  term: termSchema.nullable(), terms: z.array(termSchema),
  items: z.array(z.object({
    activity_id: z.number(), name: z.string(), ended_at: z.string(),
    // The three statuses are null when the student did not register.
    registration_status: z.string().nullable(), attendance_status: z.string().nullable(), evidence_status: z.string().nullable(),
    attendance_recorded: z.boolean(), joined: z.boolean(),
  })),
});
export type StudentActivity = z.infer<typeof studentActivitiesSchema>["items"][number];
// Without a term the latest one with activity data is returned.
export const studentActivities = (studentId: string, termId?: number) => fetchJSON(
  `/api/v1/students/${encodeURIComponent(studentId)}/activities${termId ? `?academic_term_id=${termId}` : ""}`, studentActivitiesSchema,
);
export const importActivities = (lists: ActivityLists, confirm: boolean) => fetchJSON(
  "/api/v1/activities/imports/" + (confirm ? "confirm" : "preview"),
  importSchema, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lists) },
);
