import { sourceAcademicPeriod } from "../source-academic-period.cjs";
import type { SourceCall } from "./source-client";
import { clean, validYear } from "./values";

export type SourceRecord = Record<string, unknown>;
export type SourceData = {
  classResults: Array<{ classCode: string; students: SourceRecord[] }>;
  students: SourceRecord[];
  programCodes: string[];
  curricula: SourceRecord[];
  gradeRows: Array<{ studentId: string; yearCode: string; termCode: string; grade: SourceRecord }>;
  unscopedGradeRows: Array<{ studentId: string; reason: string; grade: SourceRecord }>;
  conductRows: Array<{ yearCode: string; termCode: string; classCode: string; record: SourceRecord }>;
  decisions: SourceRecord[];
  feePolicies: SourceRecord[];
};

export async function mapLimit<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>) {
  const result = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      result[index] = await worker(items[index]);
    }
  }));
  return result;
}

/** A missing list is empty; anything else that is not a list would silently delete data, so it fails. */
function list(value: unknown, what: string): SourceRecord[] {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error(`Source answer for ${what} is not a list`);
  return value as SourceRecord[];
}

/** A name is not an identity: every source code is kept, and two different rows for one code stop the sync. */
export function deduplicateCurricula(curricula: SourceRecord[]) {
  const byProgramAndCode = new Map<string, SourceRecord>();
  for (const row of curricula) {
    const key = `${clean(row.MaCTDT)}|${clean(row.MaHP)}`;
    const previous = byProgramAndCode.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(row)) {
      throw new Error(`Conflicting curriculum rows for ${key}; reconcile source instead of overwriting`);
    }
    byProgramAndCode.set(key, row);
  }
  return [...byProgramAndCode.values()];
}

/** Reads everything from the source before anything is compared or written. */
export async function fetchSourceData(call: SourceCall, classCodes: string[], onProgress: (message: string) => void = () => {}): Promise<SourceData> {
  onProgress(`Lấy sinh viên của ${classCodes.length} lớp`);
  const classResults = await mapLimit(classCodes, 5, async classCode => {
    const students = await call("LayDanhSachSinhVienTheoLop", { Id: classCode });
    if (!Array.isArray(students)) throw new Error(`Student answer for ${classCode} is not a list`);
    return { classCode, students: students as SourceRecord[] };
  });
  const studentsByCode = new Map<string, SourceRecord>();
  for (const { classCode, students } of classResults) {
    for (const student of students) {
      const code = clean(student.StudentID);
      if (!code) throw new Error(`A student in ${classCode} has no StudentID`);
      studentsByCode.set(code, student);
    }
  }
  const students = [...studentsByCode.values()];
  if (!students.length) throw new Error("The source returned no students");

  const studentPrograms = [...new Set(students.map(item => clean(item.StudyProgramID)).filter(Boolean))];
  const programCodes = [...new Set([...studentPrograms, ...studentPrograms.filter(code => code.includes("-")).map(code => code.split("-")[0])])].sort();
  onProgress(`Lấy chương trình đào tạo của ${programCodes.length} ngành`);
  const curricula = deduplicateCurricula((await mapLimit(programCodes, 5, async programCode => {
    const body = await call("LayDanhSachHocPhanTheoCTDT", { p1: programCode }) as { tbStudyPrograms?: unknown } | null;
    if (!Array.isArray(body?.tbStudyPrograms)) throw new Error(`Curriculum answer for ${programCode} is invalid`);
    return body.tbStudyPrograms as SourceRecord[];
  })).flat());

  let done = 0;
  const perStudent = await mapLimit(students, 8, async student => {
    const studentId = clean(student.StudentID);
    const [grades, decisions, feePolicies] = await Promise.all([
      call("LayBangDiemSinhVien", { p1: studentId, p2: clean(student.StudyProgramID), p3: "ALL", p4: "ALL" }),
      call("LayDanhSachQuyetDinh", { p1: studentId }),
      call("LayDanhSachMienGiamHocPhi", { p1: studentId }),
    ]);
    if (++done % 50 === 0 || done === students.length) onProgress(`Đã lấy ${done}/${students.length} sinh viên`);
    return { studentId, grades: list(grades, `grades of ${studentId}`), decisions: list(decisions, `decisions of ${studentId}`),
      feePolicies: list(feePolicies, `fee policies of ${studentId}`) };
  });

  const gradeRows: SourceData["gradeRows"] = [];
  const unscopedGradeRows: SourceData["unscopedGradeRows"] = [];
  for (const item of perStudent) {
    for (const year of item.grades) {
      for (const term of list(year.DanhSachDiem, `terms of ${item.studentId}`)) {
        const grades = list(term.DanhSachDiemHK, `grades of ${item.studentId}`);
        const period = sourceAcademicPeriod(year.NamHoc, clean(term.HocKy) || clean(term.TermID), grades);
        for (const grade of grades) {
          if (period) gradeRows.push({ studentId: item.studentId, yearCode: period.yearCode, termCode: period.termCode, grade });
          else unscopedGradeRows.push({ studentId: clean(grade.StudentID) || item.studentId, reason: "MISSING_ACADEMIC_PERIOD", grade });
        }
      }
    }
  }

  const academicYears = [...new Set([...gradeRows.map(row => row.yearCode), ...curricula.map(row => clean(row.YearStudy)).filter(validYear)])].sort();
  const requests = academicYears.flatMap(yearCode => ["HK01", "HK02", "HK03"].flatMap(termCode => classCodes.map(classCode => ({ yearCode, termCode, classCode }))));
  onProgress(`Lấy điểm rèn luyện của ${requests.length} lượt lớp – học kỳ`);
  const conductRows = (await mapLimit(requests, 8, async request => {
    const body = await call("LayBangDiemRenLuyenTheoLop", { YearStudy: request.yearCode, TermId: request.termCode, Id: request.classCode }) as { resultDanhSach?: unknown } | null;
    if (!Array.isArray(body?.resultDanhSach)) throw new Error(`Conduct answer for ${request.classCode}/${request.yearCode}/${request.termCode} is invalid`);
    return (body.resultDanhSach as SourceRecord[])
      .filter(record => [record.StudentScore, record.ClassScore, record.DepartmentScore, record.StatusID, record.LastScore, record.UpdateDay, record.UpdateStaff]
        .some(value => clean(value) !== ""))
      .map(record => ({ ...request, record }));
  })).flat();

  return { classResults, students, programCodes, curricula, gradeRows, unscopedGradeRows, conductRows,
    decisions: perStudent.flatMap(item => item.decisions), feePolicies: perStudent.flatMap(item => item.feePolicies) };
}
