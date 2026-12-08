"use client";

import { useEffect, useState } from "react";
import TermTranscript from "@/components/students/TermTranscript";
import type { StudentTrainingProgressData } from "@/components/training-progress/types";
import LoadingState from "@/components/ui/LoadingState";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { studentProgressEndpoint } from "@/lib/student-progress-context";
import type { TermAttempt, TermSummary } from "@/lib/term-transcript";

type Loaded = { data: StudentTrainingProgressData; attempts: TermAttempt[] };

/** Every course attempt in the term it was taken; the progress data adds the course kinds. */
export default function TranscriptTab({ studentId, termSummaries, open, onOpenChange }: {
  studentId: string; termSummaries?: TermSummary[]; open?: Record<string, boolean>; onOpenChange?: (next: Record<string, boolean>) => void;
}) {
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [progress, grades] = await Promise.all([
          apiFetch(studentProgressEndpoint(studentId)),
          apiFetch(`/api/v1/students/${studentId}/grades?view=attempts`),
        ]);
        const [data, body] = await Promise.all([readApiJson<StudentTrainingProgressData>(progress), readApiJson<{ items: TermAttempt[] }>(grades)]);
        if (active) setLoaded({ data, attempts: body.items });
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Đã có lỗi xảy ra");
      }
    })();
    return () => { active = false; };
  }, [studentId, attempt]);

  const retry = () => { invalidateApiCache(); setError(""); setAttempt(value => value + 1); };

  if (error) return <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
    Chưa tải được bảng điểm. {error}
    <button type="button" onClick={retry} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
  </div>;
  if (!loaded) return <LoadingState variant="detail" label="Đang tải bảng điểm…" />;
  return <TermTranscript data={loaded.data} attempts={loaded.attempts} termSummaries={termSummaries} open={open} onOpenChange={onOpenChange} />;
}
