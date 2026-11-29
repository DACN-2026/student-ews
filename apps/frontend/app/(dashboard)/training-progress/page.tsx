"use client";

import { Suspense } from "react";
import LoadingState from "@/components/ui/LoadingState";
import TermSelect from "@/components/TermSelect";
import { latestOptionLabel, progressPeriodLabel } from "@/lib/term-choice";
import { useTermChoice } from "@/lib/use-term-choice";
import TextLabel from "@/components/ui/TextLabel";
import StudentProgressLookupTab from "@/components/training-progress/StudentProgressLookupTab";
import LinkedStudentProgress from "@/components/training-progress/LinkedStudentProgress";
import ForbiddenState from "@/components/ui/ForbiddenState";
import { useAuthStore } from "@/stores/authStore";
import { advisorPageTitle } from "@/lib/user-role";

/** The list for the chosen term; it waits until a term named in the address is known. */
function TermProgress() {
  const term = useTermChoice();
  const label = progressPeriodLabel(term.selected, term.options);
  const current = term.options.find(option => option.isCurrent);
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <TermSelect id="progress-term" label="Học kỳ" options={term.options} value={term.value} state={term.state}
          onChange={term.select} onRetry={term.retry} latestLabel={latestOptionLabel(term.value ? null : current, true)} />
        {label && <p className="text-xs font-medium text-slate-600">{label}</p>}
      </div>
      {term.ready ? <StudentProgressLookupTab term={term.selected} />
        : term.state === "loading" && <LoadingState variant="page" label="Đang tải danh sách học kỳ…" />}
      {term.ready && <LinkedStudentProgress academicTermId={term.selected?.id} />}
    </>
  );
}

export default function TrainingProgressPage() {
  const { user, can, status } = useAuthStore();

  const isClassAdvisor = user?.role === "CLASS_ADVISOR";
  const isFacultyBoard = user?.role === "FACULTY_BOARD";

  const scopeBadgeText = isClassAdvisor
    ? null
    : isFacultyBoard
    ? `Phạm vi: ${user?.facultyCode ? `Khoa ${user.facultyCode}` : "Phạm vi Khoa"}`
    : null;

  const pageTitle = isClassAdvisor
    ? advisorPageTitle("Tiến độ Đào tạo", user?.className)
    : isFacultyBoard
    ? "Theo dõi Tiến độ Đào tạo Khoa"
    : "Theo dõi Tiến độ Đào tạo";

  if (status !== "loading" && status !== "idle" && !can("progress.read")) {
    return <ForbiddenState />;
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 p-4 sm:p-6">
      {/* Clean page header without heavy boxing */}
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <TextLabel className="inline-flex items-center text-xs font-bold text-lime-800">
              Phân hệ Học vụ & Đào tạo
            </TextLabel>
            {scopeBadgeText && (
              <>
                <span className="text-xs text-slate-400">•</span>
                <TextLabel className="inline-flex items-center text-xs font-medium text-emerald-700">
                  {scopeBadgeText}
                </TextLabel>
              </>
            )}
          </div>
          <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            {pageTitle}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi sinh viên đang đi tới đâu trong chương trình đào tạo, đánh giá học phần đạt, nợ, học trước và chỉ tiêu tự chọn.
          </p>
        </div>
      </div>

      {/* Active Main View */}
      <Suspense fallback={<LoadingState variant="page" label="Đang tải tiến độ đào tạo…" />}>
        <TermProgress />
      </Suspense>
    </main>
  );
}


