"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { DATA_UPDATED_EVENT, freshnessLabel, type SyncStatusSummary } from "@/lib/data-sync";
import { useAuthStore } from "@/stores/authStore";

/** When the School data was last updated, on every page. */
export default function DataFreshness() {
  const { status: session, can } = useAuthStore();
  const pathname = usePathname();
  const [state, setState] = useState<SyncStatusSummary | null>(null);
  const [revision, setRevision] = useState(0);
  const wasRunning = useRef(false);

  useEffect(() => {
    const reread = () => setRevision(value => value + 1);
    window.addEventListener(DATA_UPDATED_EVENT, reread);
    return () => window.removeEventListener(DATA_UPDATED_EVENT, reread);
  }, []);

  useEffect(() => {
    if (session !== "authenticated") return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function read() {
      try {
        const response = await apiFetch("/api/v1/sync/status", { cache: "no-store", signal: controller.signal });
        if (!response.ok) return;
        const next: SyncStatusSummary = await response.json();
        if (controller.signal.aborted) return;
        setState(next);
        // Pages read before the update ended must not be answered from memory afterwards.
        if (wasRunning.current && !next.running) invalidateApiCache();
        wasRunning.current = next.running;
        if (next.running) timer = setTimeout(read, 10_000);
      } catch { /* The line is informative only; the page itself reports connection errors. */ }
    }
    void read();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [session, pathname, revision]);

  if (!state) return null;
  const warn = state.recalculationPending;
  const text = state.running ? "Đang cập nhật dữ liệu…" : freshnessLabel(state.lastCompletedAt, state.recalculationPending);
  return <p className={`flex items-center gap-1.5 text-xs ${warn ? "font-medium text-amber-800" : "text-slate-500"}`} role="status">
    {state.running ? <RefreshCw size={13} aria-hidden="true" className="animate-spin" /> : warn ? <AlertTriangle size={13} aria-hidden="true" /> : null}
    <span>{text}</span>
    {can("data.sync") && <Link href="/settings" className="font-semibold text-lime-800 underline-offset-4 hover:underline">Cập nhật</Link>}
  </p>;
}
