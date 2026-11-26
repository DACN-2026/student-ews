import type { SourceCall } from "./source-client";
import type { SourceData, SourceRecord } from "./source-fetch";
import { clean } from "./values";

/** Rebuilds the source's answers from data fetched earlier, for tests and checks without the real source. */
export function stubCall(data: SourceData): SourceCall {
  const byStudent = (rows: SourceRecord[], studentId: string) => rows.filter(row => clean(row.StudentID) === studentId);
  return async (endpoint, body) => {
    switch (endpoint) {
      case "LayDanhSachSinhVienTheoLop":
        return data.classResults.find(item => item.classCode === body.Id)?.students ?? [];
      case "LayDanhSachHocPhanTheoCTDT":
        return { tbStudyPrograms: data.curricula.filter(row => clean(row.MaCTDT) === body.p1) };
      case "LayBangDiemSinhVien": {
        const terms = new Map<string, { year: string; term: string; rows: SourceRecord[] }>();
        const add = (year: string, term: string, row: SourceRecord) => {
          const key = `${year}|${term}`;
          if (!terms.has(key)) terms.set(key, { year, term, rows: [] });
          terms.get(key)!.rows.push(row);
        };
        for (const row of data.gradeRows) if (row.studentId === body.p1) add(row.yearCode, row.termCode, row.grade);
        // Rows the source gave no period for stay under an empty year and term.
        for (const row of data.unscopedGradeRows) if (row.studentId === body.p1) add("", "", row.grade);
        return [...terms.values()].map(item => ({ NamHoc: item.year, DanhSachDiem: [{ HocKy: item.term, DanhSachDiemHK: item.rows }] }));
      }
      case "LayDanhSachQuyetDinh":
        return byStudent(data.decisions, body.p1);
      case "LayDanhSachMienGiamHocPhi":
        return byStudent(data.feePolicies, body.p1);
      case "LayBangDiemRenLuyenTheoLop":
        return { resultDanhSach: data.conductRows
          .filter(row => row.yearCode === body.YearStudy && row.termCode === body.TermId && row.classCode === body.Id).map(row => row.record) };
    }
  };
}
