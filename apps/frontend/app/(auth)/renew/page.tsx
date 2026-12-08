"use client";

import { useEffect, useState } from "react";
import { safeNextPath } from "@/lib/safe-next-path";
import { refreshSession } from "@/lib/api-client";

export default function RenewSessionPage() {
  const [message, setMessage] = useState("Đang khôi phục phiên đăng nhập…");

  useEffect(() => {
    let cancelled = false;
    const next = safeNextPath(new URLSearchParams(window.location.search).get("next"));
    // Strict Mode mounts the effect twice in development. Share token rotation
    // with API retries and ignore the cleaned-up effect's navigation callback.
    void refreshSession()
      .then((success) => {
        if (cancelled) return;
        if (!success) throw new Error("SESSION_EXPIRED");
        window.location.replace(next);
      })
      .catch(() => {
        if (cancelled) return;
        setMessage("Phiên đăng nhập đã hết hạn. Đang chuyển đến trang đăng nhập…");
        window.location.replace(`/login?next=${encodeURIComponent(next)}`);
      });
    return () => { cancelled = true; };
  }, []);

  return (
    <main className="grid min-h-screen place-items-center bg-slate-50 px-6">
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 text-center shadow-sm" role="status">
        <div className="mx-auto mb-3 size-7 animate-spin rounded-full border-2 border-slate-200 border-t-emerald-600" aria-hidden="true" />
        <p className="text-sm font-medium text-slate-700">{message}</p>
      </div>
    </main>
  );
}
