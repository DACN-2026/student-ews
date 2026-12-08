import type { SourceData } from "../../lib/sync/source-fetch";

const student = (code: string, classCode: string, programCode: string) => ({
  Gender: "Nam", BirthDay: "19/10/2004", LastName: "Mẫu", FirstName: code, IsInClass: true, StudentID: code, BirthPlace: "Lâm Đồng",
  ClassRoleID: 0, StudentName: `[${code}] Mẫu ${code}`, ClassStudentID: classCode, StudyProgramID: programCode, PermanentResidence: "",
  StudentNameWithoutID: `Mẫu ${code}`,
});
const curriculum = (program: string, course: string, semester: number, term: string, year: string) => ({
  LT: 30, TH: 30, STC: 3, Khoa: "CT", MaHP: course, BoMon: "CT", HocKy: `Học kỳ ${semester}`, TenHP: `Học phần ${course}`, GhiChu: "",
  MaCTDT: program, TermID: term, BatBuoc: "Bắt Buộc", TenCTDT: program, YearStudy: year,
  TrinhDoDaoTao: "Đại học", HinhThucDaoTao: "Chính quy", ChuyenNganhDaoTao: "Công nghệ thông tin",
});
const grade = (code: string, program: string, year: string, term: string, course: string, credits: number, over: Record<string, unknown> = {}) => ({
  studentId: code, yearCode: year, termCode: term,
  grade: { StudentID: code, YearStudy: year, TermID: term, CurriculumID: course, CurriculumName: course === "SHCD1" ? "Sinh hoạt công dân" : `Học phần ${course}`,
    Credits: String(credits), StudyProgramID: program, StudyUnitID: `${course}-U`, ScheduleStudyUnitID: "", DiemTK_10: "7", DiemTK_4: "3", DiemTK_Chu: "B",
    IsPass: "x", TB_HK_4: "3.00", TB_HK_10: "7.00", TB_TL_HK_4: "3.00", TB_TL_HK_10: "7.00", Dat_HK: "3", Dat_TL_HK: "3", ...over },
});

export const classCodes = ["ITK47A", "ITK47B"];
export const sample: SourceData = {
  classResults: [
    { classCode: "ITK47A", students: [student("SV01", "ITK47A", "CQ23CT-PM"), student("SV02", "ITK47A", "CQ23CT")] },
    { classCode: "ITK47B", students: [student("SV03", "ITK47B", "CQ23CT")] },
  ],
  students: [student("SV01", "ITK47A", "CQ23CT-PM"), student("SV02", "ITK47A", "CQ23CT"), student("SV03", "ITK47B", "CQ23CT")],
  programCodes: ["CQ23CT", "CQ23CT-PM"],
  curricula: [
    curriculum("CQ23CT", "20CT1101", 1, "HK01", "2025-2026"),
    curriculum("CQ23CT", "20CT1102", 2, "HK02", "2025-2026"),
    curriculum("CQ23CT-PM", "20CT2101", 5, "HK01", "2025-2026"),
  ],
  gradeRows: [
    grade("SV01", "CQ23CT-PM", "2025-2026", "HK01", "20CT2101", 3),
    grade("SV01", "CQ23CT-PM", "2025-2026", "HK02", "20CT1102", 3),
    grade("SV01", "CQ23CT-PM", "2025-2026", "HK02", "SHCD1", 2),
    grade("SV02", "CQ23CT", "2025-2026", "HK01", "20CT1101", 3),
  ],
  unscopedGradeRows: [{ studentId: "SV02", reason: "MISSING_ACADEMIC_PERIOD",
    grade: { StudentID: "SV02", NamHoc: "1", HocKy: "1", YearStudy: "", TermID: "", CurriculumID: "CHUNGCHI", CurriculumName: "Chứng chỉ", Credits: "0" } }],
  conductRows: [{ yearCode: "2025-2026", termCode: "HK02", classCode: "ITK47A",
    record: { StudentID: "SV01", ClassStudentID: "ITK47A", Orders: 1, StudentScore: 85, ClassScore: 82, DepartmentScore: 80, StatusID: "1", LastScore: 80, UpdateDay: "01/07/2026", UpdateStaff: "gv" } }],
  decisions: [{ StudentID: "SV01", YearStudy: "2025-2026", TermID: "HK02", DecisionTypeID: 16, DecisionName: "Quyết định khác", DecisionNumber: "10/TB",
    DecisionAlias: "10/TB", SignStaff: "", SignDate: "01/03/2026", Reason: "", FullText: "Cảnh báo học vụ(HK1, 2025-2026)", UpdateDate: "01/03/2026", UpdateStaff: null }],
  feePolicies: [{ StudentID: "SV02", YearStudy: "2025-2026", TermID: "HK01", Coefficient: "70 %", FeeObjectID: 8932, DecisionNumber: "282/QĐ", FeeObjectDicID: "CS", FeeObjectDicName: "Chính sách" }],
};

/** Order never carries meaning in a source answer. */
export function sortSource(data: SourceData) {
  const sorted = <T>(items: T[]) => [...items].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  return Object.fromEntries(Object.entries(data).map(([key, items]) => [key, sorted(items as unknown[])]));
}
