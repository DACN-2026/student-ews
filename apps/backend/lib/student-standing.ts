/** What the School records about a student's whole programme: cumulative GPA, physical education and defence. */
import { assessCertificateRequirements, type CertificateAttempt } from "./academic-course-rules";
import { buildAcademicTermLinks, compareAcademicTerms, type AcademicTermLinkInput } from "./academic-terms";

export type Standing = { cumulativeCredits: number | null; cumulativeGpa4: number | null };

/** Điều 15.8 of QĐ 600: results of the summer that follows a main term belong to that term. */
export function standingTermIds(terms: AcademicTermLinkInput[], assessmentTermId: string): string[] {
  const assessment = terms.find(term => term.id === assessmentTermId);
  if (!assessment) return [];
  const links = buildAcademicTermLinks(terms);
  return terms
    .filter(term => compareAcademicTerms(term, assessment) <= 0
      || (term.isSummer && links.get(term.id)?.previousMainTermId === assessmentTermId))
    .sort(compareAcademicTerms)
    .map(term => term.id);
}

/** The newest row, in the order of `orderedTermIds`, that records cumulative credits, with the term it belongs to. */
export function standingAt(rows: Array<Standing & { academicTermId: string }>, orderedTermIds: string[]): Standing & { academicTermId: string | null } {
  const byTerm = new Map(rows.filter(row => row.cumulativeCredits !== null).map(row => [row.academicTermId, row]));
  const latest = [...orderedTermIds].reverse().map(id => byTerm.get(id)).find(Boolean);
  return { cumulativeCredits: latest?.cumulativeCredits ?? null, cumulativeGpa4: latest?.cumulativeGpa4 ?? null, academicTermId: latest?.academicTermId ?? null };
}

export type CertificateState = "PASSED" | "RECOGNIZED" | "PENDING" | "NOT_PASSED" | "NOT_AVAILABLE";
export type CertificateOverview = { state: CertificateState; remainingParts: number; totalParts: number };
export type CertificateOverviews = { physical: CertificateOverview; defense: CertificateOverview };

type Assessed = ReturnType<typeof assessCertificateRequirements>["physical"];

function overview(assessed: Assessed): CertificateOverview {
  const recognized = assessed.evidence.some(item => item.outcome === "passed"
    && (Boolean((item as { recognition?: unknown }).recognition) || item.specialCode === "M" || item.specialCode === "R"));
  return {
    state: assessed.status === "PASSED" ? (recognized ? "RECOGNIZED" : "PASSED") : assessed.status as CertificateState,
    remainingParts: assessed.remainingParts.length,
    totalParts: assessed.passedParts.length + assessed.remainingParts.length,
  };
}

export function certificateOverviews(attempts: CertificateAttempt[]): CertificateOverviews {
  const assessed = assessCertificateRequirements(attempts);
  return { physical: overview(assessed.physical), defense: overview(assessed.defense) };
}

/** A recognition the School has verified, and that had taken effect by the given moment. */
export function requirementAvailableAt(requirement: { verifiedAt: Date | null; sourcePayload: unknown } | null | undefined, asOf: Date) {
  if (!requirement?.verifiedAt || !Number.isFinite(requirement.verifiedAt.getTime()) || requirement.verifiedAt > asOf) return false;
  const payload = requirement.sourcePayload;
  const effective = payload && typeof payload === "object" && !Array.isArray(payload) ? (payload as Record<string, unknown>).effectiveAt : undefined;
  return effective === undefined || typeof effective === "string" && Number.isFinite(Date.parse(effective)) && new Date(effective) <= asOf;
}
