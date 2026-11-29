/** Điều 12.3a, 12.3c of QĐ 600: who may do the graduation project in a term, and who has registered. */
import type { Actor } from "@/lib/auth/types";
import { graduationEvaluationScopeWhere, runClassScopes } from "@/lib/auth/data-scope";
import { courseOutcome } from "@/lib/academic-course-rules";
import { compareAcademicTerms } from "@/lib/academic-terms";
import { thesisStatus, type Standing, type ThesisStatus } from "@/lib/graduation-standing";
import { prisma } from "@/lib/prisma";
import { compareStudentRows } from "@/lib/student-list-order";
import type { ExportTable } from "@/lib/services/export";
import { loadStandings, loadStandingTerms } from "@/lib/services/graduation-standing";

export const THESIS_FILTERS = ["eligible", "unregistered", "not_eligible"] as const;
export type ThesisFilter = (typeof THESIS_FILTERS)[number];

export function isThesisCourseName(name: string | null | undefined) {
  return /đồ án tốt nghiệp|kh(?:óa|oá) luận tốt nghiệp/.test((name ?? "").normalize("NFC").toLowerCase());
}

export type ThesisRegistration = { state: "PASSED" | "REGISTERED" | "FAILED" | "NONE"; term: string | null };

/** A pass wins; otherwise the newest term, where one unfinished attempt means still registered. */
export function thesisRegistration(rows: Array<{ termIndex: number; term: string; isPassed: boolean | null }>): ThesisRegistration {
  const newestFirst = [...rows].sort((a, b) => b.termIndex - a.termIndex);
  const passed = newestFirst.find(row => row.isPassed === true);
  if (passed) return { state: "PASSED", term: passed.term };
  if (!newestFirst.length) return { state: "NONE", term: null };
  const latest = newestFirst.filter(row => row.termIndex === newestFirst[0].termIndex);
  return { state: latest.some(row => row.isPassed === null) ? "REGISTERED" : "FAILED", term: newestFirst[0].term };
}

export type ThesisCandidate = {
  studentId: string; studentCode: string; studentName: string; className: string | null;
  cumulativeCredits: number; cumulativeGpa4: number | null; status: ThesisStatus; registration: ThesisRegistration;
};
type ThesisCounts = { all: number; eligible: number; unregistered: number; notEligible: number };

const awaitsRegistration = (item: ThesisCandidate) => item.status === "ELIGIBLE"
  && (item.registration.state === "NONE" || item.registration.state === "FAILED");
const matches: Record<ThesisFilter, (item: ThesisCandidate) => boolean> = {
  eligible: item => item.status === "ELIGIBLE",
  unregistered: awaitsRegistration,
  not_eligible: item => item.status !== "ELIGIBLE",
};
const fold = (value: string | null) => (value ?? "").normalize("NFC").toLocaleLowerCase("vi");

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

/** Graduation project results of the students, up to and including the counted terms. */
async function loadRegistrations(studentIds: string[], termIds: string[], labels: Map<string, string>) {
  const offerings = studentIds.length ? (await prisma.studentCourseOffering.findMany({
    where: { studentId: { in: studentIds }, academicTermId: { in: termIds } },
    select: { id: true, studentId: true, academicTermId: true, sCourseName: true },
  })).filter(offering => isThesisCourseName(offering.sCourseName)) : [];
  const grades = new Map((offerings.length ? await prisma.studentCourseGrade.findMany({
    where: { offeringId: { in: offerings.map(offering => offering.id) } },
  }) : []).map(grade => [grade.offeringId, grade]));
  const rows = new Map<string, Array<{ termIndex: number; term: string; isPassed: boolean | null }>>();
  for (const offering of offerings) {
    const grade = grades.get(offering.id);
    // The shared outcome rule: a blank pass mark on a pending grade is not a failure.
    const outcome = grade ? courseOutcome({ ...grade, score10: grade.score10 === null ? null : Number(grade.score10),
      score4: grade.score4 === null ? null : Number(grade.score4) }) : "pending";
    rows.set(offering.studentId, [...rows.get(offering.studentId) ?? [], { termIndex: termIds.indexOf(offering.academicTermId),
      term: labels.get(offering.academicTermId) ?? "", isPassed: outcome === "passed" ? true : outcome === "failed" ? false : null }]);
  }
  return rows;
}

export async function listThesisCandidates(
  actor: Actor,
  filters: { termId?: string; classId?: string; status?: ThesisFilter; keyword?: string },
  page: number,
  pageSize: number,
) {
  const { termId, runs } = await loadRuns(actor, filters.termId);
  const terms = termId ? await loadStandingTerms(termId) : null;
  const scopes = await runClassScopes(actor, runs.map(run => ({ ...run, academicTermId: run.assessmentAcademicTermId })));
  const saved = runs.length ? await prisma.graduationEvaluationStudent.findMany({
    where: { OR: runs.map(run => {
      const classes = scopes.get(run.id);
      return { evaluationId: run.id, ...(classes != null ? { classId: { in: classes } } : {}) };
    }) },
    select: { id: true, evaluationId: true, studentId: true, sStudentId: true, sStudentName: true, sClassName: true, classId: true, sProgramCode: true },
  }) : [];
  // A student saved in two runs keeps the newer one; `runs` is newest first.
  const age = new Map(runs.map((run, index) => [run.id, index]));
  const students = new Map<string, (typeof saved)[number]>();
  for (const row of [...saved].sort((a, b) => age.get(b.evaluationId)! - age.get(a.evaluationId)!)) students.set(row.studentId, row);
  const standings = termId ? await loadStandings([...students.values()], termId) : new Map<string, Standing>();
  const fourthYear = [...students.values()].flatMap(row => {
    const standing = standings.get(row.studentId);
    const status = standing ? thesisStatus(standing) : null;
    return status ? [{ row, standing: standing!, status }] : [];
  }).sort((a, b) => compareStudentRows(a.row, b.row));
  const registrations = await loadRegistrations(fourthYear.map(item => item.row.studentId), terms?.ids ?? [], terms?.labels ?? new Map());

  const classes = new Map<string, { classId: string | null; className: string | null; count: number }>();
  for (const { row } of fourthYear) {
    const key = row.classId ?? row.sClassName ?? "";
    const entry = classes.get(key) ?? { classId: row.classId, className: row.sClassName, count: 0 };
    entry.count++;
    classes.set(key, entry);
  }
  const inClass = fourthYear.filter(item => !filters.classId || item.row.classId === filters.classId)
    .map(({ row, standing, status }): ThesisCandidate => ({
      studentId: row.studentId, studentCode: row.sStudentId, studentName: row.sStudentName, className: row.sClassName,
      cumulativeCredits: standing.cumulativeCredits!, cumulativeGpa4: standing.cumulativeGpa4, status,
      registration: thesisRegistration(registrations.get(row.studentId) ?? []),
    }));
  const counts: ThesisCounts = { all: inClass.length, eligible: inClass.filter(matches.eligible).length,
    unregistered: inClass.filter(matches.unregistered).length, notEligible: inClass.filter(matches.not_eligible).length };
  const keyword = fold(filters.keyword?.trim() ?? "");
  const shown = inClass.filter(item => (!filters.status || matches[filters.status](item))
    && (!keyword || [item.studentCode, item.studentName, item.className].some(value => fold(value).includes(keyword))));
  return {
    termId, termLabel: termId ? terms?.labels.get(termId) ?? null : null, hasRuns: runs.length > 0, counts,
    classes: [...classes.values()], items: shown.slice((page - 1) * pageSize, page * pageSize), total: shown.length, page, pageSize,
  };
}

const STATUS_TEXT: Record<ThesisStatus, string> = { ELIGIBLE: "Đủ điều kiện", LOW_GPA: "GPA tích lũy dưới 2,00", NO_GPA: "Chưa có GPA tích lũy" };

function registrationText({ state, term }: ThesisRegistration) {
  return state === "PASSED" ? "Đã đạt" : state === "REGISTERED" ? `Đã đăng ký ${term}` : state === "FAILED" ? `Chưa đạt (${term})` : "Chưa đăng ký";
}

export function thesisExportTable(termLabel: string, items: ThesisCandidate[], counts: ThesisCounts): ExportTable {
  return {
    title: "DANH SÁCH XÉT LÀM ĐỒ ÁN TỐT NGHIỆP",
    subtitle: `${termLabel} | Điều 12.3a Quy chế 600: năm thứ 4 theo tín chỉ tích lũy (từ 105 tín chỉ), GPA tích lũy từ 2,00`,
    sheetName: "Làm đồ án",
    columns: [
      { header: "MSSV", key: "studentCode", width: 16 },
      { header: "Họ tên", key: "studentName", width: 30 },
      { header: "Lớp", key: "className", width: 20 },
      { header: "TC tích lũy", key: "credits", width: 14 },
      { header: "GPA hệ 4", key: "gpa", width: 12 },
      { header: "Đồ án", key: "registration", width: 30 },
      { header: "Điều kiện", key: "status", width: 28 },
    ],
    rows: items.map(item => ({ studentCode: item.studentCode, studentName: item.studentName, className: item.className,
      credits: item.cumulativeCredits, gpa: item.cumulativeGpa4, registration: registrationText(item.registration), status: STATUS_TEXT[item.status] })),
    summary: [["Sinh viên năm thứ 4 theo tín chỉ tích lũy", counts.all],["Đủ điều kiện", counts.eligible],
      ["Đủ điều kiện, chưa đăng ký", counts.unregistered], ["Chưa đủ", counts.notEligible]],
  };
}
