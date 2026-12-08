"use client";

import { shortTerm } from "@/lib/term-choice";
import LoadingState from "@/components/ui/LoadingState";
import TranscriptContext from "@/components/students/TranscriptContext";

import TextLabel from "@/components/ui/TextLabel";
import React, { useCallback, useEffect, useState } from "react";
import { AlertCircle, ChevronDown, ChevronRight, Layers, RefreshCw } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { studentProgressEndpoint } from "@/lib/student-progress-context";
import { studySemesterLabel } from "@/lib/study-semester";
import { academicExplanation } from "@/lib/academic-explanation";
import { dueElectiveShortfalls, surplusInOtherBlocks } from "@/lib/elective-shortfall";
import { awaitsSpecialisation, listedSemesterCourses, reachedSemesters, semesterMilestoneCredits, semesterProgressDisplay, awaitingCreditSemester } from "@/lib/semester-progress-display";
import { courseResultLabel } from "@/lib/student-academic-display";
import { standingCards } from "@/lib/student-standing-view";
import type {
  CourseProgressStatus,
  CourseTimelineCategory,
  StudentTrainingProgressData,
} from "./types";
import { decimal } from "@/lib/format-number";

interface Props {
  studentId?: string;
  warningResultId?: string;
  academicTermId?: string;
  initialData?: StudentTrainingProgressData | null;
  onRefresh?: () => void;
  showStudentHeader?: boolean;
}

export default function StudentProgressDetail({
  studentId,
  warningResultId,
  academicTermId,
  initialData = null,
  onRefresh,
  showStudentHeader = true,
}: Props) {
  const [fetchedData, setFetchedData] = useState<StudentTrainingProgressData | null>(null);
  const data = initialData || fetchedData;
  const [loading, setLoading] = useState<boolean>(!initialData && Boolean(studentId));
  const [error, setError] = useState<string | null>(null);

  // Semesters accordion expand/collapse state
  const [expandedSemesters, setExpandedSemesters] = useState<Record<number, boolean>>(() => {
    const newExpanded: Record<number, boolean> = {};
    if (initialData) {
      const currentBenchmark =
        initialData.scheduleProgress?.expectedSemesterNo ||
        initialData.scheduleProgress?.currentBenchmarkSemester ||
        1;
      initialData.semesters.forEach((sem) => {
        const isPastDue = sem.isPastDue ?? sem.status === "INCOMPLETE";
        if (sem.semesterNo <= currentBenchmark + 1 || isPastDue) {
          newExpanded[sem.semesterNo] = true;
        }
      });
    }
    return newExpanded;
  });


  const handleManualRefresh = useCallback(async () => {
    if (!studentId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch(studentProgressEndpoint(studentId, warningResultId, academicTermId), { cache: "reload" });
      if (!res.ok) {
        const errJson = await res.json().catch(() => null);
        throw new Error(
          errJson?.error?.message || `Lỗi tải tiến độ đào tạo (${res.status})`
        );
      }
      const json: StudentTrainingProgressData = await res.json();
      setFetchedData(json);

      // Auto expand benchmark & overdue semesters
      const newExpanded: Record<number, boolean> = {};
      const currentBenchmark =
        json.scheduleProgress?.expectedSemesterNo ||
        json.scheduleProgress?.currentBenchmarkSemester ||
        1;
      json.semesters.forEach((sem) => {
        const isPastDue = sem.isPastDue ?? sem.status === "INCOMPLETE";
        if (
          sem.semesterNo <= currentBenchmark + 1 ||
          isPastDue ||
          sem.courses.some((c) => c.status === "FAILED" || c.status === "NO_SCORE")
        ) {
          newExpanded[sem.semesterNo] = true;
        }
      });
      setExpandedSemesters(newExpanded);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra");
    } finally {
      setLoading(false);
    }
  }, [studentId, warningResultId, academicTermId]);

  useEffect(() => {
    if (initialData || !studentId) return;
    let active = true;

    async function run() {
      try {
        const res = await apiFetch(studentProgressEndpoint(studentId!, warningResultId, academicTermId));
        if (!res.ok) {
          const errJson = await res.json().catch(() => null);
          throw new Error(
            errJson?.error?.message || `Lỗi tải tiến độ đào tạo (${res.status})`
          );
        }
        const json: StudentTrainingProgressData = await res.json();
        if (!active) return;
        setFetchedData(json);

        const newExpanded: Record<number, boolean> = {};
        const currentBenchmark =
          json.scheduleProgress?.expectedSemesterNo ||
          json.scheduleProgress?.currentBenchmarkSemester ||
          1;
        json.semesters.forEach((sem) => {
          const isPastDue = sem.isPastDue ?? sem.status === "INCOMPLETE";
          if (
            sem.semesterNo <= currentBenchmark + 1 ||
            isPastDue ||
            sem.courses.some((c) => c.status === "FAILED" || c.status === "NO_SCORE")
          ) {
            newExpanded[sem.semesterNo] = true;
          }
        });
        setExpandedSemesters(newExpanded);
      } catch (err: unknown) {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Đã có lỗi xảy ra");
      } finally {
        if (active) setLoading(false);
      }
    }

    void run();
    return () => {
      active = false;
    };
  }, [initialData, studentId, warningResultId, academicTermId]);

  const toggleSemester = (semNo: number) => {
    setExpandedSemesters((prev) => ({
      ...prev,
      [semNo]: !prev[semNo],
    }));
  };

  const expandAllSemesters = () => {
    if (!data) return;
    const next: Record<number, boolean> = {};
    data.semesters.forEach((s) => {
      next[s.semesterNo] = true;
    });
    setExpandedSemesters(next);
  };

  const collapseAllSemesters = () => {
    setExpandedSemesters({});
  };

  if (loading) {
    return <LoadingState variant="detail" label="Đang đối chiếu tiến độ và học phần…" />;
  }

  if (error) {
    return (
      <div className="p-6 rounded-2xl border border-rose-200 bg-rose-50 text-rose-800">
        <div className="flex items-start gap-3">
          <AlertCircle className="shrink-0 mt-0.5 text-rose-600" size={20} />
          <div className="flex-1">
            <h4 className="text-sm font-bold">Không thể tải thông tin tiến độ đào tạo</h4>
            <p className="text-xs mt-1 text-rose-700">{error}</p>
            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg shadow-xs transition"
            >
              <RefreshCw size={12} /> Thử lại
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-8 text-center text-slate-600 border border-dashed rounded-2xl">
        Chưa có dữ liệu tiến độ đào tạo của sinh viên.
      </div>
    );
  }

  const { student, curriculum, summary, scheduleProgress } = data;
  const semesters = reachedSemesters(data.semesters, scheduleProgress, { historicalOnly: student.historicalOnly, boundary: data.assessmentContext?.boundary });

  // Normalized summary numbers
  const completedCredits = summary.completedCredits || 0;
  const requiredCredits = summary.requiredCredits;

  const passedCount = summary.completedCourses ?? summary.passedCoursesCount ?? 0;
  const failedCount = summary.failedCourses ?? summary.failedCoursesCount ?? 0;
  const noScoreCount = summary.noScoreCourses ?? summary.noScoreCoursesCount ?? 0;
  const notCompletedCount = summary.notCompletedCourses ?? summary.notCompletedCoursesCount ?? 0;
  const overdueCredits = scheduleProgress.overdueCredits ?? summary.overdueCredits ?? 0;
  const aheadCredits = scheduleProgress.aheadCredits ?? summary.aheadCredits ?? 0;

  const studyingSemesterNos = scheduleProgress.studyingSemesterNos ?? semesters
    .filter(semester => semester.courses.some(course => course.isCurrentlyStudying))
    .map(semester => semester.semesterNo);
  // A view bounded to an earlier term leaves this term's registrations out, so their absence means nothing.
  const pastView = Boolean(warningResultId || academicTermId);
  const studyingSemesterLabel = studyingSemesterNos.map(no => semesters.find(semester => semester.semesterNo === no)?.name || studySemesterLabel(no)).join(", ");

  const benchmarkSemesterNo =
    scheduleProgress.expectedSemesterNo ??
    1;
  const benchmarkYear = scheduleProgress.expectedYear ?? Math.ceil(benchmarkSemesterNo / 2);
  const benchmarkTerm = scheduleProgress.expectedSemester ?? (benchmarkSemesterNo % 2 === 1 ? "HK1" : "HK2");

  const benchmarkLabel =
    scheduleProgress.benchmarkLabel ||
    `Năm ${benchmarkYear} - ${benchmarkTerm}`;

  const effectiveLastCompletedSem =
    scheduleProgress.latestCompletedSemester ??
    Math.max(0, benchmarkSemesterNo - 1);

  // Normalized progress indicators
  const awaiting = student.awaitingTransferCredit ?? null;
  const progressStatus = scheduleProgress.progressStatus ?? (scheduleProgress.isOnTrack && !scheduleProgress.isBehind ? "ON_TRACK" : "BEHIND");
  const isOnTrack = progressStatus === "ON_TRACK";
  const isBehind = progressStatus === "BEHIND";

  const { expectedCreditsToDate, earnedCreditsToDate, creditDifference } = semesterMilestoneCredits(semesters, effectiveLastCompletedSem);
  const creditDifferenceText = progressStatus === "UNKNOWN" ? "Chưa đủ dữ liệu" : (
    creditDifference < 0 ? `Thấp hơn kế hoạch ${Math.abs(creditDifference)} TC` : creditDifference > 0 ? `Cao hơn kế hoạch ${creditDifference} TC` : "Bằng kế hoạch"
  );

  const missingRequiredCourses = scheduleProgress.missingRequiredCourses ?? [];
  const missingRequiredCount = scheduleProgress.missingRequiredCoursesCount ?? missingRequiredCourses.length;
  const electiveShortfalls = dueElectiveShortfalls(data.electiveGroups);
  const electiveDeficit = scheduleProgress.electiveCreditDeficit ?? 0;
  const electiveSurplus = surplusInOtherBlocks(data.electiveGroups);
  const missingRequiredCredits = scheduleProgress.missingRequiredCredits ?? missingRequiredCourses.reduce((sum, c) => sum + c.credits, 0);
  const completedRequiredCount = scheduleProgress.completedRequiredCoursesCount ?? 0;
  const expectedRequiredCount = scheduleProgress.expectedRequiredCoursesCount ?? (completedRequiredCount + missingRequiredCount);

  return (
    <div className="space-y-6">
      {student.isInClass === false && <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs leading-5 text-slate-700">Đã ngừng theo dõi. Các học phần bên dưới được giữ để tra cứu lịch sử; không dùng làm cảnh báo tiến độ hiện tại.</p>}
      <TranscriptContext
        label="Thông tin bổ sung cho tiến độ học tập"
        context={data.assessmentContext}
        pendingRegistrations={data.courseStatus?.pendingRegistrations}
        recognizedCourses={data.reconciliation?.recognizedCourses}
        historicalWarning={Boolean(warningResultId)}
      />
      {data.reconciliation?.issues.length ? <div role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs leading-6 text-amber-900"><strong>Học phần cần kiểm tra trước khi tính tiến độ</strong><ul className="mt-1 list-disc pl-4">{data.reconciliation.issues.map((issue, index) => <li key={`${issue.code}:${index}`}>{academicExplanation(issue.message)}</li>)}</ul></div> : null}
      {/* Student Top Header Banner (Optional) */}
      {showStudentHeader && (
        <div className="rounded-2xl border border-slate-200 bg-linear-to-r from-slate-900 via-slate-800 to-slate-900 p-5 text-white shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-bold uppercase tracking-wider text-lime-400">
                  {student.studentCode}
                </span>
                <span className="text-slate-500">•</span>
                <span className="text-xs text-slate-300">Lớp: {student.className || student.classCode || "—"}</span>
                <span className="text-slate-500">•</span>
                <span className="text-xs text-slate-300">Khóa: {student.cohortCode || "—"}</span>
              </div>
              <h2 className="text-xl font-bold tracking-tight text-white sm:text-2xl">
                {student.fullName}
              </h2>
              <p className="text-xs text-slate-300">
                Chương trình đào tạo:{" "}
                <span className="font-semibold text-white">
                  {curriculum.programName || student.programCode || "Chương trình chuẩn"}
                </span>{" "}
                ({curriculum.programCode || "—"})
              </p>
            </div>

            <div className="flex items-center gap-2 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  if (onRefresh) onRefresh();
                  else void handleManualRefresh();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-white backdrop-blur-xs transition hover:bg-white/20"
                title="Làm mới tiến độ"
              >
                <RefreshCw size={14} />
                Làm mới
              </button>
            </div>
          </div>
        </div>
      )}


      {/* ========================================================================= */}
      {/* TỔNG QUAN TIẾN ĐỘ ĐẾN MỐC HIỆN TẠI (SUMMARY NGẮN GỌN)                    */}
      {/* ========================================================================= */}
      {student.historicalOnly && <div role="status" className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-6 text-slate-700">
        <p className="font-semibold">{student.historicalReason === "STUDY_SUSPENSION" ? "Đang nghỉ học tạm thời · Tiến độ được đóng băng" : "Đã rời lớp · Tiến độ lịch sử"}</p>
        <p>Chỉ hiển thị kết quả đến {student.historyCutoff || "mốc trước khi ngừng theo dõi"}.{student.suspension && ` Nghỉ từ ${shortTerm(student.suspension.fromTerm, student.suspension.fromYear)}, theo quyết định ${student.suspension.decisionNumber}.`} {student.historicalReason === "STUDY_SUSPENSION" && "Không tính thêm thiếu tín chỉ, chậm tiến độ hoặc chưa đăng ký trong thời gian nghỉ. Chỉ mở lại khi quyết định tiếp nhận học lại có hiệu lực."}</p>
      </div>}
      {data.standing && <section aria-label="Toàn chương trình đào tạo" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">Toàn chương trình đào tạo</h3>
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {standingCards({ completedCredits, requiredCredits }, data.standing, Boolean(awaiting)).map(card => (
            <div key={card.label} className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70">
              <dt className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{card.label}</dt>
              <dd className="mt-1 text-sm font-bold text-slate-900">{card.value}</dd>
              {card.note && <dd className="mt-0.5 text-xs text-slate-500">{card.note}</dd>}
            </div>
          ))}
        </dl>
      </section>}
      <section aria-labelledby="section-progress-summary" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
        {/* Header row with milestone & status */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3.5">
          <div>
            <div className="flex items-center gap-2">
              <h3 id="section-progress-summary" className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Tiến độ đào tạo đến mốc
              </h3>
              <TextLabel className="font-mono text-xs font-bold text-slate-800">
                {effectiveLastCompletedSem != null && effectiveLastCompletedSem > 0
                  ? `Đến hết ${studySemesterLabel(effectiveLastCompletedSem)}`
                  : "Chưa có kỳ kết thúc"}
              </TextLabel>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {student.historicalOnly ? "Mốc lịch sử: " : student.studyScheduleSource === "REGISTRATION_SEQUENCE" ? `Mốc theo chuỗi đăng ký (tương ứng ${student.studyCohortCode}): `
                : student.studyCohortCode ? `Mốc kế hoạch đang theo học (${student.studyCohortCode}): ` : "Mốc chuẩn của khóa: "}<strong className="text-slate-800 font-semibold">{student.historicalOnly ? student.historyCutoff : benchmarkLabel}</strong>
            </p>
            {(student.historicalOnly || studyingSemesterLabel || !pastView) && <p className="text-xs text-slate-500 mt-1">
              {student.historicalOnly ? "Các chỉ số bên dưới phản ánh mốc lịch sử, không phải tình trạng tiến độ hiện tại." : studyingSemesterLabel ? <>Đang học các học phần: <strong className="text-slate-800 font-semibold">{studyingSemesterLabel}</strong></> : "Chưa ghi nhận học phần đang học trong kỳ hiện tại."}
            </p>}
          </div>

          {/* Status Badges */}
          <div className="flex flex-wrap items-center gap-2">
            {student.isInClass === false ? <TextLabel className="text-xs font-semibold text-slate-600">Đã ngừng theo dõi</TextLabel> : isOnTrack ? (
              <TextLabel className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800">

                Đúng tiến độ
              </TextLabel>
            ) : (
              <TextLabel className={`inline-flex items-center gap-1.5 text-xs font-bold ${awaiting ? "text-slate-600" : "text-rose-800"}`}>

                {progressStatus === "UNKNOWN" ? "Chưa thể kết luận tiến độ" : "Chậm tiến độ"}
              </TextLabel>
            )}

            {!awaiting && creditDifference > 0 && (
              <TextLabel className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-800">

                Học vượt (+{creditDifference} TC)
              </TextLabel>
            )}
          </div>
        </div>

        {awaiting ? (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs leading-6 text-slate-700">
            <p className="font-semibold text-slate-900">Chuyển trường đến từ {shortTerm(awaiting.termCode, awaiting.academicYear)}, theo quyết định {awaiting.decisionNumber}.</p>
            <p>Hệ thống chưa nhận được môn hay tín chỉ nào được Trường công nhận, nên chưa đối chiếu thiếu tín chỉ hoặc nợ học phần với kế hoạch của khóa.</p>
          </div>
        ) : (<>
          <p className="text-xs leading-5 text-slate-500">Tiến độ xét cả môn bắt buộc và số tín chỉ cần hoàn thành của từng nhóm. Chênh lệch bên dưới so với kế hoạch đến học kỳ đánh giá; số âm chỉ thể hiện thiếu so với kế hoạch, chưa phải số tín chỉ còn thiếu để tốt nghiệp.</p>
          {/* 4 Minimalist Metric Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70">
              <span className="text-xs font-semibold text-slate-500 block uppercase tracking-wider">Kế hoạch đến mốc</span>
              <span className="text-xl font-bold font-mono text-slate-900 mt-1 block">{expectedCreditsToDate} TC</span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70">
              <span className="text-xs font-semibold text-slate-500 block uppercase tracking-wider">Đã đạt đến mốc</span>
              <span className="text-xl font-bold font-mono text-slate-900 mt-1 block">{earnedCreditsToDate} TC</span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70">
              <span className="text-xs font-semibold text-slate-500 block uppercase tracking-wider">Chênh lệch tín chỉ</span>
              <span className={`text-xl font-bold font-mono mt-1 block ${creditDifference < 0 ? "text-rose-600" : creditDifference > 0 ? "text-blue-700" : "text-emerald-700"}`}>
                {creditDifference < 0 ? `-${Math.abs(creditDifference)} TC` : creditDifference > 0 ? `+${creditDifference} TC` : "0 TC"}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50/70 border border-slate-200/70">
              <span className="text-xs font-semibold text-slate-500 block uppercase tracking-wider">HP bắt buộc còn thiếu</span>
              <span className={`text-xl font-bold font-mono mt-1 block ${missingRequiredCount > 0 ? "text-rose-600" : "text-emerald-700"}`}>
                {missingRequiredCount > 0 ? `${missingRequiredCount} môn (${missingRequiredCredits} TC)` : "0 môn (Đạt 100%)"}
              </span>
            </div>
          </div>

          {/* Missing Required Courses Callout Section (if any) */}
          {missingRequiredCourses.length > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 space-y-2">
              <div className="flex items-center gap-2 text-rose-800">
                <AlertCircle size={15} className="text-rose-600 shrink-0" />
                <h4 className="text-xs font-bold uppercase tracking-wider">
                  Học phần bắt buộc chưa hoàn thành thuộc các học kỳ đã qua ({missingRequiredCourses.length} môn)
                </h4>
              </div>
              <p className="text-xs text-rose-700 leading-relaxed">
                Sinh viên chưa hoàn thành học phần bắt buộc của các học kỳ đã qua được xếp loại <strong>Chậm tiến độ</strong> dù tổng số tín chỉ có thể đủ hoặc vượt.
              </p>
              <div className="overflow-x-auto rounded-lg border border-rose-200 bg-white shadow-2xs">
                <table className="table-cards table-compact w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-rose-100 bg-rose-50/70 text-xs font-bold uppercase tracking-wider text-rose-800">
                      <th scope="col" className="py-2 px-3 text-left table-cell-left">Mã HP</th>
                      <th scope="col" className="py-2 px-3 text-left table-cell-left">Tên học phần</th>
                      <th scope="col" className="py-2 px-2 text-center table-cell-center">TC</th>
                      <th scope="col" className="py-2 px-3 text-center table-cell-center">Thuộc kỳ</th>
                      <th scope="col" className="py-2 px-3 text-center table-cell-center">Tình trạng</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-rose-100">
                    {missingRequiredCourses.map((mc) => (
                      <tr key={mc.courseCode} className="hover:bg-rose-50/30">
                        <td className="py-2 px-3 font-mono font-bold text-slate-900 text-left table-cell-left">{mc.courseCode}</td>
                        <td className="py-2 px-3 font-medium text-slate-800 text-left table-cell-left">{mc.courseName}</td>
                        <td data-label="TC" className="py-2 px-2 font-mono text-center text-slate-700 table-cell-center">{mc.credits}</td>
                        <td data-label="Thuộc kỳ" className="py-2 px-3 text-center text-slate-700 whitespace-nowrap table-cell-center">{studySemesterLabel(mc.semesterNo)}</td>
                        <td data-label="Tình trạng" className="py-2 px-3 text-center table-cell-center">
                          <TextLabel className="inline-flex items-center gap-1 text-xs font-semibold text-rose-800">
                            {mc.reason ? academicExplanation(mc.reason) : "Chưa hoàn thành"}
                          </TextLabel>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Elective blocks that have fallen due and are still short: the reason a student can be behind with every required course passed. */}
          {electiveDeficit > 0 && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 space-y-2">
              <div className="flex items-center gap-2 text-rose-800">
                <AlertCircle size={15} className="text-rose-600 shrink-0" />
                <h4 className="text-xs font-bold uppercase tracking-wider">Tín chỉ tự chọn còn thiếu của các học kỳ đã qua ({electiveDeficit} TC)</h4>
              </div>
              {electiveShortfalls.length > 0 ? (
                <ul className="space-y-1 text-xs leading-5 text-slate-700">
                  {electiveShortfalls.map((block) => (
                    <li key={block.label}>
                      <strong className="font-semibold text-slate-900">Khối {block.label}</strong>: cần ít nhất {block.requiredCredits} TC, đã đạt {block.passedCredits} TC, thiếu{" "}
                      <strong className="font-mono text-rose-700">{block.shortCredits} TC</strong>
                      {block.dueSemesterNo ? `; cần đủ khi hết ${studySemesterLabel(block.dueSemesterNo)}` : ""}.
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs leading-5 text-slate-700">Còn thiếu {electiveDeficit} TC tự chọn so với yêu cầu của chương trình đào tạo.</p>
              )}
              <p className="text-xs leading-5 text-rose-700">
                Mỗi khối tự chọn có mức tối thiểu riêng. Tín chỉ đạt dư ở khối khác{electiveSurplus > 0 ? ` (${electiveSurplus} TC)` : ""} vẫn tính vào tổng tín chỉ nhưng không bù cho khối còn thiếu, nên sinh viên vẫn <strong>Chậm tiến độ</strong> dù học vượt kế hoạch.
              </p>
            </div>
          )}
        </>)}
      </section>

      {/* ========================================================================= */}
      {/* PHẦN C: TIẾN ĐỘ THEO TỪNG HỌC KỲ                                         */}
      {/* ========================================================================= */}
      <section aria-labelledby="section-semesters" className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 id="section-semesters" className="text-sm font-bold uppercase tracking-wider text-slate-600 flex items-center gap-2">
              <Layers size={16} className="text-indigo-600" />
              Tiến độ chi tiết theo từng học kỳ
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Đối chiếu học phần với chương trình đào tạo{student.historicalOnly ? ", đến mốc lịch sử." : ", đến học kỳ sinh viên đang học."}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={expandAllSemesters}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
            >
              Mở tất cả
            </button>
            <span className="text-slate-300">•</span>
            <button
              type="button"
              onClick={collapseAllSemesters}
              className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline underline-offset-2 cursor-pointer"
            >
              Thu gọn
            </button>
          </div>
        </div>

        <div className="space-y-3">
          {semesters.map((sem) => {
            const isExpanded = expandedSemesters[sem.semesterNo] ?? false;
            const display = semesterProgressDisplay(sem);
            const semPlannedCredits = display.plannedCredits;
            const semCompPercentage =
              sem.completionPercentage ??
              (semPlannedCredits > 0 ? Math.round((sem.completedCredits / semPlannedCredits) * 100) : 0);

            const isCurrentStudying = studyingSemesterNos.includes(sem.semesterNo);
            const isCurrentPlan = !isCurrentStudying && !sem.ahead && sem.semesterNo === benchmarkSemesterNo;
            // Later than the semester being studied: listed only for what the student took early.
            const isFutureSemester = !isCurrentStudying && sem.ahead;
            const isPastSemester = !isCurrentStudying && !sem.ahead && sem.semesterNo < benchmarkSemesterNo;
            const academicCourses = sem.courses.filter(c => !c.isConditional && c.requirementType !== "conditional");
            const isUnregisteredSemester = !isCurrentStudying && academicCourses.length > 0 &&
              academicCourses.every(c => c.attemptCount === 0);
            const specialisationFrom = isCurrentStudying ? null : curriculum.specialisationFromSemester;
            const noSpecialisation = awaitsSpecialisation(sem, specialisationFrom);
            const listed = listedSemesterCourses(sem, specialisationFrom);
            // Waiting for recognition: no semester but the one being studied is judged.
            const waiting = awaiting && !isCurrentStudying && !noSpecialisation ? awaitingCreditSemester(sem) : null;
            const semesterLabel = noSpecialisation ? "Chưa phân chuyên ngành"
              : waiting ? waiting.label
              : isUnregisteredSemester ? "Chưa đăng ký"
              : isCurrentPlan ? (sem.statusLabel || "Chưa đăng ký") : display.label;

            const isCompletedSemester = isPastSemester && display.isCompleted;

            const currentStudyingCredits = sem.courses
              .filter((c) => c.isCurrentlyStudying && !c.isConditional && c.requirementType !== "conditional")
              .reduce((sum, c) => sum + c.credits, 0);

            return (
              <div
                key={sem.semesterNo}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs transition-all"
              >
                {/* Accordion Header */}
                <button
                  type="button"
                  onClick={() => toggleSemester(sem.semesterNo)}
                  className={`w-full flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-slate-50 cursor-pointer ${
                    isCurrentStudying ? "bg-blue-50/40" : "bg-white"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-slate-600">
                      {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <strong className="text-sm font-bold text-slate-900">
                          {sem.name || sem.semesterLabel || studySemesterLabel(sem.semesterNo)}
                        </strong>
                        {isCurrentStudying && (
                          <TextLabel className="text-xs font-bold text-blue-800">
                            Đang theo học
                          </TextLabel>
                        )}
                        {!waiting && isFutureSemester && !isUnregisteredSemester && (
                          <TextLabel className="text-xs font-medium text-slate-600">
                            Học trước
                          </TextLabel>
                        )}
                        {(waiting || isCurrentPlan || isUnregisteredSemester || noSpecialisation) && <TextLabel className="text-xs font-medium text-slate-600">{semesterLabel}</TextLabel>}
                        {!waiting && isPastSemester && !isUnregisteredSemester && isCompletedSemester && (
                          <TextLabel className="text-xs font-bold text-emerald-800">
                            {display.label}
                          </TextLabel>
                        )}
                        {!waiting && isPastSemester && !isUnregisteredSemester && !isCompletedSemester && (
                          <TextLabel className="text-xs font-bold text-rose-800">
                            {display.label}
                          </TextLabel>
                        )}
                      </div>
                      {isCurrentStudying ? (
                        <span className="text-xs text-blue-700 font-medium">
                          Đang học trong {shortTerm(scheduleProgress.currentTermCode, scheduleProgress.currentAcademicYear)}{!sem.ahead && ` • Kế hoạch: ${display.plannedCreditsLabel} TC`}
                        </span>
                      ) : sem.ahead ? (
                        <span className="text-xs text-slate-500">
                          {sem.courses.length} học phần đã học trước
                        </span>
                      ) : (
                        <span className="text-xs text-slate-500">
                          {listed.length} học phần • Kế hoạch: {display.plannedCreditsLabel} TC
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Right Progress & Status Badges */}
                  <div className="flex items-center gap-4 self-end sm:self-auto">
                    <div className="text-right">
                      <div className={`font-mono text-xs font-bold ${isCurrentStudying ? "text-blue-900" : isFutureSemester && !isUnregisteredSemester ? "text-slate-500" : "text-slate-900"}`}>
                        {isCurrentStudying ? (currentStudyingCredits > 0 ? `${currentStudyingCredits} TC đang học` : "Đang theo học")
                          : sem.ahead ? `${sem.completedCredits} TC đã đạt` : noSpecialisation ? "— TC" : waiting ? waiting.credits : `${sem.completedCredits} / ${display.plannedCreditsLabel} TC`}
                      </div>
                      {isCurrentStudying && <div className="text-xs text-blue-600">Chưa có kết quả kỳ này</div>}
                    </div>

                    {!sem.ahead && <div className="w-16 sm:w-24">
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className={`h-full rounded-full transition-all ${
                            isCurrentStudying
                              ? "bg-blue-400"
                              : waiting || isCurrentPlan || isUnregisteredSemester
                              ? "bg-slate-200"
                              : isCompletedSemester
                              ? "bg-emerald-500"
                              : "bg-rose-500"
                          }`}
                          style={{
                            width: isCurrentStudying ? "100%" : `${Math.min(100, semCompPercentage)}%`,
                          }}
                        />
                      </div>
                    </div>}

                  </div>
                </button>

                {/* Accordion Table Body */}
                {isExpanded && (
                  <div className="border-t border-slate-100 px-4 py-3">
                    <div className="overflow-x-auto">
                      <table className="table-cards table-compact w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                            <th scope="col" className="py-2.5 px-3 text-left table-cell-left">Mã HP</th>
                            <th scope="col" className="py-2.5 px-3 text-left table-cell-left">Tên học phần</th>
                            <th scope="col" className="py-2.5 px-2 text-center table-cell-center">TC</th>
                            <th scope="col" className="py-2.5 px-3 text-center table-cell-center">Loại HP</th>
                            <th scope="col" className="py-2.5 px-3 text-center table-cell-center">Trạng thái</th>
                            <th scope="col" className="py-2.5 px-2 text-center table-cell-center">Điểm 10</th>
                            <th scope="col" className="py-2.5 px-2 text-center table-cell-center">Điểm 4</th>
                            <th scope="col" className="py-2.5 px-2 text-center table-cell-center">Chữ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {listed.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-4 text-center text-slate-600">
                                {noSpecialisation ? "Chưa phân chuyên ngành, chưa có danh sách môn." : "Không có môn học nào trong học kỳ này."}
                              </td>
                            </tr>
                          ) : (
                            listed.map((c) => (
                              <tr
                                key={c.courseId || c.courseCode}
                                className={`transition-colors hover:bg-slate-50 ${
                                  c.status === "FAILED"
                                    ? "bg-rose-50/40"
                                    : c.status === "NO_SCORE"
                                    ? "bg-amber-50/40"
                                    : ""
                                }`}
                              >
                                <td className="py-2.5 px-3 font-mono font-bold text-slate-900 text-left table-cell-left">
                                  {c.courseCode}
                                </td>
                                <td className="py-2.5 px-3 font-medium text-slate-800 text-left table-cell-left">
                                  {c.courseName}
                                </td>
                                <td data-label="TC" className="py-2.5 px-2 font-mono text-center text-slate-700 table-cell-center">
                                  {c.credits}
                                </td>
                                <td data-label="Loại" className="py-2.5 px-3 text-slate-600 text-center table-cell-center">
                                  {c.isConditional || c.requirementType === "conditional" ? (
                                    <TextLabel className="inline-flex text-xs font-semibold text-amber-800">
                                      GDTC/GDQP
                                    </TextLabel>
                                  ) : c.requirementType === "mandatory" ? (
                                    <span className="font-semibold text-slate-700">Bắt buộc</span>
                                  ) : (
                                    <span className="text-purple-700 font-medium">Tự chọn</span>
                                  )}
                                </td>
                                <td data-label="Trạng thái" className="py-2.5 px-3 text-center table-cell-center">
                                  <CourseStatusBadge
                                    status={c.status}
                                    mark={c.countedLetterCode ?? null}
                                    timeline={c.timelineCategory ?? null}
                                    isFutureSemester={isFutureSemester}
                                    isCurrentSemester={Boolean(c.isCurrentlyStudying)}
                                    isPastSemester={isPastSemester}
                                    requirementType={c.requirementType}
                                    isConditional={c.isConditional}
                                    isUnregistered={c.attemptCount === 0}
                                    awaitingCredit={Boolean(awaiting)}
                                  />
                                </td>

                                <td data-label="Điểm 10" className="py-2.5 px-2 font-mono text-center text-slate-800 table-cell-center">
                                  {c.countedScore10 != null ? decimal(c.countedScore10, 1) : "—"}
                                </td>
                                <td data-label="Điểm 4" className="py-2.5 px-2 font-mono text-center text-slate-800 table-cell-center">
                                  {c.countedScore4 != null ? decimal(c.countedScore4, 1) : "—"}
                                </td>
                                <td data-label="Chữ" className="py-2.5 px-2 font-mono font-bold text-center text-slate-900 table-cell-center">
                                  {c.countedLetterCode || "—"}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

    </div>
  );
}

// ============================================================================
// Sub-components
// ============================================================================

function CourseStatusBadge({
  status,
  mark,
  timeline,
  isFutureSemester,
  isCurrentSemester,
  isPastSemester,
  requirementType,
  isConditional,
  isUnregistered,
  awaitingCredit,
}: {
  status: CourseProgressStatus;
  mark?: string | null;
  timeline?: CourseTimelineCategory | null;
  isFutureSemester?: boolean;
  isCurrentSemester?: boolean;
  isPastSemester?: boolean;
  requirementType?: string;
  isConditional?: boolean;
  isUnregistered?: boolean;
  awaitingCredit?: boolean;
}) {
  if (status === "PASSED") {
    return (
      <TextLabel className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800">
         {isCurrentSemester ? "Đang học cải thiện (Đã đạt)" : "Đã đạt"}
      </TextLabel>
    );
  }
  if (status === "FAILED") {
    return (
      <TextLabel className="inline-flex items-center gap-1 text-xs font-bold text-rose-800">
         {mark?.trim().toUpperCase() === "VT" ? courseResultLabel("failed", mark) : "Chưa đạt (Rớt)"}
      </TextLabel>
    );
  }
  if (status === "NO_SCORE") {
    return (
      <TextLabel className="inline-flex items-center gap-1 text-xs font-bold text-amber-800">
         {isCurrentSemester ? "Đang học / Chưa có điểm" : "Chưa có điểm"}
      </TextLabel>
    );
  }

  // NOT_COMPLETED
  // Studied before the transfer or not at all: until the School recognises something, neither can be said.
  if (awaitingCredit && isUnregistered) {
    return <TextLabel className="inline-flex text-xs font-medium text-slate-500">Chưa có kết quả</TextLabel>;
  }
  if (isUnregistered) {
    return (
      <TextLabel className="inline-flex text-xs font-medium text-slate-500">
        Chưa đăng ký
      </TextLabel>
    );
  }
  if (isFutureSemester || timeline === "FUTURE") {
    return (
      <TextLabel className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
        Chưa học
      </TextLabel>
    );
  }

  if (isPastSemester) {
    if (isConditional || requirementType === "conditional") {
      return (
        <TextLabel className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
          Chưa học (Điều kiện)
        </TextLabel>
      );
    }
    if (requirementType === "mandatory") {
      return (
        <TextLabel className="inline-flex items-center gap-1 text-xs font-bold text-rose-700">
           Nợ chưa học
        </TextLabel>
      );
    }
    return (
      <TextLabel className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
        Không chọn
      </TextLabel>
    );
  }

  return (
    <TextLabel className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
      Chưa đăng ký
    </TextLabel>
  );
}



