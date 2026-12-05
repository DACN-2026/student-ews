"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "./api-client";
import { readApiJson } from "./api-data";
import type { StudentSignalsResponse } from "./term-signals";
import type { StudentWarningSequenceView } from "./warning-sequence";

type Loaded = { key: string; sequence: StudentWarningSequenceView | null; signals: StudentSignalsResponse | null };

/** The warning chain and the signals of the term: undefined while loading, null when not fetched. */
export function useStudentAttention(studentId: string, enabled: boolean) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>();
  const key = `${studentId}:${attempt}`;

  useEffect(() => {
    if (!enabled || !studentId) return;
    const controller = new AbortController();
    const read = <T,>(part: string) => apiFetch(`/api/v1/academic-warnings/students/${encodeURIComponent(studentId)}/${part}`, { signal: controller.signal })
      .then(response => readApiJson<T>(response)).catch(() => null);
    void Promise.all([read<StudentWarningSequenceView>("sequence"), read<StudentSignalsResponse>("signals")])
      .then(([sequence, signals]) => { if (!controller.signal.aborted) setLoaded({ key, sequence, signals }); });
    return () => controller.abort();
  }, [studentId, enabled, key]);

  // A response for another student or an earlier attempt is not shown.
  const current = loaded?.key === key ? loaded : null;
  return { sequence: current ? current.sequence : undefined, signals: current ? current.signals : undefined, retry: () => setAttempt(value => value + 1) };
}
