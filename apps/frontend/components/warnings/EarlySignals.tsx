"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Eye } from "lucide-react";
import TableAction from "@/components/ui/TableAction";
import { downloadFile } from "@/lib/download-file";
import { useRouter } from "next/navigation";
import DataTable, { type Column } from "@/components/ui/DataTable";
import FilterBar from "@/components/ui/FilterBar";
import { apiFetch } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { loadCatalogs } from "@/lib/catalog-load";
import { classFilterOptions } from "@/lib/class-filter-options";
import {
  readSignalLevel, SIGNAL_FILTERS, SIGNAL_LEVEL_LABELS, SIGNAL_LEVEL_STYLES, signalColumnKeys, signalCount, signalFreshness,
  signalsExportPath, signalsPath, type SignalListResponse, type SignalRow,
} from "@/lib/term-signals";
import { useAuthStore } from "@/stores/authStore";

const NO_FILTERS = { level: "", code: "", classId: "", search: "" };
const CONTROL = "rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700";

/** Students with support signals in the term in progress, within the viewer's scope. */
export default function EarlySignals() {
  const role = useAuthStore((state) => state.user?.role);
  const can = useAuthStore((state) => state.can);
  const router = useRouter();
  // A link from another screen may ask for one level.
  const [filters, setFilters] = useState(() => ({ ...NO_FILTERS,
    level: typeof window === "undefined" ? "" : readSignalLevel(window.location.search) as string }));
  const [exporting, setExporting] = useState("");
  const [exportError, setExportError] = useState("");
  const [searchText, setSearchText] = useState("");
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; data: SignalListResponse | null } | null>(null);
  const [classes, setClasses] = useState<ApiData[]>([]);
  const [classError, setClassError] = useState("");
  const path = signalsPath({ ...filters, page });
  const key = `${path}#${attempt}`;

  useEffect(() => {
    void loadCatalogs({ classes: ["/api/v1/classes", "lớp"] }).then(({ data, message }) => {
      if (data.classes) setClasses(data.classes);
      setClassError(message);
    });
  }, [attempt]);

  useEffect(() => {
    if (filters.search === searchText) return;
    const timer = setTimeout(() => {
      setPage(1);
      setFilters((previous) => ({ ...previous, search: searchText }));
    }, 350);
    return () => clearTimeout(timer);
  }, [searchText, filters.search]);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch(path, { signal: controller.signal })
      .then((response) => readApiJson<SignalListResponse>(response))
      .then((data) => { if (!controller.signal.aborted) setLoaded({ key, data }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ key, data: null }); });
    return () => controller.abort();
  }, [path, key]);

  const loading = loaded?.key !== key;
  const failed = !loading && !loaded?.data;
  // The last list stays on screen, inert, while another one is on its way.
  const data = loaded?.data ?? null;
  const classOptions = classFilterOptions(classes);
  const showClasses = classOptions.length > 0 && !(role === "CLASS_ADVISOR" && classOptions.length <= 1);

  const change = (next: Partial<typeof NO_FILTERS>) => {
    setPage(1);
    setFilters((previous) => ({ ...previous, ...next }));
  };

  const exportList = async (format: "xlsx" | "pdf") => {
    setExporting(format);
    setExportError("");
    try {
      await downloadFile(signalsExportPath(filters, format), `Tin_hieu_can_chu_y.${format}`);
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Không thể xuất danh sách tín hiệu.");
    } finally {
      setExporting("");
    }
  };

  const everyColumn: Record<string, Column<SignalRow>> = {
    student: {
      key: "student", title: "Sinh viên", render: (_, row) => (
        <div>
          <Link href={`/students/${encodeURIComponent(row.studentId)}`} onClick={(event) => event.stopPropagation()} className="font-semibold text-slate-900 underline-offset-2 hover:underline">{row.fullName}</Link>
          <div className="font-mono text-slate-500">{row.studentCode}</div>
        </div>
      ),
    },
    class: { key: "classCode", title: "Lớp" },
    advisor: { key: "advisorName", title: "Cố vấn", render: (_, row) => row.advisorName || "Chưa phân công" },
    level: {
      key: "level", title: "Mức", render: (_, row) => (
        <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 font-semibold ${SIGNAL_LEVEL_STYLES[row.level]}`}>{SIGNAL_LEVEL_LABELS[row.level]}</span>
      ),
    },
    signals: {
      key: "signals", title: "Tín hiệu", align: "left", className: "min-w-[220px]", cardFull: true, render: (_, row) => (
        <ul className="space-y-0.5 text-left leading-5">
          {row.signals.map((signal) => <li key={signal.code}>{signal.text}</li>)}
        </ul>
      ),
    },
    phone: {
      key: "phone", title: "Số điện thoại", render: (_, row) => row.phone
        ? <a href={`tel:${row.phone}`} onClick={(event) => event.stopPropagation()} className="whitespace-nowrap font-mono underline-offset-2 hover:underline">{row.phone}</a>
        : "—",
    },
    actions: {
      key: "actions", title: "Thao tác", render: (_, row) => (
        <TableAction icon={Eye} label={`Xem hồ sơ ${row.fullName}`}
          onClick={(event) => { event.stopPropagation(); router.push(`/students/${encodeURIComponent(row.studentId)}`); }} />
      ),
    },
  };
  const columns = signalColumnKeys({ isAdvisor: role === "CLASS_ADVISOR", classCount: classOptions.length, canViewPhone: Boolean(data?.canViewPhone) })
    .map((name) => everyColumn[name]);

  return (
    <section aria-label="Tín hiệu sớm" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-600">
          {data && <>
            {data.term ? <>Học kỳ đang học: <strong className="text-slate-900">{data.term.label}</strong></> : "Chưa xác định được học kỳ đang học"}
            {" · "}{signalFreshness(data.dataUpdatedAt)}{!loading && ` · ${data.total} sinh viên theo bộ lọc`}
          </>}
        </p>
        {can("report.export") && (
          <div className="flex gap-2">
            {([["xlsx", "Xuất Excel"], ["pdf", "Xuất PDF"]] as const).map(([format, label]) => (
              <button key={format} type="button" disabled={Boolean(exporting) || loading || !data?.total} onClick={() => void exportList(format)}
                className="cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50">
                {exporting === format ? "Đang xuất…" : label}
              </button>
            ))}
          </div>
        )}
      </div>
      {exportError && <p role="alert" className="text-xs text-red-700">{exportError}</p>}
      <FilterBar onReset={() => { setSearchText(""); setPage(1); setFilters(NO_FILTERS); }}>
        <select aria-label="Mức" className={CONTROL} value={filters.level} onChange={(event) => change({ level: event.target.value })}>
          {/* With a kind chosen and no level, the list holds every level of that kind. */}
          <option value="">{filters.code ? "Mọi mức" : "Khẩn và cần chú ý"}</option>
          {Object.entries(SIGNAL_LEVEL_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          {!filters.code && <option value="ALL">Mọi mức</option>}
        </select>
        <select aria-label="Loại tín hiệu" className={`${CONTROL} max-w-full`} value={filters.code}
          onChange={(event) => change({ code: event.target.value, level: "" })}>
          <option value="">Mọi loại tín hiệu</option>
          {SIGNAL_FILTERS.map((filter) => (
            <option key={filter.value} value={filter.value}>{filter.label}{data ? ` (${signalCount(data.codeCounts, filter.value)})` : ""}</option>
          ))}
        </select>
        {showClasses && (
          <select aria-label="Lớp" className={CONTROL} value={filters.classId} onChange={(event) => change({ classId: event.target.value })}>
            <option value="">Tất cả lớp</option>
            {classOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        )}
        <input type="search" aria-label="Tìm sinh viên" placeholder="Tìm theo mã hoặc tên" className={`${CONTROL} min-w-[180px] flex-1`}
          value={searchText} onChange={(event) => setSearchText(event.target.value)} />
      </FilterBar>
      {classError && (
        <p role="alert" className="text-xs text-amber-800">
          {classError}
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
        </p>
      )}
      {failed ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          Chưa tải được tín hiệu.
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
        </div>
      ) : (
        <DataTable<SignalRow> columns={columns} data={data?.items ?? []} rowKey={(row) => row.studentId} loading={loading}
          emptyText="Không có tín hiệu theo bộ lọc này." cards
          pagination={data ? { currentPage: data.page, pageSize: data.pageSize, total: data.total, onChange: setPage } : undefined} />
      )}
    </section>
  );
}
