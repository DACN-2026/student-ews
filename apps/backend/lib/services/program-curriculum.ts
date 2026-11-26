import { prisma } from "@/lib/prisma";
import { isK44StandardProgram, normalizeProgramCourseCode } from "../academic-course-rules";
import type { ForecastCourse } from "./graduation-forecast";

export type CurriculumCatalogCourse = ForecastCourse & { catalogProgramCode: string };

/** Internship and thesis, semester 9 (Chương trình đào tạo K44; Kế hoạch giảng dạy 2026–2027). */
const GRADUATION_BLOCK = [{ code: "20CT4201", credits: 8 }, { code: "20CT4202", credits: 10 }];

/**
 * Graduation courses an information technology program requires but its stored rows do not list.
 * The source gives them to some programs only and the database mirrors the source, so they are added
 * when a curriculum is read for a calculation, never stored. A curriculum with no courses at all
 * stays empty, and a course the source no longer knows cannot be added.
 */
export async function loadGraduationBlockRows(programId: string, presentCourseIds: Iterable<string>) {
  const present = new Set(presentCourseIds);
  if (!present.size) return [];
  const program = await prisma.trainingProgram.findUnique({ where: { id: programId } });
  if (!isK44StandardProgram(program?.sProgramCode)) return [];
  const courses = await prisma.course.findMany({ where: { deletedAt: null, sCourseCode: { in: GRADUATION_BLOCK.flatMap(item => [`${item.code}D`, item.code]) } } });
  return GRADUATION_BLOCK.flatMap(item => {
    // The source writes the code with a D, the curriculum document without it.
    const variants = [`${item.code}D`, item.code].flatMap(code => courses.filter(course => course.sCourseCode === code));
    if (!variants.length || variants.some(course => present.has(course.id))) return [];
    return [{ trainingProgramId: programId, courseId: variants[0].id, course: variants[0], sSemesterNo: 9, sCredits: item.credits, sRequirementType: "Bắt Buộc" }];
  });
}

/** Recognition evidence only. A course in the base catalog is not automatically
 * a requirement of a specialization, especially from semester 6 onward. */
export async function loadProgramCurriculumCatalog(programId: string): Promise<CurriculumCatalogCourse[]> {
  const program = await prisma.trainingProgram.findUnique({ where: { id: programId } });
  if (!program) return [];
  const programs = await prisma.trainingProgram.findMany({ where: { deletedAt: null,
    sProgramCode: { in: [program.sProgramCode, program.sProgramCode.split("-")[0]] } } });
  const rows = await prisma.trainingProgramCourse.findMany({ where: { trainingProgramId: { in: programs.map(item => item.id) } } });
  const catalog = await prisma.course.findMany({ where: { id: { in: rows.map(item => item.courseId) }, deletedAt: null } });
  const byId = new Map(catalog.map(course => [course.id, course]));
  const byProgram = new Map(programs.map(item => [item.id, item.sProgramCode]));
  const block = await loadGraduationBlockRows(programId, rows.map(item => item.courseId));
  for (const item of block) byId.set(item.courseId, item.course);
  return [...rows, ...block].flatMap(row => {
    const course = byId.get(row.courseId);
    return course ? [{ courseId: course.id, courseCode: course.sCourseCode, courseName: course.sCourseName,
      credits: row.sCredits, requirementType: row.sRequirementType, semesterNo: row.sSemesterNo,
      catalogProgramCode: byProgram.get(row.trainingProgramId)! }] : [];
  });
}

/** Source specialization catalogs contain only the branch; inherit the common
 * courses from the same cohort's base catalog, never a different cohort. */
export async function loadProgramCurriculum(programId: string): Promise<ForecastCourse[]> {
  const program = await prisma.trainingProgram.findUnique({ where: { id: programId } });
  if (!program) return [];
  const baseCode = program.sProgramCode.split("-")[0];
  const base = baseCode !== program.sProgramCode
    ? await prisma.trainingProgram.findFirst({ where: { sProgramCode: baseCode, deletedAt: null } }) : null;
  const rows = await prisma.trainingProgramCourse.findMany({ where: { trainingProgramId: { in: base ? [programId, base.id] : [programId] } } });
  const catalog = await prisma.course.findMany({ where: { id: { in: rows.map((item) => item.courseId) }, deletedAt: null } });
  const byId = new Map(catalog.map((course) => [course.id, course]));
  const baseByCode = new Map(rows.filter((row) => row.trainingProgramId === base?.id).map((row) => [normalizeProgramCourseCode(byId.get(row.courseId)?.sCourseCode, program.sProgramCode), row]));
  const courses = new Map<string, ForecastCourse>();
  for (const row of rows.sort((a, b) => Number(a.trainingProgramId !== programId) - Number(b.trainingProgramId !== programId))) {
    const course = byId.get(row.courseId);
    if (!course) continue;
    if (row.trainingProgramId !== programId && row.sSemesterNo >= 6) continue;
    const code = normalizeProgramCourseCode(course.sCourseCode, program.sProgramCode);
    const common = baseByCode.get(code);
    const semester = row.sSemesterNo === 1 && common && common.sSemesterNo > 1 && common.sSemesterNo < 6 ? common.sSemesterNo : row.sSemesterNo;
    const previous = courses.get(code);
    if (previous && (row.trainingProgramId !== programId || (previous.semesterNo ?? 0) >= semester)) continue;
    courses.set(code, { courseId: course.id, courseCode: course.sCourseCode, courseName: course.sCourseName, credits: row.sCredits, requirementType: row.sRequirementType, semesterNo: semester });
  }
  for (const item of await loadGraduationBlockRows(programId, [...courses.values()].map(course => course.courseId!))) {
    courses.set(normalizeProgramCourseCode(item.course.sCourseCode, program.sProgramCode), { courseId: item.courseId, courseCode: item.course.sCourseCode,
      courseName: item.course.sCourseName, credits: item.sCredits, requirementType: item.sRequirementType, semesterNo: item.sSemesterNo });
  }
  return [...courses.values()];
}
