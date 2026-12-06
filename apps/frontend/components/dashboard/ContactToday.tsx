"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useEffect, useState } from "react";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { canSeeContactToday, CONTACT_PENDING_LINK, CONTACT_PENDING_PATH, CONTACT_URGENT_LINK, CONTACT_URGENT_PATH, urgentEmptyText } from "@/lib/contact-today";
import type { SignalListResponse } from "@/lib/term-signals";
import { useAuthStore } from "@/stores/authStore";

type Counted = { total: number };

function useList<T>(path: string, wanted: boolean) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ attempt: number; data: T | null } | null>(null);
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    apiFetch(path, { signal: controller.signal })
      .then((response) => readApiJson<T>(response))
      .then((data) => { if (!controller.signal.aborted) setLoaded({ attempt, data }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ attempt, data: null }); });
    return () => controller.abort();
  }, [path, wanted, attempt]);
  const current = loaded?.attempt === attempt ? loaded : null;
  return { loading: !current, data: current?.data ?? null, retry: () => { invalidateApiCache(); setAttempt((value) => value + 1); } };
}

function Count({ label, total, loading, emptyText, href, onRetry }: {
  label: string; total: number | null; loading: boolean; emptyText: string; href: string; onRetry: () => void;
}) {
  if (loading) return <p role="status" className="py-1.5 text-xs text-slate-500">Đang tải {label}…</p>;
  if (total == null) return (
    <p role="alert" className="py-1.5 text-xs text-red-700">Chưa tải được {label}.
      <button type="button" onClick={onRetry} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
    </p>
  );
  if (total === 0) return <p className="py-1.5 text-xs text-slate-600">{emptyText}</p>;
  return (
    <Link href={href} className="inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-emerald-800 underline-offset-2 hover:underline">
      <span className="text-base font-bold tabular-nums">{total}</span> {label}<ArrowRight className="size-3.5" aria-hidden="true" />
    </Link>
  );
}

/** How many students wait to be contacted, with the way to each list. */
export default function ContactToday() {
  const user = useAuthStore((state) => state.user);
  const can = useAuthStore((state) => state.can);
  const wanted = canSeeContactToday(user, can);
  const cases = useList<Counted>(CONTACT_PENDING_PATH, wanted);
  const signals = useList<SignalListResponse>(CONTACT_URGENT_PATH, wanted);
  if (!wanted) return null;

  return (
    <section aria-label="Cần liên hệ" className="flex flex-wrap items-center gap-x-8 gap-y-1 rounded-2xl border border-slate-200 bg-white px-4 py-2.5">
      <div>
        <h2 className="text-sm font-bold text-slate-900">Cần liên hệ</h2>
        <p className="text-xs text-slate-500">Tính đến hiện tại, không theo bộ lọc</p>
      </div>
      <Count label="sinh viên chưa liên hệ" total={cases.data?.total ?? null} loading={cases.loading} onRetry={cases.retry}
        emptyText="Đã liên hệ hết sinh viên cần chú ý." href={CONTACT_PENDING_LINK} />
      <Count label="tín hiệu khẩn trong kỳ" total={signals.data?.total ?? null} loading={signals.loading} onRetry={signals.retry}
        emptyText={urgentEmptyText(signals.data)} href={CONTACT_URGENT_LINK} />
    </section>
  );
}
