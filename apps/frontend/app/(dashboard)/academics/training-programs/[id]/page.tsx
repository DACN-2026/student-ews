"use client";

import { planStatusLabel } from "@/lib/academic-labels";
import { shortTerm } from "@/lib/term-choice";
import LoadingState from "@/components/ui/LoadingState";

import TextLabel from "@/components/ui/TextLabel";
import { useState, useEffect, useMemo, useCallback, use } from "react";
import { fetchAllApiItems, readApiJson } from "@/lib/api-data";
import { apiFetch, invalidateApiCache } from "@/lib/api-client";
import { formatCourseHours, requirementKind, requirementLabel } from "@/lib/course-requirement";
import { useRouter } from "next/navigation";
import FilterBar from "@/components/ui/FilterBar";
import ForbiddenState from "@/components/ui/ForbiddenState";
import { useAuthStore } from "@/stores/authStore";

interface ProgramCourse {
  id: string;
  courseId: string;
  courseCode: string;
  courseName: string;
  credits: number;
  semesterNo: number;
  requirementType: "Bắt Buộc" | "Tự Chọn" | string;
  theoryHours?: number | null;
  practiceHours?: number | null;
  departmentCode?: string | null;
  facultyCode?: string | null;
  note?: string | null;
  yearCode?: string;
  termCode?: string;
  termName?: string;
  academicYearId?: string | null;
  academicTermId?: string | null;
}
interface TrainingProgramDetail {
  id: string;
  programCode: string;
  programName: string;
  majorName?: string;
  degreeLevel?: string;
  studyType?: string;
  status?: string;
  facultyCode?: string;
  facultyName?: string;
  courses: ProgramCourse[];
}

export default function TrainingProgramDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const router = useRouter();
  const { can, status } = useAuthStore();
  const resolvedParams = use(params);
  const programId = resolvedParams.id;

  const [program, setProgram] = useState<TrainingProgramDetail | null>(null);
  const [plans, setPlans] = useState<ApiData[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [activeTab, setActiveTab] = useState<"curriculum" | "plans">("curriculum");

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<string>("all");

  // Load Program Data
  const loadProgramData = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError("");
      const [programData, planItems] = await Promise.all([
        apiFetch(`/api/v1/training-programs/${programId}`).then(readApiJson<TrainingProgramDetail>),
        fetchAllApiItems<ApiData>(`/api/v1/training-progress/plans?trainingProgramId=${programId}&includeArchived=true`),
      ]);
      setProgram(programData); setPlans(planItems);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Không thể tải chương trình đào tạo. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  }, [programId]);

  useEffect(() => {
    const timeout = window.setTimeout(() => void loadProgramData(), 0);
    return () => window.clearTimeout(timeout);
  }, [loadProgramData]);

  // Filtered courses
  const allCourses = useMemo(() => program?.courses || [], [program?.courses]);
  const filteredCourses = useMemo(() => {
    return allCourses.filter((c) => {
      const matchQuery =
        !searchQuery ||
        c.courseCode.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.courseName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.departmentCode && c.departmentCode.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchType = filterType === "all" || requirementKind(c.requirementType) === filterType;

      return matchQuery && matchType;
    });
  }, [allCourses, searchQuery, filterType]);

  // Group by Year and Term
  const groupedCourses = useMemo(() => {
    const map = new Map<string, Map<string, ProgramCourse[]>>();

    filteredCourses.forEach((c) => {
      const year = c.yearCode || `Năm ${Math.ceil(c.semesterNo / 2)}`;
      const term = c.termName || `Học kỳ ${c.semesterNo}`;

      if (!map.has(year)) map.set(year, new Map());
      const termMap = map.get(year)!;
      if (!termMap.has(term)) termMap.set(term, []);
      termMap.get(term)!.push(c);
    });

    return Array.from(map.entries()).map(([year, termMap]) => ({
      year,
      terms: Array.from(termMap.entries()).map(([term, items]) => ({
        term,
        courses: items.sort((a, b) => a.semesterNo - b.semesterNo || a.courseCode.localeCompare(b.courseCode)),
      })),
    }));
  }, [filteredCourses]);

  // Statistics
  const totalCredits = allCourses.reduce((sum, c) => sum + (c.credits || 0), 0);
  const mandatoryCourses = allCourses.filter((c) => requirementKind(c.requirementType) === "mandatory");
  const electiveCourses = allCourses.filter((c) => requirementKind(c.requirementType) === "elective");
  const mandatoryCount = mandatoryCourses.length;
  const electiveCount = electiveCourses.length;
  const mandatoryCredits = mandatoryCourses.reduce((sum, c) => sum + (c.credits || 0), 0);
  const electiveCredits = electiveCourses.reduce((sum, c) => sum + (c.credits || 0), 0);

  if (loading) {
    return <div className="mx-auto max-w-7xl p-4 sm:p-6"><LoadingState variant="page" label="Đang tải khung chương trình đào tạo…" /></div>;
  }

  if (loadError) return <div role="alert" className="mx-auto max-w-3xl space-y-4 p-6"><p className="text-sm text-red-700">{loadError}</p><button type="button" onClick={() => void loadProgramData()} className="rounded-lg border px-4 py-2 text-sm hover:bg-slate-50">Thử lại</button></div>;

  if (!program) {
    return (
      <div className="p-12 text-center space-y-4">
        <p className="text-slate-500 text-sm">Không tìm thấy thông tin chương trình đào tạo.</p>
        <button
          onClick={() => router.push("/academics?tab=programs")}
          className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl transition-colors cursor-pointer"
        >
          ← Quay lại Đào tạo
        </button>
      </div>
    );
  }

  if (status !== "loading" && status !== "idle" && !can(["progress.read", "academic_term.manage"])) {
    return <ForbiddenState />;
  }

  return (
    <div className="p-6 space-y-6 max-w-7xl mx-auto">
      {/* Top Header & Breadcrumb */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            onClick={() => router.push("/academics?tab=programs")}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-primary)] transition-colors cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <polyline points="15 18 9 12 15 6" />
            </svg>
            <span>Quay lại Danh mục Đào tạo</span>
          </button>
          <div className="flex items-center gap-3">
            <h1
              className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight"
              style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}
            >
              {program.programName}
            </h1>
            <TextLabel className="font-mono text-xs font-bold text-emerald-700">
              {program.programCode}
            </TextLabel>
            <TextLabel className="text-xs font-semibold text-slate-600">
              {program.status === "archived" ? "Lưu trữ" : "Đang áp dụng"}
            </TextLabel>
          </div>
          <p className="text-xs text-slate-500">
            Khung chương trình chi tiết & phân bổ học phần theo lộ trình đào tạo
          </p>
          <p className="mt-0.5 text-xs text-slate-400">Dữ liệu lấy từ hệ thống của Trường, chỉ xem.</p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => { invalidateApiCache(); void loadProgramData(); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs cursor-pointer"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
            </svg>
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Program Metadata Card */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-5 shadow-xs grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Trình độ đào tạo</div>
          <div className="text-sm font-bold text-slate-800 mt-1">{program.degreeLevel || "—"}</div>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Chuyên ngành</div>
          <div className="text-sm font-bold text-slate-800 mt-1">{program.majorName || "—"}</div>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Hình thức đào tạo</div>
          <div className="text-sm font-bold text-slate-800 mt-1">{program.studyType || "—"}</div>
        </div>
        <div>
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Đơn vị quản lý</div>
          <div className="text-sm font-bold text-slate-800 mt-1">
            {program.facultyName || (program.facultyCode ? `Khoa ${program.facultyCode}` : "Khoa chuyên môn")}
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div role="tablist" className="flex items-center gap-2 border-b border-slate-200">
        <button
          role="tab"
          aria-selected={activeTab === "curriculum"}
          onClick={() => setActiveTab("curriculum")}
          className={`flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-all cursor-pointer ${activeTab === "curriculum"
            ? "border-[var(--color-primary)] text-[var(--color-primary)] bg-[var(--color-primary-light)]/40 rounded-t-xl"
            : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}
        >
          <span>Khung chương trình</span>
          <TextLabel className="text-xs font-bold text-slate-600">
            {allCourses.length}
          </TextLabel>
        </button>

        <button
          role="tab"
          aria-selected={activeTab === "plans"}
          onClick={() => setActiveTab("plans")}
          className={`flex items-center gap-2 px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-all cursor-pointer ${activeTab === "plans"
            ? "border-[var(--color-primary)] text-[var(--color-primary)] bg-[var(--color-primary-light)]/40 rounded-t-xl"
            : "border-transparent text-slate-500 hover:text-slate-900"
            }`}
          style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}
        >
          <span>Kế hoạch đào tạo áp dụng</span>
          <TextLabel className="text-xs font-bold text-slate-600">
            {plans.length}
          </TextLabel>
        </button>
      </div>

      {/* TAB 1: CURRICULUM */}
      {activeTab === "curriculum" && (
        <div className="space-y-6">
          {/* KPI Summary badges */}
          <div className="flex flex-wrap items-center gap-3">
            <TextLabel className="inline-flex items-center gap-2 text-slate-700 text-xs font-semibold">
              <span>Tổng học phần:</span>
              <strong className="font-mono text-slate-900">{allCourses.length} môn</strong>
            </TextLabel>
            <TextLabel className="inline-flex items-center gap-2 text-blue-700 text-xs font-semibold">
              <span>Tổng tín chỉ:</span>
              <strong className="font-mono text-blue-900">{totalCredits} TC</strong>
            </TextLabel>
            <TextLabel className="inline-flex items-center gap-2 text-emerald-700 text-xs font-semibold">
              <span>Bắt buộc:</span>
              <strong className="font-mono text-emerald-900">
                {mandatoryCount} HP ({mandatoryCredits} TC)
              </strong>
            </TextLabel>
            <TextLabel className="inline-flex items-center gap-2 text-amber-700 text-xs font-semibold">
              <span>Tự chọn:</span>
              <strong className="font-mono text-amber-900">
                {electiveCount} HP ({electiveCredits} TC)
              </strong>
            </TextLabel>
          </div>

          {/* Filter Bar */}
          <FilterBar
            onReset={() => {
              setSearchQuery("");
              setFilterType("all");
            }}
            actions={
              <span className="text-xs text-slate-500 font-medium">
                Hiển thị <strong className="text-slate-800 font-semibold">{filteredCourses.length}</strong> / {allCourses.length} học phần
              </span>
            }
          >
            <input aria-label="Tìm học phần"
              type="text"
              placeholder="Tìm theo mã hoặc tên học phần..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 placeholder:text-slate-400 min-w-[240px] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
            />

            <select aria-label="Loại học phần"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]"
            >
              <option value="all">Tất cả loại học phần</option>
              <option value="mandatory">Bắt buộc</option>
              <option value="elective">Tự chọn</option>
            </select>
          </FilterBar>

          {/* Grouped Tables by Year and Term */}
          {groupedCourses.length === 0 ? (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-12 text-center text-slate-400">
              <svg className="w-12 h-12 mx-auto text-slate-300 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
              </svg>
              <p className="text-xs font-medium">Chưa có học phần nào phù hợp với bộ lọc.</p>
            </div>
          ) : (
            <div className="space-y-8">
              {groupedCourses.map((group) => (
                <section key={group.year} className="space-y-4">
                  <div className="flex items-center justify-between pb-2 border-b border-slate-200/80">
                    <h2
                      className="text-base font-bold text-slate-900"
                      style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}
                    >
                      {group.year}
                    </h2>
                    <TextLabel className="text-xs font-semibold text-slate-600">
                      {group.terms.reduce((acc, t) => acc + t.courses.length, 0)} học phần
                    </TextLabel>
                  </div>

                  <div className="space-y-5">
                    {group.terms.map((termBlock) => {
                      const termCredits = termBlock.courses.reduce((sum, c) => sum + (c.credits || 0), 0);
                      return (
                        <div
                          key={termBlock.term}
                          className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden"
                        >
                          <div className="bg-slate-50/80 px-4 py-3 border-b border-slate-200/80 flex items-center justify-between">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-800 font-mono">
                                📌 {termBlock.term}
                              </span>
                              <span className="text-slate-400 text-xs">•</span>
                              <span className="text-xs text-slate-500 font-medium">
                                {termBlock.courses.length} học phần
                              </span>
                            </div>
                            <TextLabel className="text-xs font-bold font-mono text-emerald-700">
                              Tổng: {termCredits} tín chỉ
                            </TextLabel>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-slate-100 text-slate-500 font-semibold uppercase text-xs">
                                  <th scope="col" className="py-2.5 px-4 w-32 text-left table-cell-left">Mã HP</th>
                                  <th scope="col" className="py-2.5 px-4 text-left table-cell-left">Tên học phần</th>
                                  <th scope="col" className="py-2.5 px-4 w-20 text-center table-cell-center">HK thứ</th>
                                  <th scope="col" className="py-2.5 px-4 w-20 text-center table-cell-center">Số TC</th>
                                  <th scope="col" className="py-2.5 px-4 w-28 text-center table-cell-center">Loại</th>
                                  <th scope="col" className="py-2.5 px-4 w-28 text-center table-cell-center">LT / TH</th>
                                  <th scope="col" className="py-2.5 px-4 w-36 text-center table-cell-center">Bộ môn</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {termBlock.courses.map((course) => (
                                  <tr key={course.id} className="hover:bg-slate-50/70 transition-colors">
                                    <td className="py-3 px-4 font-mono font-bold text-slate-900 text-left table-cell-left">
                                      {course.courseCode}
                                    </td>
                                    <td className="py-3 px-4 text-left table-cell-left">
                                      <div className="font-semibold text-slate-800">{course.courseName}</div>
                                      {course.note && (
                                        <div className="text-xs text-slate-400 mt-0.5">{course.note}</div>
                                      )}
                                    </td>
                                    <td className="py-3 px-4 text-center font-mono font-semibold text-slate-700 table-cell-center">
                                      HK {course.semesterNo}
                                    </td>
                                    <td className="py-3 px-4 text-center font-mono font-bold text-emerald-600 table-cell-center">
                                      {course.credits} TC
                                    </td>
                                    <td className="py-3 px-4 text-center table-cell-center">
                                      <TextLabel
                                        className={`inline-flex items-center    text-xs font-bold ${requirementKind(course.requirementType) === "mandatory"
                                          ? "bg-blue-50 text-blue-700  "
                                          : "bg-amber-50 text-amber-700  "
                                          }`}
                                      >
                                        {requirementLabel(course.requirementType)}
                                      </TextLabel>
                                    </td>
                                    <td className="py-3 px-4 text-slate-600 font-mono text-center table-cell-center">
                                      {formatCourseHours(course.theoryHours, course.practiceHours)}
                                    </td>
                                    <td className="py-3 px-4 text-slate-600 text-center table-cell-center">
                                      {course.departmentCode || "—"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PLANS */}
      {activeTab === "plans" && (
        <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
          <div className="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                Kế hoạch Đào tạo áp dụng cho {program.programName} ({plans.length})
              </h3>
              <p className="text-xs text-slate-500">Các đợt mở học phần theo từng khóa sinh viên</p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-xs">
                  <th scope="col" className="py-3 px-4 text-center table-cell-center">Khóa áp dụng</th>
                  <th scope="col" className="py-3 px-4 text-center table-cell-center">Học kỳ</th>
                  <th scope="col" className="py-3 px-4 text-center table-cell-center">Lộ trình</th>
                  <th scope="col" className="py-3 px-4 text-center table-cell-center">Phiên bản</th>
                  <th scope="col" className="py-3 px-4 text-center table-cell-center">Trạng thái</th>
                  <th scope="col" className="py-3 px-4 text-center table-cell-center">TC Tự chọn yêu cầu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {plans.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Chưa có kế hoạch đào tạo nào được tạo riêng cho CTĐT này.
                    </td>
                  </tr>
                ) : (
                  [...plans].sort((a, b) => {
                    const c1 = a.cohortCode || "";
                    const c2 = b.cohortCode || "";
                    if (c1 !== c2) return c1.localeCompare(c2);
                    return (a.curriculumSemesterNo || 0) - (b.curriculumSemesterNo || 0);
                  }).map((pl) => (
                    <tr key={pl.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 font-bold text-slate-900 text-center table-cell-center">{pl.cohortCode || "—"}</td>
                      <td className="py-3.5 px-4 text-slate-700 text-center table-cell-center">{shortTerm(pl.termCode, pl.academicYearCode)}</td>
                      <td className="py-3.5 px-4 text-slate-600 font-medium text-center table-cell-center">HK {pl.curriculumSemesterNo}</td>
                      <td className="py-3.5 px-4 font-mono text-center table-cell-center">v{pl.version}</td>
                      <td className="py-3.5 px-4 text-center table-cell-center">
                        <TextLabel
                          className={`inline-flex items-center    text-xs font-semibold ${pl.status === "locked"
                            ? "bg-blue-100 text-blue-800"
                            : pl.status === "archived"
                              ? "bg-slate-100 text-slate-600"
                              : "bg-amber-100 text-amber-800"
                            }`}
                        >
                          {planStatusLabel(pl.status)}
                        </TextLabel>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-800 text-center table-cell-center">
                        {pl.requiredElectiveCredits} TC
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
}
