"use client";

import TableAction from "@/components/ui/TableAction";
import { UserRound } from "lucide-react";
import TextLabel from "@/components/ui/TextLabel";
import { useState, useEffect, useCallback, useRef } from "react";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { advisorPageTitle } from "@/lib/user-role";
import { formatDate, localDateStamp } from "@/lib/dates";
import { readApiJson } from "@/lib/api-data";
import { loadCatalogs } from "@/lib/catalog-load";
import { lockedClassName } from "@/lib/class-filter-options";
import { useRouter } from "next/navigation";
import FilterBar from "@/components/ui/FilterBar";
import DataTable, { Column } from "@/components/ui/DataTable";
import WarningBadge, { type WarningLevel } from "@/components/WarningBadge";
import ForbiddenState from "@/components/ui/ForbiddenState";
import { useAuthStore } from "@/stores/authStore";
import { readStudentList, rememberStudentList, studentListQuery } from "@/lib/student-list-query";

interface StudentItem {
  id: string;
  studentId: string;
  studentCode: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  birthDate?: string;
  gender?: string;
  classId?: string;
  className?: string;
  classRoleId?: number;
  cohortCode?: string;
  programCode?: string;
  studyProgramId?: string;
  isInClass?: boolean;
  isSuspended?: boolean;
  birthPlace?: string;
  permanentResidence?: string;
  warningLevel?: WarningLevel;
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
    : "Quản trị Hồ sơ Sinh viên";

  const pageSubtitle = isClassAdvisor
    ? `Theo dõi thông tin và học vụ sinh viên lớp ${user?.className || "phụ trách"}`
    : isFacultyBoard
    ? "Quản lý và tra cứu hồ sơ sinh viên toàn Khoa"
    : "Quản lý hồ sơ, lớp sinh viên, tra cứu bảng điểm và cập nhật thông tin nhân thân";

  const scopeBadgeText = isClassAdvisor
    ? null
    : isFacultyBoard
    ? `Phạm vi: ${user?.facultyCode ? `Khoa ${user.facultyCode}` : "Phạm vi Khoa"}`
    : null;

  // Student list & pagination
  const [students, setStudents] = useState<StudentItem[]>([]);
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
      const params = new URLSearchParams({
        page: page.toString(),
        pageSize: pageSize.toString(),
      });
      if (search.trim()) params.set("search", search.trim());
      if (filterClass !== "all") params.set("classStudentId", filterClass);
      if (filterGender !== "all") params.set("gender", filterGender);
      if (filterInClass !== "all") params.set("isInClass", filterInClass === "true" ? "true" : "false");
      if (canReadWarnings && filterWarning !== "all") params.set("warningLevel", filterWarning);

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
          firstName: s.sFirstName || s.firstName || "",
          lastName: s.sLastName || s.lastName || "",
          birthDate: s.birthDate ? formatDate(s.birthDate) : "",
          gender: s.sGender || s.gender || "Nam",
          classId: s.sClassStudentId || s.classId || "",
          className: s.sClassStudentId || s.className || "Chưa xếp lớp",
          classRoleId: s.nClassRoleId ?? s.classRoleId ?? 0,
          cohortCode: s.cohortCode || s.sCohortCode || "",
          programCode: s.studyProgramId || s.sStudyProgramId || "",
          studyProgramId: s.studyProgramId || s.sStudyProgramId || "",
          isInClass: s.bIsInClass !== undefined ? s.bIsInClass : s.isInClass !== undefined ? s.isInClass : true,
          isSuspended: s.isSuspended === true,
          birthPlace: s.birthPlace || s.sBirthPlace || "",
          permanentResidence: s.permanentResidence || s.sPermanentResidence || "",
          warningLevel: (s.warningLevel || "insufficient") as WarningLevel,
        }));
        setStudents(items);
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

  // Handle Export
  const handleExport = async () => {
    try {
      const params = new URLSearchParams({ format: "xlsx" });
      if (search.trim()) params.set("search", search.trim());
      if (filterClass !== "all") params.set("classStudentId", filterClass);
      if (filterGender !== "all") params.set("gender", filterGender);
      if (filterInClass !== "all") params.set("isInClass", filterInClass);
      if (canReadWarnings && filterWarning !== "all") params.set("warningLevel", filterWarning);
      const res = await apiFetch(`/api/v1/students/export?${params}`);
      if (!res.ok) await readApiJson(res);
      if (res.ok) {
        const blob = await res.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Danh_sach_sinh_vien_${localDateStamp(new Date())}.xlsx`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.URL.revokeObjectURL(url);
      }
    } catch (error) {
      alert(error instanceof Error ? error.message : "Lỗi khi xuất danh sách sinh viên");
    }
  };

  // Table Columns
  const columns: Column<StudentItem>[] = [
    {
      key: "studentCode",
      title: "Mã sinh viên",
      width: 140,
      render: (_, r) => (
        <span className="font-mono font-bold text-slate-900 hover:text-[var(--color-primary)] transition-colors">
          {r.studentCode}
        </span>
      ),
    },
    {
      key: "fullName",
      title: "Họ và tên",
      render: (_, r) => (
        <div>
          <div className="font-semibold text-slate-800">{r.fullName}</div>
          {r.classRoleId === 1 && (
            <span className="block text-xs font-medium text-blue-700 mt-0.5">
              Lớp trưởng
            </span>
          )}
        </div>
      ),
    },
    {
      key: "birthDate",
      title: "Ngày sinh",
      width: 120,
      render: (v) => <span className="text-slate-600">{v || "—"}</span>,
    },
    {
      key: "gender",
      title: "Giới tính",
      width: 100,
      render: (v) => (
        <span className="text-xs text-slate-700">
          {v || "—"}
        </span>
      ),
    },
    {
      key: "className",
      title: "Lớp",
      width: 130,
      render: (v) => (
        <span className="text-xs font-medium text-slate-800">
          {v || "Chưa xếp lớp"}
        </span>
      ),
    },
    {
      key: "isInClass",
      title: "Trạng thái",
      width: 120,
      render: (v, row) => (
        <span
          className={`text-xs font-medium ${v && !row.isSuspended ? "text-emerald-800" : "text-slate-500"}`}
        >
          {v ? row.isSuspended ? "Đang nghỉ tạm thời" : "Trong lớp" : "Đã rời lớp"}
        </span>
      ),
    },
    ...(canReadWarnings ? [{
      key: "warningLevel",
      title: "Mức cảnh báo",
      width: 140,
      render: (v: WarningLevel, row: StudentItem) => row.isInClass === false ? <span className="text-xs text-slate-500">Đã ngừng theo dõi</span> : row.isSuspended ? <span className="text-xs text-slate-500">Tạm dừng đánh giá</span> : <WarningBadge level={v || "insufficient"} />,
    } as Column<StudentItem>] : []),
    {
      key: "actions",
      title: "Thao tác",
      width: 180,
      align: "center",
      render: (_, r) => (
        <div className="flex items-center justify-center gap-1.5" onClick={(e) => e.stopPropagation()}>
          <TableAction
            icon={UserRound}
            label="Hồ sơ"
            tone="emerald"
            onClick={() => router.push(`/students/${r.id}`)}
          />
        </div>
      ),
    },
  ];

  if (status !== "loading" && status !== "idle" && !can("student.read")) {
    return <ForbiddenState />;
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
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

        <div className="flex items-center gap-2 flex-wrap">
          {can("student.export") && (
            <button
              type="button"
              onClick={handleExport}
              className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-xl transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>Xuất Excel (theo bộ lọc)</span>
            </button>
          )}

        </div>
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
                {c.classId} - {c.className}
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
          <option value="yellow">Cần lưu ý</option>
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
