import type { Actor } from "@/lib/auth/types";
import { graduationEvaluationScopeWhere } from "@/lib/auth/data-scope";
import { compareAcademicTerms } from "@/lib/academic-terms";
import { prisma } from "@/lib/prisma";
import { loadStandingTerms } from "@/lib/services/graduation-standing";

/** The latest completed run of each scope for the term (or the latest term that has one), inside the actor's scope. */
export async function loadRuns(actor: Actor, termId?: string) {
  const runs = await prisma.graduationEvaluation.findMany({
    where: { AND: [await graduationEvaluationScopeWhere(actor), { status: "completed" }, termId ? { assessmentAcademicTermId: termId } : {}] },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    distinct: ["cohortId", "trainingProgramId", "assessmentAcademicTermId", "specialization", "targetType"],
    select: { id: true, assessmentAcademicTermId: true, cohortId: true, trainingProgramId: true },
  });
  if (termId || !runs.length) return { termId: termId ?? null, runs };
  const { timeline } = await loadStandingTerms(runs[0].assessmentAcademicTermId);
  const used = new Set(runs.map(run => run.assessmentAcademicTermId));
  const latest = timeline.filter(term => used.has(term.id)).sort(compareAcademicTerms).at(-1)?.id ?? runs[0].assessmentAcademicTermId;
  return { termId: latest, runs: runs.filter(run => run.assessmentAcademicTermId === latest) };
}
