import { compareAcademicTerms, type AcademicTermLinkInput } from "../academic-terms";

export type RegulatoryOutcome = "BREACHED" | "NOT_BREACHED" | "UNRESOLVED";
export type SequenceTerm = AcademicTermLinkInput & { label: string };
export type WarningSequenceInput = {
  terms: SequenceTerm[];
  endTermId: string;
  /** Terms with a live warning decision for this student. */
  officialTermIds: ReadonlySet<string>;
  /** Terms for which the School has issued warnings to anyone. */
  issuedTermIds: ReadonlySet<string>;
  leaveTermIds: ReadonlySet<string>;
  appealedTermIds: ReadonlySet<string>;
  /** The system's Article 18 result for the end term; used only while that term has no decisions. */
  endTermOutcome?: RegulatoryOutcome;
  threshold: 2 | 3;
};
/** TB 1270/TB-ĐHĐL: from HK2 2024-2025 two consecutive terms reach the dismissal line; earlier QĐ 600 asks for three. */
export function dismissalThreshold(term: { academicYearCode: string; termOrder: number }): 2 | 3 {
  return term.academicYearCode > "2024-2025" || term.academicYearCode === "2024-2025" && term.termOrder >= 2 ? 2 : 3;
}
export type WarningSequence = {
  official: number;
  provisional: 0 | 1;
  level: number;
  threshold: 2 | 3;
  status: "NONE" | "ATTENTION" | "DISMISSAL_RISK";
  insufficientTermIds: string[];
  lastIssuedTermId: string | null;
  endTermOutcome: RegulatoryOutcome | null;
  terms: Array<{ termId: string; label: string; kind: "DECISION" | "PROVISIONAL" | "LEAVE"; appealed: boolean }>;
};

/** Consecutive academic warnings: decisions for issued terms plus at most one provisional term. */
export function buildWarningSequence(input: WarningSequenceInput): WarningSequence {
  const end = input.terms.find(term => term.id === input.endTermId);
  const main = end ? input.terms.filter(term => !term.isSummer && compareAcademicTerms(term, end) <= 0).sort(compareAcademicTerms) : [];
  let lastIssued = main.length - 1;
  while (lastIssued >= 0 && !input.issuedTermIds.has(main[lastIssued].id)) lastIssued--;
  const entry = (term: SequenceTerm, kind: WarningSequence["terms"][number]["kind"]) =>
    ({ termId: term.id, label: term.label, kind, appealed: input.appealedTermIds.has(term.id) });

  let official = 0;
  const newestFirst: WarningSequence["terms"] = [];
  let skippedLeave: WarningSequence["terms"] = [];
  for (let index = lastIssued; index >= 0; index--) {
    const term = main[index];
    if (input.officialTermIds.has(term.id)) {
      newestFirst.push(...skippedLeave, entry(term, "DECISION"));
      skippedLeave = [];
      official++;
    } else if (input.leaveTermIds.has(term.id)) skippedLeave.push(entry(term, "LEAVE"));
    else break;
  }
  const terms = newestFirst.reverse();

  const unissued = main.slice(lastIssued + 1);
  const latest = unissued.at(-1);
  // Unknown terms between the last decisions and the end term break the link between the two.
  const between = lastIssued < 0 ? [] : unissued.slice(0, -1).filter(term => !input.leaveTermIds.has(term.id));
  const endTermOutcome = latest && !input.leaveTermIds.has(latest.id) ? input.endTermOutcome ?? "UNRESOLVED" : null;
  const provisional = endTermOutcome === "BREACHED" ? 1 : 0;
  if (provisional) terms.push(entry(latest!, "PROVISIONAL"));
  const level = endTermOutcome === "NOT_BREACHED" ? 0 : between.length ? provisional : official + provisional;
  return {
    official, provisional, level, threshold: input.threshold,
    status: level >= input.threshold ? "DISMISSAL_RISK" : level >= 2 ? "ATTENTION" : "NONE",
    insufficientTermIds: [...between.map(term => term.id), ...(endTermOutcome === "UNRESOLVED" ? [latest!.id] : [])],
    lastIssuedTermId: lastIssued >= 0 ? main[lastIssued].id : null,
    endTermOutcome,
    terms,
  };
}
