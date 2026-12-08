"use client";

import { useState, useEffect } from "react";
import Sidebar from "@/components/Sidebar";
import Header from "@/components/Header";
import Breadcrumb from "@/components/Breadcrumb";
import ToastContainer from "@/components/ui/Toast";
import { useAuthStore, type SessionPayload } from "@/stores/authStore";
import LoadingState from "@/components/ui/LoadingState";
import NetworkActivity from "@/components/ui/NetworkActivity";
import DataFreshness from "@/components/DataFreshness";
import { isAdvisorWithoutClass, NO_CLASS_NOTICE } from "@/lib/user-role";

export default function DashboardShell({
  children,
  initialSession,
}: {
  children: React.ReactNode;
  initialSession: SessionPayload;
}) {
  const { initializeSession, status, user } = useAuthStore();
  const [readySession, setReadySession] = useState<SessionPayload | null>(null);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setMobileOpen(false); };
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [mobileOpen]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      initializeSession(initialSession);
      setReadySession(initialSession);
    });
    return () => { active = false; };
  }, [initializeSession, initialSession]);

  return (
    <div className="flex h-screen bg-[var(--color-bg)] overflow-hidden relative">
      <a href="#noi-dung" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-lime-900 focus:shadow-lg focus:outline-2 focus:outline-lime-700">Bỏ qua tới nội dung chính</a>
      <ToastContainer />
      {/* Mobile Backdrop */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs z-30 md:hidden transition-opacity"
        />
      )}

      {/* Sidebar Container (Responsive) */}
      <div
        className={`fixed md:relative inset-y-0 left-0 z-40 md:z-20 transition-[transform,translate,visibility] duration-200 ease-in-out ${
          mobileOpen ? "translate-x-0" : "-translate-x-full invisible md:visible md:translate-x-0"
        }`}
      >
        <Sidebar
          collapsed={collapsed}
          onToggle={() => setCollapsed((v) => !v)}
          onCloseMobile={() => setMobileOpen(false)}
        />
      </div>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Top Header */}
        <Header onMenuToggle={() => setMobileOpen((v) => !v)} />

        {/* Breadcrumb Bar */}
        <div className="bg-[var(--color-surface)]/80 backdrop-blur-xs border-b border-[var(--color-border)] px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <Breadcrumb />
          <DataFreshness />
        </div>

        {/* Content Body */}
        <div className="relative min-h-0 flex-1">
          <NetworkActivity />
        <main id="noi-dung" tabIndex={-1} className="h-full overflow-y-auto bg-[var(--color-bg)] outline-none">
          {readySession !== initialSession || status === "idle" || status === "loading" ? <div className="mx-auto max-w-7xl p-4 sm:p-6"><LoadingState variant="page" label="Đang tải phiên làm việc…" /></div> : (
            <>
              {isAdvisorWithoutClass(user) && (
                <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
                  <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">{NO_CLASS_NOTICE}</p>
                </div>
              )}
              {children}
            </>
          )}
        </main>
        </div>
      </div>
    </div>
  );
}
