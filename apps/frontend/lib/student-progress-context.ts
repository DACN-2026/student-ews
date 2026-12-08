import { withTerm } from "./term-choice";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The student an address asks to open; anything but an id is ignored. */
export function linkedStudentId(search: string): string | null {
  const id = new URLSearchParams(search).get("student");
  return id && UUID.test(id) ? id : null;
}

export function progressHref(studentId: string, termValue: string | null) {
  return withTerm(`/training-progress?${new URLSearchParams({ student: studentId })}`, termValue);
}

/** A saved warning result fixes its own point in time, so it wins over a chosen term. */
export function studentProgressEndpoint(studentId: string, warningResultId?: string, academicTermId?: string) {
  const base = `/api/v1/students/${encodeURIComponent(studentId)}/training-progress`;
  if (warningResultId) return `${base}?${new URLSearchParams({ warningResultId })}`;
  return academicTermId ? `${base}?${new URLSearchParams({ academicTermId })}` : base;
}
