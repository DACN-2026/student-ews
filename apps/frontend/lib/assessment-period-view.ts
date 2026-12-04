import type { TermOption } from "./term-choice";

/** Summer is never assessed for warnings, and a term nobody has been assessed in is not zero warnings. */
export function warningPeriodView(selected: TermOption | null, assessed: number | null) {
  if (selected?.isSummer) return { kind: "SUMMER" as const, anchor: selected.anchor };
  if (selected && assessed === 0) return { kind: "UNEVALUATED" as const, message: "Chưa đánh giá" };
  return { kind: "RESULTS" as const };
}

/** A file for a term without results would print zero warnings, so none is offered. */
export function warningsExportable(view: ReturnType<typeof warningPeriodView>) {
  return view.kind === "RESULTS";
}
