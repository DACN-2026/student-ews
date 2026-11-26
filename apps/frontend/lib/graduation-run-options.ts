export type RunCohort = { id: string; cohortCode: string; cohortName: string };
export type RunProgram = { id: string; programCode: string; programName: string };
export type RunTerm = { id: string; termCode: string; termName: string; isCurrent?: boolean; isSummer?: boolean };
export type RunYear = { id: string; yearCode: string; isCurrent?: boolean; terms: RunTerm[] };

export const cohortOptionLabel = (cohort: RunCohort) => `${cohort.cohortCode} - ${cohort.cohortName}`;
export const programOptionLabel = (program: RunProgram) => `${program.programCode} - ${program.programName}`;
export const termOptionLabel = (term: RunTerm) => `${term.termCode} - ${term.termName}`;

export function defaultTermId(year?: RunYear) {
  const terms = year?.terms || [];
  return (terms.find((term) => term.isCurrent) || terms.find((term) => !term.isSummer) || terms[0])?.id || "";
}

export function graduationRunDefaults(cohorts: RunCohort[], programs: RunProgram[], years: RunYear[]) {
  const year = years.find((item) => item.isCurrent) || years[0];
  return { cohortId: cohorts[0]?.id || "", programId: programs[0]?.id || "", yearId: year?.id || "", termId: defaultTermId(year) };
}
