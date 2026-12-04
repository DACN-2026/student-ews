import assert from "node:assert/strict";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { loadProgramCurriculum, loadProgramCurriculumCatalog, loadProgramRows } from "../lib/services/program-curriculum";
import { TrainingProgressService } from "../lib/services/training-progress";
import { TrainingProgramsService } from "../lib/services/training-programs";

function replace(t: object, key: string, value: unknown) {
  const record = t as Record<string, unknown>, old = record[key]; record[key] = value;
  return () => { record[key] = old; };
}

const course = (id: string, code: string) => ({ id, sCourseCode: code, sCourseName: `Tên ${code}`, deletedAt: null });
const COURSES = [course("c-basic", "20CT1101"), course("c-intern", "20CT4201D"), course("c-thesis", "20CT4202D")];
const row = (trainingProgramId: string, courseId: string, sSemesterNo: number, sCredits = 3) =>
  ({ trainingProgramId, courseId, sSemesterNo, sCredits, sRequirementType: "Bắt Buộc" });

/** Programs and their stored rows, answered the way the queries ask. */
function curriculum(programs: Record<string, string>, rows: ReturnType<typeof row>[], courses = COURSES) {
  const list = Object.entries(programs).map(([id, sProgramCode]) => ({ id, sProgramCode, deletedAt: null }));
  type Where = { id?: string | { in: string[] }; sProgramCode?: string | { in: string[] }; trainingProgramId?: string | { in: string[] }; sCourseCode?: { in: string[] } };
  const match = (value: string, wanted?: string | { in: string[] }) => wanted === undefined || (typeof wanted === "string" ? value === wanted : wanted.in.includes(value));
  const programsWhere = (where: Where) => list.filter(item => match(item.id, where.id) && match(item.sProgramCode, where.sProgramCode));
  return [
    replace(prisma.trainingProgram, "findUnique", async ({ where }: { where: Where }) => programsWhere(where)[0] ?? null),
    replace(prisma.trainingProgram, "findFirst", async ({ where }: { where: Where }) => programsWhere(where)[0] ?? null),
    replace(prisma.trainingProgram, "findMany", async ({ where }: { where: Where }) => programsWhere(where)),
    replace(prisma.trainingProgramCourse, "findMany", async ({ where }: { where: Where }) => rows.filter(item => match(item.trainingProgramId, where.trainingProgramId))),
    replace(prisma.course, "findMany", async ({ where }: { where?: Where }) => courses.filter(item => match(item.id, where?.id) && match(item.sCourseCode, where?.sCourseCode))),
  ];
}
async function within<T>(undo: Array<() => void>, work: () => Promise<T>) {
  try { return await work(); } finally { undo.reverse().forEach(f => f()); }
}
const brief = (items: Array<{ courseCode: string; semesterNo?: number | null; credits: number; requirementType: string }>) =>
  items.map(item => [item.courseCode, item.semesterNo, item.credits, item.requirementType]).sort();

test("an IT program the source lists without its graduation courses still requires them", async () => {
  const stored = [row("base", "c-basic", 1)];
  await within(curriculum({ base: "CQ23CT", branch: "CQ23CT-PM" }, stored), async () => {
    for (const id of ["base", "branch"]) {
      assert.deepEqual(brief(await loadProgramCurriculum(id)),
        [["20CT1101", 1, 3, "Bắt Buộc"], ["20CT4201D", 9, 8, "Bắt Buộc"], ["20CT4202D", 9, 10, "Bắt Buộc"]], id);
    }
    const catalog = await loadProgramCurriculumCatalog("branch");
    assert.deepEqual(catalog.filter(item => item.semesterNo === 9).map(item => [item.courseCode, item.catalogProgramCode]),
      [["20CT4201D", "CQ23CT-PM"], ["20CT4202D", "CQ23CT-PM"]]);
  });
  assert.equal(stored.length, 1, "the rule never adds a stored row");
});

test("what the source says about a graduation course wins", async () => {
  await within(curriculum({ p: "CQ22CT-PM" }, [row("p", "c-intern", 9, 6)]), async () => {
    assert.deepEqual(brief(await loadProgramCurriculum("p")), [["20CT4201D", 9, 6, "Bắt Buộc"], ["20CT4202D", 9, 10, "Bắt Buộc"]]);
  });
  // The curriculum document writes the same course without the D.
  await within(curriculum({ p: "CQ23CT" }, [row("p", "c-plain", 9, 8)], [...COURSES, course("c-plain", "20CT4201")]), async () => {
    assert.deepEqual((await loadProgramCurriculum("p")).map(item => item.courseCode).sort(), ["20CT4201", "20CT4202D"]);
  });
});

test("other programs, an empty curriculum and unknown courses get nothing added", async () => {
  for (const code of ["CQ21CT", "CQ23QT", "LT23CT"]) {
    await within(curriculum({ p: code }, [row("p", "c-basic", 1)]), async () => {
      assert.deepEqual((await loadProgramCurriculum("p")).map(item => item.courseCode), ["20CT1101"], code);
    });
  }
  await within(curriculum({ p: "CQ23CT" }, []), async () => assert.deepEqual(await loadProgramCurriculum("p"), []));
  await within(curriculum({ p: "CQ23CT" }, [row("p", "c-basic", 1)], [COURSES[0]]), async () => {
    assert.equal((await loadProgramCurriculum("p")).length, 1);
  });
});

test("a plan with the graduation courses can be copied to a program the source lists without them", async () => {
  const plan = { id: "plan", academicTermId: "t", academicYearId: "y", curriculumSemesterNo: 9, version: 1 };
  const undo = [
    ...curriculum({ source: "CQ22CT-PM", target: "CQ23CT-PM" }, [row("target", "c-basic", 1)]),
    replace(prisma.cohort, "findFirst", async () => ({ id: "cohort" })),
    replace(prisma.trainingProgressPlan, "findMany", async () => [plan]),
    replace(prisma.trainingProgressPlanCourse, "findMany", async () => [
      { planId: "plan", courseId: "c-intern", sCourseCode: "20CT4201D", sCredits: 8 }, { planId: "plan", courseId: "c-thesis", sCourseCode: "20CT4202D", sCredits: 10 }]),
    replace(prisma.academicTerm, "findMany", async () => [{ id: "t", sTermCode: "HK01" }]),
    replace(prisma.academicYear, "findMany", async () => [{ id: "y", sYearCode: "2027-2028" }]),
  ];
  const preview = await within(undo, () => TrainingProgressService.previewPlanClone({ cohortId: "cohort", sourceTrainingProgramId: "source", targetTrainingProgramId: "target" }));
  assert.deepEqual(preview.items[0].issues, []);
});

const KHDL = ["20TN3111", "20CT3112D", "20CT3113D", "20CT3106D", "20CT3103D", "20CT3132D", "20CT3123D"];
const withSpecialization = [...COURSES, ...KHDL.map(code => course(code, code))];

test("a K48 specialization the source lists nothing for gets its semester 6 courses from the teaching plan", async () => {
  await within(curriculum({ base: "CQ24CT", khdl: "CQ24CT-KHDL" }, [row("base", "c-basic", 1)], withSpecialization), async () => {
    const expected = [["20CT3103D", 6, 4, "Tự Chọn"], ["20CT3106D", 6, 3, "Tự Chọn"], ["20CT3112D", 6, 3, "Bắt Buộc"], ["20CT3113D", 6, 4, "Bắt Buộc"],
      ["20CT3123D", 6, 4, "Tự Chọn"], ["20CT3132D", 6, 3, "Tự Chọn"], ["20TN3111", 6, 3, "Bắt Buộc"]];
    assert.deepEqual(brief((await loadProgramCurriculum("khdl")).filter(item => item.semesterNo === 6)), expected);
    assert.equal((await loadProgramCurriculumCatalog("khdl")).filter(item => item.semesterNo === 6).length, 7);
    // Plans are locked and copied against these rows.
    assert.deepEqual((await loadProgramRows("khdl")).map(item => item.sSemesterNo).sort(), [6, 6, 6, 6, 6, 6, 6, 9, 9]);
  });
});

test("once the source lists courses for a specialization, only the source counts", async () => {
  await within(curriculum({ base: "CQ24CT", khdl: "CQ24CT-KHDL" }, [row("khdl", "c-basic", 6)], withSpecialization), async () => {
    assert.deepEqual((await loadProgramCurriculum("khdl")).filter(item => item.semesterNo === 6).map(item => item.courseCode), ["20CT1101"]);
  });
  for (const code of ["CQ25CT-KHDL", "CQ24CT"]) {
    await within(curriculum({ p: code }, [], withSpecialization), async () => assert.deepEqual(await loadProgramRows("p"), [], code));
  }
});

const SUPPORTING = [...COURSES, ...["20CT3106D", "20CT3107D", "20CT3108D"].map(code => course(code, code))];
const elective = (programId: string, code: string, semester: number) => ({ ...row(programId, code, semester), sRequirementType: "Tự Chọn" });

test("a cohort's general program has Python in the supporting block, as every specialization does", async () => {
  for (const code of ["CQ23CT", "CQ24CT"]) {
    await within(curriculum({ p: code }, [elective("p", "20CT3107D", 5), elective("p", "20CT3108D", 5)], SUPPORTING), async () => {
      const python = [["20CT3106D", 6, 3, "Tự Chọn"]];
      assert.deepEqual(brief((await loadProgramCurriculum("p")).filter(item => item.semesterNo === 6)), python, code);
      assert.deepEqual(brief((await loadProgramCurriculumCatalog("p")).filter(item => item.semesterNo === 6)), python, code);
      assert.deepEqual((await loadProgramRows("p")).filter(item => item.sSemesterNo === 6).map(item => item.courseId), ["20CT3106D"], code);
    });
  }
});

test("Python is added only to a general program whose supporting block lacks it", async () => {
  const pythonRows = async (programs: Record<string, string>, rows: ReturnType<typeof row>[]) =>
    within(curriculum(programs, rows, SUPPORTING), async () => (await loadProgramRows("p")).filter(item => item.courseId === "20CT3106D").map(item => item.sSemesterNo));
  // The source lists it: only the source counts.
  assert.deepEqual(await pythonRows({ p: "CQ22CT" }, [elective("p", "20CT3107D", 5), elective("p", "20CT3106D", 6)]), [6]);
  // No supporting block yet, a specialization, and a program outside CTĐT K44.
  assert.deepEqual(await pythonRows({ p: "CQ25CT" }, [row("p", "c-basic", 1)]), []);
  assert.deepEqual(await pythonRows({ p: "CQ23CT-PM" }, [elective("p", "20CT3107D", 5)]), []);
  assert.deepEqual(await pythonRows({ p: "CQ21CT" }, [elective("p", "20CT3107D", 5)]), []);
});

test("every reader of a curriculum for a calculation applies the rule", async () => {
  const fs = await import("node:fs");
  assert.match(fs.readFileSync("lib/services/student-training-progress.ts", "utf8"), /loadTeachingPlanRows\(/);
  for (const file of ["student-training-progress", "training-progress", "program-curriculum"]) {
    assert.match(fs.readFileSync(`lib/services/${file}.ts`, "utf8"), /loadProgramRows|loadGraduationBlockRows/, file);
  }
});

const listed = (items: Array<{ courseCode: string; semesterNo: number; credits: number; requirementType: string; addedByRule?: boolean }>) =>
  items.map(item => [item.courseCode, item.semesterNo, item.credits, item.requirementType, Boolean(item.addedByRule)]);

test("the plan form is offered the courses the rules add, marked as such, while the source list stays as stored", async () => {
  const undo = [...curriculum({ p: "CQ23CT" }, [row("p", "c-basic", 1)]), replace(prisma.academicYear, "findMany", async () => [])];
  await within(undo, async () => {
    assert.deepEqual(listed(await TrainingProgramsService.getPlanCourses("p")),
      [["20CT1101", 1, 3, "Bắt Buộc", false], ["20CT4201D", 9, 8, "Bắt Buộc", true], ["20CT4202D", 9, 10, "Bắt Buộc", true]]);
    assert.deepEqual((await TrainingProgramsService.getProgramCourses("p")).map(item => item.courseCode), ["20CT1101"]);
  });
});

test("a K48 specialization the source lists nothing for still offers its plan form courses", async () => {
  const undo = [...curriculum({ khdl: "CQ24CT-KHDL" }, [], withSpecialization), replace(prisma.academicYear, "findMany", async () => [])];
  await within(undo, async () => {
    const offered = await TrainingProgramsService.getPlanCourses("khdl");
    assert.deepEqual(offered.map(item => item.semesterNo), [6, 6, 6, 6, 6, 6, 6, 9, 9]);
    assert.ok(offered.every(item => item.addedByRule && item.courseId && item.courseName));
  });
});
