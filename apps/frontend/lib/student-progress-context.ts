/** A saved warning result fixes its own point in time, so it wins over a chosen term. */
export function studentProgressEndpoint(studentId: string, warningResultId?: string, academicTermId?: string) {
  const base = `/api/v1/students/${encodeURIComponent(studentId)}/training-progress`;
  if (warningResultId) return `${base}?${new URLSearchParams({ warningResultId })}`;
  return academicTermId ? `${base}?${new URLSearchParams({ academicTermId })}` : base;
}
