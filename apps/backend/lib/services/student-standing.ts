/** The cumulative GPA and the certificate requirements shown with one student's progress. Read only. */
import { prisma } from "@/lib/prisma";
import { requirementAvailableAt, standingAt, standingTermIds, type CertificateOverview, type CertificateOverviews } from "@/lib/student-standing";

export type StudentStanding = CertificateOverviews & {
  cumulativeGpa4: number | null;
  /** The term whose summary records that GPA. */
  gpaTerm: { termCode: string; academicYear: string } | null;
};

type Progress = {
  student: { id: string };
  assessmentContext?: { academicYear: string; termCode: string; programCode?: string };
  certificates?: CertificateOverviews;
};

const unknown = (totalParts: number): CertificateOverview => ({ state: "NOT_AVAILABLE", remainingParts: totalParts, totalParts });

export async function loadStudentStanding(progress: Progress): Promise<StudentStanding> {
  const context = progress.assessmentContext;
  const [terms, years, requirement] = await Promise.all([
    prisma.academicTerm.findMany({ where: { deletedAt: null } }),
    prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
    prisma.studentGraduationRequirement.findFirst({ where: { studentId: progress.student.id } }),
  ]);
  const yearCodes = new Map(years.map(year => [year.id, year.sYearCode]));
  const timeline = terms.map(term => ({ id: term.id, academicYearId: term.academicYearId,
    academicYearCode: yearCodes.get(term.academicYearId) || "", termOrder: term.sTermOrder, isSummer: term.sIsSummer,
    startDate: term.startDate, endDate: term.endDate }));
  const shown = terms.find(term => term.sTermCode === context?.termCode && yearCodes.get(term.academicYearId) === context?.academicYear);
  const termIds = shown ? standingTermIds(timeline, shown.id) : [];
  const summaries = termIds.length ? await prisma.studentTermSummary.findMany({
    where: { studentId: progress.student.id, academicTermId: { in: termIds } },
    select: { sProgramCode: true, academicTermId: true, cumulativeCredits: true, cumulativeGpa4: true },
  }) : [];
  const standing = standingAt(summaries
    .filter(row => !context?.programCode || row.sProgramCode === context.programCode)
    .map(row => ({ academicTermId: row.academicTermId,
      cumulativeCredits: row.cumulativeCredits === null ? null : Number(row.cumulativeCredits),
      cumulativeGpa4: row.cumulativeGpa4 === null ? null : Number(row.cumulativeGpa4) })), termIds);
  const gpaTerm = terms.find(term => term.id === standing.academicTermId);

  const verified = requirementAvailableAt(requirement, new Date()) ? requirement : null;
  const settle = (found: CertificateOverview, status: string | null | undefined): CertificateOverview =>
    status === "PASSED" && found.state !== "PASSED" && found.state !== "RECOGNIZED"
      ? { state: "RECOGNIZED", remainingParts: 0, totalParts: found.totalParts } : found;

  return {
    cumulativeGpa4: standing.cumulativeGpa4,
    gpaTerm: gpaTerm ? { termCode: gpaTerm.sTermCode, academicYear: yearCodes.get(gpaTerm.academicYearId) || "" } : null,
    physical: settle(progress.certificates?.physical ?? unknown(3), verified?.physicalEducationStatus),
    defense: settle(progress.certificates?.defense ?? unknown(4), verified?.nationalDefenseStatus),
  };
}
