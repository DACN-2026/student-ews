import { z } from "zod";
import { fetchJSON } from "../../shared/api/client";

export const noteSchema = z.object({
  id: z.number(),
  student_id: z.string(),
  content: z.string(),
  created_by: z.number(),
  created_by_name: z.string(),
  created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }).nullable(),
  deleted_at: z.string().datetime({ offset: true }).nullable(),
});
export type StudentNote = z.infer<typeof noteSchema>;
const notePageSchema = z.object({
  items: z.array(noteSchema),
  pagination: z.object({
    page: z.number(),
    page_size: z.number(),
    total_count: z.number(),
  }),
});
const notesPath = (studentId: string) =>
  "/api/v1/students/" + encodeURIComponent(studentId) + "/notes";
export const listStudentNotes = (studentId: string, page: number) =>
  fetchJSON(
    notesPath(studentId) + "?page=" + page + "&page_size=20",
    notePageSchema,
  );
export const saveStudentNote = (
  studentId: string,
  noteId: number | null,
  content: string,
) =>
  fetchJSON(
    notesPath(studentId) + (noteId === null ? "" : "/" + noteId),
    noteSchema,
    {
      method: noteId === null ? "POST" : "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    },
  );
export const deleteStudentNote = (studentId: string, noteId: number) =>
  fetchJSON(notesPath(studentId) + "/" + noteId, z.null(), {
    method: "DELETE",
  });
