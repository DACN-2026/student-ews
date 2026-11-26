export type RunTerm = { id: string; termCode: string; termName: string; isCurrent?: boolean; isSummer?: boolean };
export type RunYear = { id: string; yearCode: string; isCurrent?: boolean; terms: RunTerm[] };
/** A cohort and curriculum pair that has students, as the API lists it. */
export type RunGroup = { cohortId: string; cohortCode: string; trainingProgramId: string; programCode: string; programName: string; studentCount: number };

const SPECIALIZATIONS: Record<string, string> = { PM: "Kỹ thuật phần mềm", MMT: "Mạng máy tính", KHDL: "Khoa học dữ liệu" };

/** The source often names a curriculum by its code only. */
function groupName({ programCode, programName }: RunGroup) {
  if (programName && programName !== programCode) return programName;
  if (/^CQ\d{2}CT$/.test(programCode)) return "Chưa chia chuyên ngành";
  return SPECIALIZATIONS[programCode.match(/^CQ\d{2}CT-(\w+)$/)?.[1] ?? ""] ?? "";
}

export const groupKey = (group: Pick<RunGroup, "cohortId" | "trainingProgramId">) => `${group.cohortId}|${group.trainingProgramId}`;

export function groupOptionLabel(group: RunGroup) {
  const name = groupName(group);
  return [group.cohortCode, name ? `${name} (${group.programCode})` : group.programCode, `${group.studentCount} sinh viên`].join(" · ");
}

/** The group on screen when it can still be run, otherwise the first one. */
export function defaultGroupKey(groups: RunGroup[], viewed?: Pick<RunGroup, "cohortId" | "trainingProgramId"> | null) {
  const match = viewed && groups.find((group) => groupKey(group) === groupKey(viewed));
  const chosen = match || groups[0];
  return chosen ? groupKey(chosen) : "";
}

/** The current term and the ones before it, newest first. */
export function runTerms(years: RunYear[]) {
  const terms = years.flatMap((year) => year.terms.map((term) => ({ term, order: `${year.yearCode}|${term.termCode}`, yearCode: year.yearCode })));
  const current = terms.filter((item) => item.term.isCurrent).map((item) => item.order).sort().at(-1);
  return terms
    .filter((item) => !current || item.order <= current)
    .sort((a, b) => b.order.localeCompare(a.order))
    .map(({ term, yearCode }) => ({
      id: term.id,
      isCurrent: Boolean(term.isCurrent),
      label: `${term.termCode} ${yearCode}${term.isCurrent ? " (kỳ hiện tại)" : term.isSummer ? " · học kỳ hè" : ""}`,
    }));
}
