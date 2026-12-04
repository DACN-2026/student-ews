import type { Actor } from "@/lib/auth/types";
import { studentScopeWhere } from "@/lib/auth/data-scope";
import { excludeClasses } from "@/lib/services/dashboard-period";
import { loadProgressPeriod } from "@/lib/services/progress-period";
import { StudentTrainingProgressService } from "@/lib/services/student-training-progress";
import { TrainingProgramsService } from "@/lib/services/training-programs";

/** The requirements holding students back inside the actor's classes, for the cohort, class and program chosen. */
export async function loadStuckCourses(actor: Actor, searchParams: URLSearchParams) {
  const academicTermId = searchParams.get("academicTermId");
  const period = academicTermId === null ? null : await loadProgressPeriod(academicTermId);
  const scopeWhere = excludeClasses(await studentScopeWhere(actor), period?.admittedLaterClassIds ?? []);
  const result = await StudentTrainingProgressService.getStuckCourses({
    cohortId: searchParams.get("cohortId") || undefined,
    classStudentId: searchParams.get("classStudentId") || undefined,
    studyProgramId: searchParams.get("studyProgramId") || undefined,
    scopeWhere,
    assessment: period?.assessment,
  });
  const option = academicTermId === null ? null : (await TrainingProgramsService.getTermOptions()).find(item => item.id === academicTermId);
  return { ...result, termId: academicTermId, termLabel: option ? `${option.termCode} · ${option.academicYear}` : null };
}
