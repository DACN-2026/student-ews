"use client";

import { shortTerm } from "@/lib/term-choice";
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import TextLabel from "@/components/ui/TextLabel";
import { displayedCourseOutcome } from "@/lib/student-academic-display";
import type { StudentGrade } from "./ForecastDetail";
import styles from "./ForecastDetail.module.css";
import { decimal } from "@/lib/format-number";

/** The transcript saved with a graduation result, with its search and filters. */
export default function GraduationTranscript({ grades }: { grades: StudentGrade[] }) {
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [transcriptTermFilter, setTranscriptTermFilter] = useState("all");
  const [transcriptStatusFilter, setTranscriptStatusFilter] = useState<"all" | "passed" | "failed" | "pending">("all");

  const passedGrades = useMemo(() => (grades || []).filter(g => displayedCourseOutcome(g) === "passed"), [grades]);
  const failedGrades = useMemo(
    () =>
      (grades || []).filter(
        (g) => displayedCourseOutcome(g) === "failed"
      ),
    [grades]
  );
  const pendingGrades = useMemo(
    () => (grades || []).filter(g => displayedCourseOutcome(g) === "pending"),
    [grades]
  );

  const uniqueTerms = useMemo(() => {
    return Array.from(
      new Set((grades || []).map((g) => shortTerm(g.termCode, g.academicYear)))
    ).filter(Boolean) as string[];
  }, [grades]);

  const filteredGrades = useMemo(() => {
    return (grades || []).filter((g) => {
      if (transcriptTermFilter !== "all") {
        const termKey = shortTerm(g.termCode, g.academicYear);
        if (termKey !== transcriptTermFilter) return false;
      }
      if (transcriptStatusFilter === "passed" && displayedCourseOutcome(g) !== "passed") return false;
      if (transcriptStatusFilter === "failed" && !failedGrades.includes(g)) return false;
      if (transcriptStatusFilter === "pending" && !pendingGrades.includes(g)) return false;
      if (transcriptSearch.trim()) {
        const q = transcriptSearch.toLowerCase();
        const matchCode = String(g.courseCode || "").toLowerCase().includes(q);
        const matchName = String(g.courseName || "").toLowerCase().includes(q);
        if (!matchCode && !matchName) return false;
      }
      return true;
    });
  }, [grades, transcriptTermFilter, transcriptStatusFilter, failedGrades, pendingGrades, transcriptSearch]);

  return (
    <div className={`${styles.detail} space-y-3`}>
      {/* Thống kê nhanh bảng điểm */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-700">
        <div className="flex items-center gap-1">
          <span className="text-slate-500">Tổng môn:</span>
          <strong className="font-mono font-bold text-slate-900">{grades.length}</strong>
        </div>
        <span className="text-slate-300">•</span>
        <div className="flex items-center gap-1">
          <span className="text-slate-500">Đã đạt:</span>
          <strong className="font-mono font-bold text-emerald-800">{passedGrades.length}</strong>
        </div>
        <span className="text-slate-300">•</span>
        <div className="flex items-center gap-1">
          <span className="text-slate-500">Môn rớt (F):</span>
          <strong className={`font-mono font-bold ${failedGrades.length > 0 ? "text-rose-700" : "text-slate-700"}`}>
            {failedGrades.length}
          </strong>
        </div>
        <span className="text-slate-300">•</span>
        <div className="flex items-center gap-1">
          <span className="text-slate-500">Chưa có điểm:</span>
          <strong className="font-mono font-bold text-amber-800">{pendingGrades.length}</strong>
        </div>
      </div>

      {/* Bộ lọc bảng điểm */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={13} className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400" />
          <input
            value={transcriptSearch}
            aria-label="Tìm học phần trong bảng điểm"
            onChange={(e) => setTranscriptSearch(e.target.value)}
            placeholder="Tìm tên môn học hoặc mã môn..."
            className="h-8 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-2.5 text-xs outline-none focus:border-lime-500 focus:ring-1 focus:ring-lime-100"
          />
        </div>
        <select
          value={transcriptTermFilter}
          aria-label="Lọc bảng điểm theo học kỳ"
          onChange={(e) => setTranscriptTermFilter(e.target.value)}
          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-lime-500"
        >
          <option value="all">Tất cả học kỳ</option>
          {uniqueTerms.map((term: string) => (
            <option key={term} value={term}>
              {term}
            </option>
          ))}
        </select>
        <select
          value={transcriptStatusFilter}
          aria-label="Lọc bảng điểm theo kết quả"
          onChange={(e) => setTranscriptStatusFilter(e.target.value as "all" | "passed" | "failed" | "pending")}
          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 outline-none focus:border-lime-500"
        >
          <option value="all">Tất cả kết quả</option>
          <option value="failed">Chỉ xem môn rớt (F)</option>
          <option value="pending">Chỉ xem môn chưa có điểm</option>
          <option value="passed">Chỉ xem môn đã đạt</option>
        </select>
      </div>

      {/* Bảng điểm chi tiết */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="min-w-0">
          <table className="forecast-table w-full min-w-[650px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600 font-semibold">
              <tr>
                <th scope="col" className="px-3.5 py-2.5 text-center table-cell-center">Học kỳ</th>
                <th scope="col" className="px-3 py-2.5 text-left table-cell-left">Mã HP</th>
                <th scope="col" className="px-3.5 py-2.5 text-left table-cell-left">Tên môn học</th>
                <th scope="col" className="px-2 py-2.5 text-center table-cell-center">Số TC</th>
                <th scope="col" className="px-2 py-2.5 text-center table-cell-center">Điểm 10</th>
                <th scope="col" className="px-2 py-2.5 text-center table-cell-center">Điểm 4</th>
                <th scope="col" className="px-2 py-2.5 text-center table-cell-center">Điểm chữ</th>
                <th scope="col" className="px-3.5 py-2.5 text-center table-cell-center">Trạng thái</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredGrades.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-slate-400">
                    Không tìm thấy môn học nào phù hợp bộ lọc.
                  </td>
                </tr>
              ) : (
                filteredGrades.map((g) => {
                  const isFail = failedGrades.includes(g);
                  const isPendingGrade = pendingGrades.includes(g);

                  return (
                    <tr
                      key={g.id || `${g.courseCode}-${g.academicYear}-${g.termCode}`}
                      className={
                        isFail
                          ? "bg-rose-50/30 hover:bg-rose-50/50"
                          : isPendingGrade
                            ? "bg-amber-50/20 hover:bg-amber-50/40"
                            : "hover:bg-slate-50/70"
                      }
                    >
                      <td data-label="Học kỳ" className="px-3.5 py-2 text-slate-500 font-mono text-xs whitespace-nowrap text-center table-cell-center">
                        {shortTerm(g.termCode, g.academicYear)}
                      </td>
                      <td data-label="Mã HP" className="px-3 py-2 font-mono font-bold text-slate-900 whitespace-nowrap text-left table-cell-left">
                        {g.courseCode}
                      </td>
                      <td data-label="Tên môn học" className="px-3.5 py-2 font-medium text-slate-800 text-left table-cell-left">
                        {g.courseName}
                      </td>
                      <td data-label="Số TC" className="px-2 py-2 text-center font-mono text-slate-700 table-cell-center">
                        {g.credits}
                      </td>
                      <td data-label="Điểm 10" className="px-2 py-2 text-center font-mono font-bold table-cell-center">
                        {g.score10 != null ? decimal(Number(g.score10), 1) : "—"}
                      </td>
                      <td data-label="Điểm 4" className="px-2 py-2 text-center font-mono font-bold table-cell-center">
                        {g.score4 != null ? decimal(Number(g.score4), 1) : "—"}
                      </td>
                      <td data-label="Điểm chữ" className="px-2 py-2 text-center font-mono font-extrabold table-cell-center">
                        {g.letterGrade ? (
                          <span
                            className={
                              g.letterGrade === "F"
                                ? "text-rose-700"
                                : g.letterGrade.startsWith("A")
                                  ? "text-emerald-700"
                                  : "text-slate-800"
                            }
                          >
                            {g.letterGrade}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td data-label="Trạng thái" className="px-3.5 py-2 text-center whitespace-nowrap table-cell-center">
                        {isFail ? (
                          <TextLabel className="inline-flex text-xs font-bold text-rose-700">
                            Không đạt
                          </TextLabel>
                        ) : isPendingGrade ? (
                          <TextLabel className="inline-flex text-xs font-bold text-amber-800">
                            Chưa có điểm
                          </TextLabel>
                        ) : displayedCourseOutcome(g) === "passed" ? (
                          <TextLabel className="inline-flex text-xs font-bold text-emerald-800">
                            Đạt
                          </TextLabel>
                        ) : (
                          <TextLabel className="inline-flex text-xs font-bold text-slate-600">Chưa xác định kết quả</TextLabel>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
