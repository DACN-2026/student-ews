import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/utils/api-error";
import { isUUID } from "@/lib/utils/is-uuid";
import { classesAdmittedAfter, progressAssessmentFor } from "./dashboard-period";
import { TrainingProgramsService } from "./training-programs";

/** How progress is read at a chosen term, and who had not been admitted by then. */
export async function loadProgressPeriod(academicTermId: string) {
  if (!isUUID(academicTermId)) throw new ApiError("Mã học kỳ không hợp lệ.", "INVALID_REQUEST", 400);
  const option = (await TrainingProgramsService.getTermOptions()).find(item => item.id === academicTermId);
  if (!option) throw new ApiError("Không tìm thấy học kỳ.", "NOT_FOUND", 404);
  const [term, classes, cohorts] = await Promise.all([
    prisma.academicTerm.findUniqueOrThrow({ where: { id: academicTermId } }),
    prisma.class.findMany({ where: { deletedAt: null }, select: { classId: true, cohortId: true } }),
    prisma.cohort.findMany({ where: { deletedAt: null }, select: { id: true, sCohortName: true } }),
  ]);
  return { assessment: progressAssessmentFor(term, option.academicYear),
    admittedLaterClassIds: classesAdmittedAfter(classes, cohorts, option.academicYear) };
}
