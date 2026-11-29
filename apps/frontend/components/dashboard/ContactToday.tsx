"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { canSeeContactToday, CONTACT_OVERDUE_LINK, CONTACT_OVERDUE_PATH, CONTACT_URGENT_LINK, CONTACT_URGENT_PATH, urgentEmptyText } from "@/lib/contact-today";
import { followUpText } from "@/lib/intervention-queue";
import { signalFreshness, type SignalListResponse } from "@/lib/term-signals";
import { useAuthStore } from "@/stores/authStore";

type OverdueCases = {
  total: number;
  items: Array<{ caseId: string; nextFollowUpAt: string | null; phone?: string; student: { fullName: string | null; studentCode: string | null; classCode: string | null } }>;
};

type Row = { key: string; href: string; name: string; detail: string; note: string; phone?: string };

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

function Column({ title, total, loading, rows, emptyText, allHref, allText, onRetry }: {
  title: string; total: number | null; loading: boolean; rows: Row[]; emptyText: string; allHref: string; allText: string; onRetry: () => void;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-xs font-bold text-slate-900">{title}{total != null && <span className="ml-1.5 font-mono text-slate-500">({total})</span>}</h3>
      {loading ? <p role="status" className="mt-3 text-xs text-slate-500">Đang tải…</p>
        : total == null ? (
          <p role="alert" className="mt-3 text-xs text-red-700">Chưa tải được danh sách này.
            <button type="button" onClick={onRetry} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
          </p>
        ) : rows.length === 0 ? <p className="mt-3 text-xs text-slate-500">{emptyText}</p>
          : <>
            <ul className="mt-2 divide-y divide-slate-100">
              {rows.map((row) => (
                <li key={row.key} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 py-2 text-xs leading-5">
                  <div className="min-w-0 flex-1 basis-[200px] break-words">
                    <Link href={row.href} className="font-semibold text-slate-900 underline-offset-2 hover:underline">{row.name}</Link>
                    <span className="ml-1.5 text-slate-500">{row.detail}</span>
                    <p className="text-slate-600">{row.note}</p>
                  </div>
                  {row.phone && <a href={`tel:${row.phone}`} className="shrink-0 font-mono font-semibold text-emerald-800 underline-offset-2 hover:underline">{row.phone}</a>}
                </li>
              ))}
            </ul>
            <Link href={allHref} className="mt-2 inline-block text-xs font-semibold text-emerald-800 underline-offset-2 hover:underline">{allText} ({total}) →</Link>
          </>}
    </div>
  );
}

/** What an advisor or the administrator should act on first, with the number to call where allowed. */
export default function ContactToday() {
  const user = useAuthStore((state) => state.user);
  const can = useAuthStore((state) => state.can);
  const wanted = canSeeContactToday(user, can);
  const cases = useList<OverdueCases>(CONTACT_OVERDUE_PATH, wanted);
  const signals = useList<SignalListResponse>(CONTACT_URGENT_PATH, wanted);
  if (!wanted) return null;

  return (
    <section aria-label="Cần liên hệ" className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-900">Cần liên hệ</h2>
        <p className="text-xs text-slate-500">Tính theo hiện tại, không theo bộ lọc bên dưới{signals.data ? ` · ${signalFreshness(signals.data.dataUpdatedAt)}` : ""}</p>
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Column title="Hồ sơ quá hạn theo dõi" total={cases.data?.total ?? null} loading={cases.loading} onRetry={cases.retry}
          emptyText="Không có hồ sơ quá hạn theo dõi." allHref={CONTACT_OVERDUE_LINK} allText="Xem tất cả hồ sơ quá hạn"
          rows={(cases.data?.items ?? []).map((item) => ({
            key: item.caseId, href: `/reports?tab=queue&caseId=${encodeURIComponent(item.caseId)}`,
            name: item.student.fullName || "Sinh viên",
            detail: [item.student.studentCode, item.student.classCode].filter(Boolean).join(" · "),
            note: followUpText(item.nextFollowUpAt) ?? "Đã quá hạn theo dõi", phone: item.phone,
          }))} />
        <Column title="Tín hiệu khẩn trong kỳ" total={signals.data?.total ?? null} loading={signals.loading} onRetry={signals.retry}
          emptyText={urgentEmptyText(signals.data)} allHref={CONTACT_URGENT_LINK} allText="Xem tất cả tín hiệu khẩn"
          rows={(signals.data?.items ?? []).map((item) => ({
            key: item.studentId, href: `/students/${encodeURIComponent(item.studentId)}`, name: item.fullName,
            detail: [item.studentCode, item.classCode].filter(Boolean).join(" · "),
            note: item.signals.find((signal) => signal.level === "URGENT")?.text ?? item.signals[0]?.text ?? "", phone: item.phone,
          }))} />
      </div>
    </section>
  );
}
