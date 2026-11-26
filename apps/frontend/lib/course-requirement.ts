export type RequirementKind = "mandatory" | "elective" | "unknown";

/** The source stores both Vietnamese labels and English codes. */
export function requirementKind(value?: string | null): RequirementKind {
  const text = (value || "").trim().toLocaleLowerCase("vi");
  if (text.includes("bắt") || text === "mandatory" || text === "compulsory") return "mandatory";
  if (text.includes("tự chọn") || text === "elective" || text === "optional") return "elective";
  return "unknown";
}

export function requirementLabel(value?: string | null) {
  const kind = requirementKind(value);
  return kind === "mandatory" ? "Bắt buộc" : kind === "elective" ? "Tự chọn" : value?.trim() || "Chưa rõ";
}

/** Credits of a catalog course; curricula may record different values. */
export function formatCatalogCredits(values?: number[] | null) {
  return values?.length ? `${values.join(" / ")} TC` : "—";
}

export function formatCourseHours(theory?: number | null, practice?: number | null) {
  if (theory == null && practice == null) return "—";
  const hours = (value?: number | null) => value == null ? "—" : `${value}h`;
  return `${hours(theory)} / ${hours(practice)}`;
}
