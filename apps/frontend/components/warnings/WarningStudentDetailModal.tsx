"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import Modal from "@/components/ui/Modal";
import LoadingState from "@/components/ui/LoadingState";

const StudentProgressDetail = dynamic(() => import("@/components/training-progress/StudentProgressDetail"), { loading: () => <LoadingState variant="detail" /> });
export type WarningStudentDetailTarget = { warningResultId?: string; periodLabel?: string };

export default function WarningStudentDetailModal({ target, student, onClose }: {
  target: WarningStudentDetailTarget;
  student: { id: string; fullName: string | null; studentCode: string | null; classCode: string | null; programCode: string | null };
  onClose: () => void;
}) {
  const [progressView, setProgressView] = useState<"assessment" | "current">("assessment");
  const viewClass = "rounded-lg border border-slate-300 px-3 py-2 font-semibold aria-pressed:bg-slate-900 aria-pressed:text-white focus-visible:outline-2 focus-visible:outline-lime-600";
  return <Modal isOpen onClose={onClose} maxWidth="6xl"
    title={`Tiến độ học tập • ${student.fullName || student.studentCode}`}
    description={<div className="flex flex-wrap gap-x-2 gap-y-1"><strong className="font-mono">{student.studentCode}</strong><span>• Lớp: {student.classCode || "—"}</span><span>• Chương trình đào tạo: {student.programCode || "—"}</span></div>}
    footer={<button type="button" onClick={onClose} className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-600">Đóng</button>}
  >
    <div className="space-y-4">
      {target.warningResultId && <div className="flex flex-wrap items-center gap-2 text-xs" aria-label="Mốc đối chiếu tiến độ"><button type="button" aria-pressed={progressView === "assessment"} onClick={() => setProgressView("assessment")} className={viewClass}>Kỳ cảnh báo{target.periodLabel ? `: ${target.periodLabel}` : ""}</button><button type="button" aria-pressed={progressView === "current"} onClick={() => setProgressView("current")} className={viewClass}>Tiến độ hiện tại</button></div>}
      <StudentProgressDetail key={`${student.id}:${progressView}:${target.warningResultId || ""}`} studentId={student.id} warningResultId={progressView === "assessment" ? target.warningResultId : undefined} showStudentHeader={false} />
    </div>
  </Modal>;
}
