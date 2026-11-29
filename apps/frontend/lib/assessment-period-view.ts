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

export function graduationListUrl(selected: TermOption | null) {
  const base = "/api/v1/graduation-evaluations?pageSize=100&status=completed&latestPerScope=true";
  return selected ? `${base}&assessmentAcademicTermId=${selected.id}` : base;
}

type RunTerm = { assessmentAcademicYear?: string | null; assessmentTermCode?: string | null };

/** `options` is newest first, so the first one with a run is the latest. */
export function latestRunTerm(runs: RunTerm[], options: TermOption[]): TermOption | null {
  return options.find(option => runs.some(run =>
    run.assessmentAcademicYear === option.academicYear && run.assessmentTermCode === option.termCode)) ?? null;
}

/** The term of the run on screen; without one, the newest term that has a run. */
export function graduationShownTerm(shown: RunTerm | null, runs: RunTerm[], options: TermOption[]): TermOption | null {
  return (shown ? latestRunTerm([shown], options) : null) ?? latestRunTerm(runs, options);
}
