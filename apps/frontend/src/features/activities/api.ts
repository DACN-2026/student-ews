import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

const importSchema = z.object({
  activities: z.number(), participations: z.number(), evidence: z.number(), replaced: z.number(),
  errors: z.array(z.object({ row: z.number(), message: z.string() })),
  confirmed: z.boolean(),
});
export type ActivityImportResult = z.infer<typeof importSchema>;
export type ActivityLists = Record<"activities" | "participations" | "evidence", unknown[]>;
export const importActivities = (lists: ActivityLists, confirm: boolean) => fetchJSON(
  "/api/v1/activities/imports/" + (confirm ? "confirm" : "preview"),
  importSchema, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(lists) },
);
