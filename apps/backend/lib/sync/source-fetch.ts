import { sourceAcademicPeriod } from "../source-academic-period.cjs";
import { NO_SUCH_CLASS, type SourceCall } from "./source-client";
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
  /** Classes found by discovery that were not recorded before. */
  newClasses?: string[];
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
  if (!Array.isArray(value)) throw new Error(`Nguồn trả về ${what} không phải danh sách`);
  return value as SourceRecord[];
}

/** A name is not an identity: every source code is kept, and two different rows for one code stop the sync. */
export function deduplicateCurricula(curricula: SourceRecord[]) {
  const byProgramAndCode = new Map<string, SourceRecord>();
  for (const row of curricula) {
    const key = `${clean(row.MaCTDT)}|${clean(row.MaHP)}`;
    const previous = byProgramAndCode.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(row)) {
      throw new Error(`Chương trình đào tạo có các dòng mâu thuẫn tại ${key}; cần đối chiếu nguồn, không ghi đè`);
    }
    byProgramAndCode.set(key, row);
  }
  return [...byProgramAndCode.values()];
}

const CLASS_CODE = /^([A-Z]*K)(\d{2})([A-Z])$/;
const LETTERS = ["A", "B", "C", "D", "E", "F"];

/** Class codes worth asking for: other letters of the recorded cohorts and of the cohort after the newest one. */
export function candidateClassCodes(known: string[]) {
  const cohorts = new Map<string, Set<number>>();
  for (const code of known) {
    const match = CLASS_CODE.exec(code);
    if (!match) continue;
    cohorts.set(match[1], (cohorts.get(match[1]) ?? new Set<number>()).add(Number(match[2])));
  }
  const taken = new Set(known);
  return [...cohorts].flatMap(([prefix, numbers]) => [...numbers, Math.max(...numbers) + 1].sort((a, b) => a - b)
    .flatMap(number => LETTERS.map(letter => `${prefix}${String(number).padStart(2, "0")}${letter}`)))
    .filter(code => !taken.has(code));
}

async function classStudents(call: SourceCall, classCode: string) {
  const students = await call("LayDanhSachSinhVienTheoLop", { Id: classCode });
  if (students === NO_SUCH_CLASS) return null;
  if (!Array.isArray(students)) throw new Error(`Nguồn trả về sinh viên lớp ${classCode} không phải danh sách`);
  return students as SourceRecord[];
}

/** Asks for candidate codes until a round finds nothing: a newly found cohort opens the next one. */
async function discoverClasses(call: SourceCall, recorded: string[]) {
  const found: Array<{ classCode: string; students: SourceRecord[] }> = [];
  const tried = new Set<string>();
  for (;;) {
    const round = candidateClassCodes([...recorded, ...found.map(item => item.classCode)]).filter(code => !tried.has(code));
    round.forEach(code => tried.add(code));
    const answers = await mapLimit(round, 5, async classCode => ({ classCode, students: await classStudents(call, classCode) }));
    const fresh = answers.flatMap(({ classCode, students }) => students?.length ? [{ classCode, students }] : []);
    if (!fresh.length) return found.sort((a, b) => a.classCode.localeCompare(b.classCode));
    found.push(...fresh);
  }
}

async function transcript(call: SourceCall, studentId: string, programCode: string) {
  return list(await call("LayBangDiemSinhVien", { p1: studentId, p2: programCode, p3: "ALL", p4: "ALL" }), `grades of ${studentId}`);
}

function gradeEntries(studentId: string, years: SourceRecord[]) {
  return years.flatMap(year => list(year.DanhSachDiem, `terms of ${studentId}`).flatMap(term =>
    list(term.DanhSachDiemHK, `grades of ${studentId}`).map(grade => ({ year: year.NamHoc, term: clean(term.HocKy) || clean(term.TermID), grade }))));
}

/**
 * The source can answer nothing under a student's recorded common programme (CQ23CT) while holding the
 * registrations under its specialisation codes. They are kept under the recorded programme only when
 * at least two specialisations answer exactly the same; otherwise every row is held for reconciliation.
 */
async function specialisationTranscript(call: SourceCall, studentId: string, recorded: string, variants: string[]) {
  const answers: Array<{ program: string; years: SourceRecord[] }> = [];
  for (const program of variants) answers.push({ program, years: await transcript(call, studentId, program) });
  const signature = (years: SourceRecord[]) => JSON.stringify(gradeEntries(studentId, years)
    .map(({ year, term, grade }) => JSON.stringify([year, term, Object.entries({ ...grade, StudyProgramID: "" }).sort(([a], [b]) => a.localeCompare(b))])).sort());
  const found = answers.filter(answer => gradeEntries(studentId, answer.years).length);
  if (!found.length) return { years: [] as SourceRecord[], conflicting: [] as SourceRecord[] };
  if (variants.length < 2 || found.length !== variants.length || new Set(found.map(answer => signature(answer.years))).size !== 1) {
    return { years: [] as SourceRecord[], conflicting: found.flatMap(answer => gradeEntries(studentId, answer.years).map(entry => entry.grade)) };
  }
  const provenance = { StudyProgramID: recorded, SEWS_QueriedPrograms: variants.join(",") };
  return { conflicting: [] as SourceRecord[], years: found[0].years.map((year): SourceRecord => ({ ...year, DanhSachDiem: list(year.DanhSachDiem, `terms of ${studentId}`)
    .map(term => ({ ...term, DanhSachDiemHK: list(term.DanhSachDiemHK, `grades of ${studentId}`).map(grade => ({ ...grade, ...provenance })) })) })) };
}

/** Reads everything from the source before anything is compared or written.
 * With `discover` (every recorded class code) it also looks for classes not recorded yet. */
export async function fetchSourceData(call: SourceCall, classCodes: string[], onProgress: (message: string) => void = () => {},
  options: { discover?: string[] } = {}): Promise<SourceData> {
  onProgress(`Lấy sinh viên của ${classCodes.length} lớp`);
  // A recorded class the source no longer knows is read as empty: the update then asks before removing its students.
  const missing = new Set<string>();
  const recordedResults = await mapLimit(classCodes, 5, async classCode => {
    const students = await classStudents(call, classCode);
    if (!students) missing.add(classCode);
    return { classCode, students: students ?? [] };
  });
  let discovered: typeof recordedResults = [];
  if (options.discover) {
    onProgress("Tìm lớp mới");
    discovered = await discoverClasses(call, options.discover);
  }
  const classResults = [...recordedResults, ...discovered];
  const readClasses = classResults.map(item => item.classCode).filter(code => !missing.has(code));
  const studentsByCode = new Map<string, SourceRecord>();
  for (const { classCode, students } of classResults) {
    for (const student of students) {
      const code = clean(student.StudentID);
      if (!code) throw new Error(`Có sinh viên lớp ${classCode} thiếu StudentID`);
      studentsByCode.set(code, student);
    }
  }
  const students = [...studentsByCode.values()];
  if (!students.length) throw new Error("Nguồn không trả về sinh viên nào");

  const studentPrograms = [...new Set(students.map(item => clean(item.StudyProgramID)).filter(Boolean))];
  const programCodes = [...new Set([...studentPrograms, ...studentPrograms.filter(code => code.includes("-")).map(code => code.split("-")[0])])].sort();
  onProgress(`Lấy chương trình đào tạo của ${programCodes.length} ngành`);
  const curricula = deduplicateCurricula((await mapLimit(programCodes, 5, async programCode => {
    const body = await call("LayDanhSachHocPhanTheoCTDT", { p1: programCode }) as { tbStudyPrograms?: unknown } | null;
    if (!Array.isArray(body?.tbStudyPrograms)) throw new Error(`Chương trình đào tạo ${programCode} từ nguồn không hợp lệ`);
    return body.tbStudyPrograms as SourceRecord[];
  })).flat());

  let done = 0;
  const perStudent = await mapLimit(students, 8, async student => {
    const studentId = clean(student.StudentID);
    const program = clean(student.StudyProgramID);
    const [recorded, decisions, feePolicies] = await Promise.all([
      transcript(call, studentId, program),
      call("LayDanhSachQuyetDinh", { p1: studentId }),
      call("LayDanhSachMienGiamHocPhi", { p1: studentId }),
    ]);
    const variants = program ? studentPrograms.filter(code => code.startsWith(`${program}-`)).sort() : [];
    const fallback = !gradeEntries(studentId, recorded).length && variants.length
      ? await specialisationTranscript(call, studentId, program, variants) : null;
    if (++done % 50 === 0 || done === students.length) onProgress(`Đã lấy ${done}/${students.length} sinh viên`);
    return { studentId, grades: fallback?.years.length ? fallback.years : recorded, conflicting: fallback?.conflicting ?? [], decisions: list(decisions, `decisions of ${studentId}`),
      feePolicies: list(feePolicies, `fee policies of ${studentId}`) };
  });

  const gradeRows: SourceData["gradeRows"] = [];
  const unscopedGradeRows: SourceData["unscopedGradeRows"] = [];
  for (const item of perStudent) {
    for (const grade of item.conflicting) unscopedGradeRows.push({ studentId: item.studentId, reason: "API_PROGRAM_SCOPE_CONFLICT", grade });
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
  const requests = academicYears.flatMap(yearCode => ["HK01", "HK02", "HK03"].flatMap(termCode => readClasses.map(classCode => ({ yearCode, termCode, classCode }))));
  onProgress(`Lấy điểm rèn luyện của ${requests.length} lượt lớp – học kỳ`);
  const conductRows = (await mapLimit(requests, 8, async request => {
    const body = await call("LayBangDiemRenLuyenTheoLop", { YearStudy: request.yearCode, TermId: request.termCode, Id: request.classCode }) as { resultDanhSach?: unknown } | null;
    if (!Array.isArray(body?.resultDanhSach)) throw new Error(`Điểm rèn luyện của ${request.classCode}/${request.yearCode}/${request.termCode} từ nguồn không hợp lệ`);
    return (body.resultDanhSach as SourceRecord[])
      .filter(record => [record.StudentScore, record.ClassScore, record.DepartmentScore, record.StatusID, record.LastScore, record.UpdateDay, record.UpdateStaff]
        .some(value => clean(value) !== ""))
      .map(record => ({ ...request, record }));
  })).flat();

  return { classResults, students, programCodes, curricula, gradeRows, unscopedGradeRows, conductRows,
    decisions: perStudent.flatMap(item => item.decisions), feePolicies: perStudent.flatMap(item => item.feePolicies),
    ...(options.discover ? { newClasses: discovered.map(item => item.classCode) } : {}) };
}
