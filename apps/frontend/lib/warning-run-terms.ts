/** A term as the warning report lists it, newest first. */
export type WarningRunTerm = { value: string; label: string; isSummer: boolean; isCurrent?: boolean; gradesFinalizedAt: string | null };

export const latestFinalizedMainTermId = (newestFirst: WarningRunTerm[]) =>
  newestFirst.find((term) => !term.isSummer && !term.isCurrent && term.gradesFinalizedAt)?.value ?? "";
