import { prisma } from "../prisma";

/**
 * A common programme (CQ23CT) that splits into specialisations (CQ23CT-PM, CQ23CT-MMT) lists
 * courses only up to the split. Returns the first semester a student without a specialisation has
 * no confirmed course list for, or null when the programme is complete as it is.
 */
export async function specialisationStartSemester(program: { id: string; sProgramCode: string }): Promise<number | null> {
  if (program.sProgramCode.includes("-")) return null;
  const specialisation = await prisma.trainingProgram.findFirst({ where: { deletedAt: null, sProgramCode: { startsWith: `${program.sProgramCode}-` } } });
  if (!specialisation) return null;
  const common = await prisma.trainingProgramCourse.aggregate({ where: { trainingProgramId: program.id }, _max: { sSemesterNo: true } });
  return common._max.sSemesterNo ? common._max.sSemesterNo + 1 : null;
}
