"use client";

import Link from "next/link";
import TextLabel from "@/components/ui/TextLabel";
import { useState, useEffect, useCallback, useRef } from "react";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { advisorPageTitle } from "@/lib/user-role";
import { formatDate } from "@/lib/dates";
import { loadCatalogs } from "@/lib/catalog-load";
import { lockedClassName } from "@/lib/class-filter-options";
import { classLabel } from "@/lib/academic-labels";
import { useRouter } from "next/navigation";
import FilterBar from "@/components/ui/FilterBar";
import DataTable, { Column } from "@/components/ui/DataTable";
import WarningBadge, { type WarningLevel } from "@/components/WarningBadge";
import ForbiddenState from "@/components/ui/ForbiddenState";
import { useAuthStore } from "@/stores/authStore";
import { readStudentList, rememberStudentList, studentListParams, studentListQuery, studentRowView } from "@/lib/student-list-query";

interface StudentItem {
  id: string;
  studentId: string;
  studentCode: string;
  fullName: string;
  birthDate?: string;
  className?: string;
  classRoleId?: number;
  isInClass?: boolean;
  isSuspended?: boolean;
  warningLevel?: WarningLevel;
  cumulativeGpa4?: number | null;
}
export default function StudentsPage() {
  const router = useRouter();
  const { user, can, status } = useAuthStore();
  const canReadWarnings = can("academic_warning.read");

  const isClassAdvisor = user?.role === "CLASS_ADVISOR";
  const isFacultyBoard = user?.role === "FACULTY_BOARD";

  const pageTitle = isClassAdvisor
    ? advisorPageTitle("Hồ sơ Sinh viên", user?.className)
    : isFacultyBoard
    ? "Hồ sơ Sinh viên Khoa"
    : "Hồ sơ Sinh viên";

  const pageSubtitle = isClassAdvisor
    ? `Theo dõi thông tin và học vụ sinh viên lớp ${user?.className || "phụ trách"}`
    : isFacultyBoard
    ? "Tra cứu hồ sơ sinh viên toàn Khoa"
    : "Tra cứu hồ sơ, lớp sinh viên và bảng điểm theo dữ liệu của Trường";

  const scopeBadgeText = isClassAdvisor
    ? null
    : isFacultyBoard
    ? `Phạm vi: ${user?.facultyCode ? `Khoa ${user.facultyCode}` : "Phạm vi Khoa"}`
    : null;

  // Student list & pagination
  const [students, setStudents] = useState<StudentItem[]>([]);
  const [warningTermLabel, setWarningTermLabel] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const listRequest = useRef(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(20);

  // Filters
  const [search, setSearch] = useState("");
  const [filterClass, setFilterClass] = useState("all");
  const [filterGender, setFilterGender] = useState("all");
  const [filterInClass, setFilterInClass] = useState("all");
  const [filterWarning, setFilterWarning] = useState("all");

  // The address holds the page and filters: they are read once, then written back on every change.
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    queueMicrotask(() => {
      const saved = readStudentList(window.location.search);
      setPage(saved.page);
      setSearch(saved.search);
      setFilterClass(saved.filterClass);
      setFilterGender(saved.filterGender);
      setFilterInClass(saved.filterInClass);
      setFilterWarning(saved.filterWarning);
      setRestored(true);
    });
  }, []);
  useEffect(() => {
    if (!restored) return;
    const query = studentListQuery({ page, search, filterClass, filterGender, filterInClass, filterWarning });
    window.history.replaceState(null, "", `/students${query}`);
    rememberStudentList(query);
  }, [restored, page, search, filterClass, filterGender, filterInClass, filterWarning]);

  // Options
  const [classList, setClassList] = useState<ApiData[]>([]);

  const [catalogError, setCatalogError] = useState("");
  const [catalogRetry, setCatalogRetry] = useState(0);
  const lockedClass = lockedClassName(isClassAdvisor, classList, user?.className);

  // Load options
  useEffect(() => {
    void loadCatalogs({ classes: ["/api/v1/classes", "lớp"] }).then(({ data, message }) => {
      if (data.classes) setClassList(data.classes);
      setCatalogError(message);
    });
  }, [catalogRetry]);

  // Fetch student list
  const fetchStudents = useCallback(async (signal?: AbortSignal) => {
    const requestId = ++listRequest.current;
    const isCurrent = () => requestId === listRequest.current && !signal?.aborted;
    try {
      setLoading(true);
      setLoadError(null);
      const params = studentListParams({ search, filterClass, filterGender, filterInClass, filterWarning }, canReadWarnings);
      params.set("page", String(page));
      params.set("pageSize", String(pageSize));

      const res = await apiFetch(`/api/v1/students?${params.toString()}`, { signal });
      if (!res.ok) {
        throw new Error("Không tải được danh sách sinh viên. Vui lòng thử lại.");
      }
      if (res.ok) {
        const json = await res.json();
        if (!isCurrent()) return;
        const items = (json.items || []).map((s: ApiData) => ({
          id: s.id,
          studentId: s.studentId || s.studentCode || s.sStudentId || s.id,
          studentCode: s.studentCode || s.studentId || s.sStudentId || s.id,
          fullName: s.sFullName || s.fullName || `${s.sFirstName || ""} ${s.sLastName || ""}`.trim() || "Sinh viên",
          birthDate: s.birthDate ? formatDate(s.birthDate) : "",
          className: s.sClassStudentId || s.className || "Chưa xếp lớp",
          classRoleId: s.nClassRoleId ?? s.classRoleId ?? 0,
          isInClass: s.bIsInClass !== undefined ? s.bIsInClass : s.isInClass !== undefined ? s.isInClass : true,
          isSuspended: s.isSuspended === true,
          warningLevel: (s.warningLevel || "insufficient") as WarningLevel,
          cumulativeGpa4: s.cumulativeGpa4 ?? null,
        }));
        setStudents(items);
        setWarningTermLabel(json.warningTermLabel ?? null);
        setTotal(json.total ?? items.length);
      }
    } catch (err) {
      if (!isCurrent()) return;
      console.error("Fetch students error:", err);
      setStudents([]);
      setTotal(0);
      setLoadError(err instanceof Error ? err.message : "Không tải được danh sách sinh viên. Vui lòng thử lại.");
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [page, pageSize, search, filterClass, filterGender, filterInClass, filterWarning, canReadWarnings]);

  useEffect(() => {
    if (!restored) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => void fetchStudents(controller.signal), 200);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [restored, fetchStudents]);

  // Warning level and GPA come from one assessed term, so each heading names it.
  const termTitle = (name: string) => <>{name}{warningTermLabel && <span className="block normal-case tracking-normal text-slate-500">{warningTermLabel}</span>}</>;

  // Table Columns
  const columns: Column<StudentItem>[] = [
    {
      key: "student",
      title: "Sinh viên",
      render: (_, r) => (
        <div>
          <Link href={`/students/${r.id}`} onClick={(e) => e.stopPropagation()} className="block font-semibold text-slate-900 hover:underline">{r.fullName}</Link>
          <div className="mt-0.5 text-slate-500"><span className="font-mono">{r.studentCode}</span>{r.birthDate && ` · ${r.birthDate}`}</div>
          {r.classRoleId === 1 && <span className="mt-0.5 block font-medium text-blue-700">Lớp trưởng</span>}
        </div>
      ),
    },
    {
      key: "className",
      title: "Lớp",
      render: (_, r) => <span className="font-medium text-slate-800">{r.className}</span>,
    },
    {
      key: "isInClass",
      title: "Trạng thái",
      render: (_, r) => (
        <span className={`font-medium ${r.isInClass && !r.isSuspended ? "text-emerald-800" : "text-slate-500"}`}>{studentRowView(r).status}</span>
      ),
    },
    ...(canReadWarnings ? [{
      key: "warningLevel",
      title: termTitle("Mức cảnh báo"),
      render: (_: ApiData, r: StudentItem) => {
        const { followed } = studentRowView(r);
        return followed ? <span className="text-slate-500">{followed}</span> : <WarningBadge level={r.warningLevel || "insufficient"} />;
      },
    }, {
      key: "cumulativeGpa4",
      title: termTitle("GPA tích lũy"),
      render: (_: ApiData, r: StudentItem) => <span className="font-mono">{studentRowView(r).gpa}</span>,
    }] as Column<StudentItem>[] : []),
  ];

  if (status !== "loading" && status !== "idle" && !can("student.read")) {
    return <ForbiddenState />;
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 flex-wrap">
          <h1
            className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight"
            style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}
          >
            {pageTitle}
          </h1>
          {scopeBadgeText && (
            <TextLabel className="inline-flex items-center text-xs font-medium text-emerald-700">
              {scopeBadgeText}
            </TextLabel>
          )}
        </div>
        <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
          {pageSubtitle}
        </p>
        <p className="mt-0.5 text-xs text-slate-400">Dữ liệu lấy từ hệ thống của Trường, chỉ xem.</p>
      </div>

      {/* Filter Bar */}
      <FilterBar
        onReset={() => {
          setSearch("");
          setFilterClass("all");
          setFilterGender("all");
          setFilterInClass("all");
          setFilterWarning("all");
          setPage(1);
        }}
        actions={
          <span className="text-xs text-slate-500 font-medium">
            {loadError ? "Chưa tải được số lượng sinh viên" : loading && students.length === 0 ? "Đang tải số lượng sinh viên…" : <>Tổng cộng: <strong className="font-semibold text-slate-900">{total}</strong> sinh viên{filterInClass === "all" && " (gồm cả người đã rời lớp, nghỉ học)"}</>}
          </span>
        }
      >
        {/* Search */}
        <div className="relative min-w-[200px] flex-1">
          <svg
            className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="11" cy="11" r="8" />
            <line x1="21" y1="21" x2="16.65" y2="16.65" />
          </svg>
          <input aria-label="Tìm sinh viên"
            type="text"
            placeholder="Tìm theo MSSV hoặc họ tên..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full bg-white border border-slate-200 rounded-xl pl-8 pr-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
          />
        </div>

        {/* Filter Class */}
        {lockedClass ? (
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 flex items-center gap-1.5 shrink-0">
            <span className="text-slate-400">Lớp:</span>
            <span className="font-semibold text-slate-800">
              {lockedClass}
            </span>
          </div>
        ) : (
          <select aria-label="Lớp"
            value={filterClass}
            onChange={(e) => {
              setFilterClass(e.target.value);
              setPage(1);
            }}
            className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
          >
            <option value="all">Tất cả lớp</option>
            {classList.map((c) => (
              <option key={c.id} value={c.classId}>
                {classLabel(c.classId, c.className)}
              </option>
            ))}
          </select>
        )}

        {/* Filter Gender */}
        <select aria-label="Giới tính"
          value={filterGender}
          onChange={(e) => {
            setFilterGender(e.target.value);
            setPage(1);
          }}
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        >
          <option value="all">Tất cả giới tính</option>
          <option value="Nam">Nam</option>
          <option value="Nữ">Nữ</option>
        </select>

        {/* Filter InClass */}
        <select aria-label="Trạng thái trong lớp"
          value={filterInClass}
          onChange={(e) => {
            setFilterInClass(e.target.value);
            setPage(1);
          }}
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        >
          <option value="all">Tất cả trạng thái</option>
          <option value="true">Đang trong lớp</option>
          <option value="suspended">Đang nghỉ tạm thời</option>
          <option value="false">Đã rời lớp</option>
        </select>

        {/* Warning Level Filter */}
        {canReadWarnings && <select aria-label="Mức cảnh báo"
          value={filterWarning}
          onChange={(e) => {
            setFilterWarning(e.target.value);
            setPage(1);
          }}
          className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
        >
          <option value="all">Tất cả mức cảnh báo</option>
          <option value="red">Nguy cơ cao</option>
          <option value="yellow">Cần chú ý</option>
          <option value="green">Bình thường</option>
          <option value="insufficient">Chưa đủ dữ liệu</option>
        </select>}
      </FilterBar>

      {catalogError && (
        <div role="alert" className="flex items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <span>{catalogError}</span>
          <button type="button" onClick={() => { invalidateApiCache(); setCatalogRetry((value) => value + 1); }} className="shrink-0 rounded-lg border border-amber-200 bg-white px-3 py-2 font-semibold">
            Tải lại danh sách
          </button>
        </div>
      )}

      {/* Students Data Table */}
      {loadError ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700 flex items-center justify-between gap-4">
          <p>{loadError}</p>
          <button type="button" onClick={() => void fetchStudents()} className="shrink-0 rounded-lg border border-red-200 bg-white px-4 py-2 font-medium">
            Thử lại
          </button>
        </div>
      ) : <DataTable
        columns={columns}
        data={students}
        rowKey={(st) => st.id}
        loading={loading}
        cards
        onRowClick={(st) => router.push(`/students/${st.id}`)}
        pagination={{
          currentPage: page,
          pageSize,
          total,
          onChange: (p) => setPage(p),
        }}
      />}

    </div>
  );
}
