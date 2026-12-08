import { prisma } from "@/lib/prisma";
import { isConditionalCourse, isK44StandardProgram, normalizeProgramCourseCode } from "../academic-course-rules";
import { plannedSpecializationCourses, plannedSupportingElective } from "../semester-teaching-requirements";

export type CurriculumCourse = {
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  requirementType: string;
  semesterNo: number | null;
};

export type CurriculumCatalogCourse = CurriculumCourse & { catalogProgramCode: string };

type CurriculumDb = Pick<typeof prisma, "trainingProgram" | "trainingProgramCourse" | "course">;

/** Internship and thesis, semester 9 (Chương trình đào tạo K44; Kế hoạch giảng dạy 2026–2027). */
const GRADUATION_BLOCK = [{ code: "20CT4201", credits: 8 }, { code: "20CT4202", credits: 10 }];

/**
 * Graduation courses an information technology program requires but its stored rows do not list.
 * The source gives them to some programs only and the database mirrors the source, so they are added
 * when a curriculum is read for a calculation, never stored. A curriculum with no courses at all
 * stays empty, and a course the source no longer knows cannot be added.
 */
export async function loadGraduationBlockRows(programId: string, presentCourseIds: Iterable<string>, db: CurriculumDb = prisma) {
  const present = new Set(presentCourseIds);
  if (!present.size) return [];
  const program = await db.trainingProgram.findUnique({ where: { id: programId } });
  if (!isK44StandardProgram(program?.sProgramCode)) return [];
  const courses = await db.course.findMany({ where: { deletedAt: null, sCourseCode: { in: GRADUATION_BLOCK.flatMap(item => [`${item.code}D`, item.code]) } } });
  return GRADUATION_BLOCK.flatMap(item => {
    // The source writes the code with a D, the curriculum document without it.
    const variants = [`${item.code}D`, item.code].flatMap(code => courses.filter(course => course.sCourseCode === code));
    if (!variants.length || variants.some(course => present.has(course.id))) return [];
    return [{ trainingProgramId: programId, courseId: variants[0].id, course: variants[0], sSemesterNo: 9, sCredits: item.credits, sRequirementType: "Bắt Buộc" }];
  });
}

/**
 * Semester 6 of a K48 specialization the source lists no course for, as the teaching plan gives it, so its
 * training plan has a curriculum to stand on. Added on reading only; once the source lists any course
 * for the program, the source alone counts.
 */
async function loadSpecializationRows(programId: string, db: CurriculumDb) {
  const program = await db.trainingProgram.findUnique({ where: { id: programId } });
  const planned = plannedSpecializationCourses(program?.sProgramCode);
  if (!planned.length || (await db.trainingProgramCourse.findMany({ where: { trainingProgramId: programId }, take: 1 })).length) return [];
  const courses = await db.course.findMany({ where: { deletedAt: null, sCourseCode: { in: planned.flatMap(item => [`${item.code}D`, item.code]) } } });
  return planned.flatMap(item => {
    const [course] = [`${item.code}D`, item.code].flatMap(code => courses.filter(found => found.sCourseCode === code));
    return course ? [{ trainingProgramId: programId, courseId: course.id, course, sSemesterNo: 6, sCredits: item.credits,
      sRequirementType: item.mandatory ? "Bắt Buộc" : "Tự Chọn" }] : [];
  });
}

/** The supporting elective a cohort's general program lacks. Added on reading only; see plannedSupportingElective. */
async function loadSupportingElectiveRows(programId: string, db: CurriculumDb) {
  const program = await db.trainingProgram.findUnique({ where: { id: programId } });
  if (!isK44StandardProgram(program?.sProgramCode)) return [];
  const stored = await db.trainingProgramCourse.findMany({ where: { trainingProgramId: programId } });
  if (!stored.length) return [];
  const held = await db.course.findMany({ where: { deletedAt: null, id: { in: stored.map(item => item.courseId) } } });
  const planned = plannedSupportingElective(program?.sProgramCode, held.map(item => item.sCourseCode));
  if (!planned) return [];
  const courses = await db.course.findMany({ where: { deletedAt: null, sCourseCode: { in: [`${planned.code}D`, planned.code] } } });
  const [course] = [`${planned.code}D`, planned.code].flatMap(code => courses.filter(found => found.sCourseCode === code));
  return course ? [{ trainingProgramId: programId, courseId: course.id, course, sSemesterNo: 6, sCredits: planned.credits, sRequirementType: "Tự Chọn" }] : [];
}

/** The courses of the 2026–2027 teaching plan the source does not list for this program. */
export async function loadTeachingPlanRows(programId: string, db: CurriculumDb = prisma) {
  return [...await loadSpecializationRows(programId, db), ...await loadSupportingElectiveRows(programId, db)];
}

/** A program's own curriculum rows: the stored ones, completed by what the School's documents require. */
export async function loadProgramRows(programId: string, db: CurriculumDb = prisma) {
  const stored = await db.trainingProgramCourse.findMany({ where: { trainingProgramId: programId } });
  const own = [...stored, ...await loadTeachingPlanRows(programId, db)];
  return [...own, ...await loadGraduationBlockRows(programId, own.map(item => item.courseId), db)];
}

/** Recognition evidence only. A course in the base catalog is not automatically
 * a requirement of a specialization, especially from semester 6 onward. */
export async function loadProgramCurriculumCatalog(programId: string): Promise<CurriculumCatalogCourse[]> {
  const program = await prisma.trainingProgram.findUnique({ where: { id: programId } });
  if (!program) return [];
  const programs = await prisma.trainingProgram.findMany({ where: { deletedAt: null,
    sProgramCode: { in: [program.sProgramCode, program.sProgramCode.split("-")[0]] } } });
  const rows = [...await prisma.trainingProgramCourse.findMany({ where: { trainingProgramId: { in: programs.map(item => item.id) } } }),
    ...await loadTeachingPlanRows(programId)];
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

/**
 * The stored courses a program's training plans are opened with, each in the semester and term
 * loadProgramCurriculum reads it in: a completion run checks the plans against that reading.
 * `planned` is what the cohort's plans already hold; a course stays in the term it has there.
 */
export async function loadPlanRows(programId: string, planned: Array<{ courseId: string; academicTermId: string }> = []) {
  const program = await prisma.trainingProgram.findUnique({ where: { id: programId } });
  if (!program) return [];
  const key = (code: string) => normalizeProgramCourseCode(code, program.sProgramCode);
  const baseCode = program.sProgramCode.split("-")[0];
  const base = baseCode !== program.sProgramCode
    ? await prisma.trainingProgram.findFirst({ where: { sProgramCode: baseCode, deletedAt: null } }) : null;
  const rows = (await prisma.trainingProgramCourse.findMany({ where: { trainingProgramId: { in: base ? [programId, base.id] : [programId] } } }))
    .flatMap(row => row.academicTermId ? [{ ...row, academicTermId: row.academicTermId }] : []);
  const own = rows.filter(row => row.trainingProgramId === programId);
  // The base program's term wins: a specialization's semester 1 also holds courses taught later.
  const termBySemester = new Map([...own, ...rows.filter(row => row.trainingProgramId !== programId)]
    .map(row => [row.sSemesterNo, row.academicTermId]));
  const catalog = await prisma.course.findMany({ where: { id: { in: own.map(row => row.courseId) }, deletedAt: null } });
  const byId = new Map(catalog.map(course => [course.id, course]));
  const curriculum = new Map((await loadProgramCurriculum(programId)).map(course => [key(course.courseCode), course]));
  return own.flatMap(row => {
    const course = byId.get(row.courseId);
    if (!course) return [];
    const required = curriculum.get(key(course.sCourseCode));
    // An older code of a course the curriculum lists is the same obligation, not a second one.
    // Physical education and defence alternatives are all kept: any of them can be registered.
    if (required && required.courseId !== row.courseId && !isConditionalCourse(course.sCourseCode, course.sCourseName)) return [];
    const sSemesterNo = required?.semesterNo ?? row.sSemesterNo;
    const academicTermId = sSemesterNo === row.sSemesterNo ? row.academicTermId : termBySemester.get(sSemesterNo) ?? row.academicTermId;
    if (planned.some(item => item.courseId === row.courseId && item.academicTermId !== academicTermId)) return [];
    return [{ ...row, sSemesterNo, academicTermId }];
  });
}

/** Source specialization catalogs contain only the branch; inherit the common
 * courses from the same cohort's base catalog, never a different cohort. */
export async function loadProgramCurriculum(programId: string): Promise<CurriculumCourse[]> {
  const program = await prisma.trainingProgram.findUnique({ where: { id: programId } });
  if (!program) return [];
  const baseCode = program.sProgramCode.split("-")[0];
  const base = baseCode !== program.sProgramCode
    ? await prisma.trainingProgram.findFirst({ where: { sProgramCode: baseCode, deletedAt: null } }) : null;
  const rows = [...await prisma.trainingProgramCourse.findMany({ where: { trainingProgramId: { in: base ? [programId, base.id] : [programId] } } }),
    ...await loadTeachingPlanRows(programId)];
  const catalog = await prisma.course.findMany({ where: { id: { in: rows.map((item) => item.courseId) }, deletedAt: null } });
  const byId = new Map(catalog.map((course) => [course.id, course]));
  const baseByCode = new Map(rows.filter((row) => row.trainingProgramId === base?.id).map((row) => [normalizeProgramCourseCode(byId.get(row.courseId)?.sCourseCode, program.sProgramCode), row]));
  const courses = new Map<string, CurriculumCourse>();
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
