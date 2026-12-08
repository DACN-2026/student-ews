"use client";

import LoadingState from "@/components/ui/LoadingState";

import TableAction from "@/components/ui/TableAction";
import { BookOpen, Eye } from "lucide-react";
import TextLabel from "@/components/ui/TextLabel";
import { Fragment, useState, useEffect, useRef } from "react";
import { apiFetch } from "@/lib/api-client";
import { fetchAllApiItems, readApiJson } from "@/lib/api-data";
import { academicListsInView, failureText, recordLoad, type LoadFailures } from "@/lib/load-failures";
import { formatCatalogCredits, formatCourseHours } from "@/lib/course-requirement";
import { useRouter } from "next/navigation";
import Tabs, { TabItem } from "@/components/ui/Tabs";
import FilterBar from "@/components/ui/FilterBar";
import Modal from "@/components/ui/Modal";
import ForbiddenState from "@/components/ui/ForbiddenState";
import { useAuthStore } from "@/stores/authStore";
import { academicsTab, type AcademicsTab } from "@/lib/page-links";
import { classLabel, planStatusLabel } from "@/lib/academic-labels";
import { shortTerm } from "@/lib/term-choice";
import { studySemesterLabel } from "@/lib/study-semester";

export default function AcademicsPage() {
  const { user, can, status } = useAuthStore();
  const isClassAdvisor = user?.role === "CLASS_ADVISOR";
  const isFacultyBoard = user?.role === "FACULTY_BOARD";

  const scopeBadgeText = isClassAdvisor
    ? "Cố vấn học tập • Chỉ xem"
    : isFacultyBoard
    ? `Ban chủ nhiệm Khoa • ${user?.facultyCode ? `Khoa ${user.facultyCode}` : "Phạm vi Khoa"}`
    : null;
  const [activeTab, setActiveTab] = useState<AcademicsTab>("years");
  useEffect(() => {
    queueMicrotask(() => {
      const tab = academicsTab(window.location.search);
      if (tab) setActiveTab(tab);
    });
  }, []);
  const [loading, setLoading] = useState(true);

  // Data collections
  const [years, setYears] = useState<ApiData[]>([]);
  const [selectedYearId, setSelectedYearId] = useState<string>("");
  const [terms, setTerms] = useState<ApiData[]>([]);
  const [termsLoading, setTermsLoading] = useState(false);
  const [programs, setPrograms] = useState<ApiData[]>([]);
  const [courses, setCourses] = useState<ApiData[]>([]);
  const [classes, setClasses] = useState<ApiData[]>([]);
  const [cohorts, setCohorts] = useState<ApiData[]>([]);
  const [plans, setPlans] = useState<ApiData[]>([]);

  // Search in tabs
  const [searchQuery, setSearchQuery] = useState("");

  // Router and Plan Detail State
  const router = useRouter();
  const [showPlanCoursesModal, setShowPlanCoursesModal] = useState(false);
  const [selectedPlanDetail, setSelectedPlanDetail] = useState<ApiData | null>(null);
  const [planCoursesLoading, setPlanCoursesLoading] = useState(false);
  const [planDetailError, setPlanDetailError] = useState("");
  const [viewedPlanId, setViewedPlanId] = useState("");
  // Only the latest request may fill the dialog.
  const planDetailRequest = useRef(0);

  const loadedCatalogs = useRef(new Set<string>());
  const [loadFailures, setLoadFailures] = useState<LoadFailures>({});
  const [catalogRetry, setCatalogRetry] = useState(0);

  // Fetch only what the active tab shows.
  useEffect(() => {
    const controller = new AbortController();
    const needed: string[] = [activeTab === "terms" ? "years" : activeTab];
    if (activeTab === "classes") needed.push("cohorts");
    if (activeTab === "plans") needed.push("years", "programs", "cohorts");
    const missing = [...new Set(needed)].filter((key) => !loadedCatalogs.current.has(key));
    if (!missing.length) { setLoading(false); return; }
    setLoading(true);
    const endpoints: Record<string, string> = { years: "academic-years", programs: "training-programs", courses: "courses", classes: "classes", cohorts: "cohorts", plans: "training-progress/plans?includeArchived=true" };
    const setters: Record<string, (items: ApiData[]) => void> = { years: setYears, programs: setPrograms, courses: setCourses, classes: setClasses, cohorts: setCohorts, plans: setPlans };
    async function loadCatalog(key: string) {
      try {
        const items = await fetchAllApiItems<ApiData>(`/api/v1/${endpoints[key]}`, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setters[key](items);
        if (key === "years" && items.length) setSelectedYearId((current) => current || items[0].id);
        loadedCatalogs.current.add(key);
        setLoadFailures((failures) => recordLoad(failures, key));
      } catch (error) {
        if (!controller.signal.aborted) setLoadFailures((failures) => recordLoad(failures, key, error instanceof Error ? error.message : "Không thể tải danh mục."));
      }
    }
    void Promise.all(missing.map(loadCatalog)).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [activeTab, catalogRetry]);

  // Load terms only while their tab is open.
  useEffect(() => {
    if (!selectedYearId || activeTab !== "terms") return;
    const controller = new AbortController();
    async function loadTerms() {
      // The terms on screen may belong to the year chosen before.
      setTerms([]);
      setTermsLoading(true);
      try {
        const json = await readApiJson<ApiData>(await apiFetch(`/api/v1/academic-years/${selectedYearId}/terms`, { signal: controller.signal }));
        if (controller.signal.aborted) return;
        setTerms(json.items || json || []);
        setLoadFailures((failures) => recordLoad(failures, "terms"));
      } catch (error) {
        if (!controller.signal.aborted) setLoadFailures((failures) => recordLoad(failures, "terms", error instanceof Error ? error.message : "Không thể tải học kỳ."));
      } finally {
        if (!controller.signal.aborted) setTermsLoading(false);
      }
    }
    void loadTerms();
    return () => controller.abort();
  }, [selectedYearId, activeTab, catalogRetry]);

  // Tab definitions
  const tabs: TabItem[] = [
    { id: "years", label: "Năm học", badge: years.length || undefined },
    { id: "terms", label: "Học kỳ", badge: terms.length || undefined },
    { id: "courses", label: "Danh mục Học phần", badge: courses.length || undefined },
    { id: "programs", label: "Chương trình đào tạo", badge: programs.length || undefined },
    { id: "cohorts", label: "Khóa sinh viên", badge: cohorts.length || undefined },
    { id: "classes", label: "Lớp học", badge: classes.length || undefined },
    { id: "plans", label: "Kế hoạch đào tạo", badge: plans.length || undefined },
  ];

  // Plan view courses
  const handleViewPlanCourses = async (planId: string) => {
    const request = ++planDetailRequest.current;
    setViewedPlanId(planId);
    setSelectedPlanDetail(null);
    setPlanDetailError("");
    setPlanCoursesLoading(true);
    setShowPlanCoursesModal(true);
    try {
      const detail = await readApiJson<ApiData>(await apiFetch(`/api/v1/training-progress/plans/${planId}`));
      if (request === planDetailRequest.current) setSelectedPlanDetail(detail);
    } catch (error) {
      if (request === planDetailRequest.current) setPlanDetailError(error instanceof Error ? error.message : "Không thể tải chi tiết kế hoạch.");
    } finally {
      if (request === planDetailRequest.current) setPlanCoursesLoading(false);
    }
  };

  if (status !== "loading" && status !== "idle" && !can(["academic_term.manage", "progress.read", "progress.plan.manage"])) {
    return <ForbiddenState />;
  }

  const listFailure = failureText(loadFailures, academicListsInView(activeTab));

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
              Đào tạo &amp; Khung Chương trình
            </h1>
            {scopeBadgeText && (
              <TextLabel className="inline-flex items-center text-xs font-medium text-emerald-700">
                {scopeBadgeText}
              </TextLabel>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Cơ cấu năm học, học kỳ, khung CTĐT, học phần, khóa và lớp sinh viên
          </p>
          <p className="mt-0.5 text-xs text-slate-400">Dữ liệu lấy từ hệ thống của Trường, chỉ xem.</p>
        </div>

      </div>

      {listFailure && <div role="alert" className="text-sm text-rose-700">{listFailure} <button type="button" onClick={() => setCatalogRetry((value) => value + 1)} className="font-semibold underline">Thử lại</button></div>}
      {/* 7 Tabs Bar */}
      <Tabs tabs={tabs} activeTab={activeTab} onChange={(id) => setActiveTab(id as AcademicsTab)} />

      {/* Loading state */}
      {loading || activeTab === "terms" && termsLoading ? (
        <LoadingState label="Đang tải danh mục đào tạo…" />
      ) : loadFailures[activeTab === "terms" ? "years" : activeTab] !== undefined ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">Chưa tải được danh sách này. Bấm &quot;Thử lại&quot; ở trên.</p>
      ) : (
        <>
          {/* TAB 1: NĂM HỌC (Years) */}
          {activeTab === "years" && (
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                  Danh sách Năm học ({years.length})
                </h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-xs">
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Mã năm học</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Năm hiện tại</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {years.map((y) => (
                      <tr key={y.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-bold font-mono text-slate-900 text-center table-cell-center">{y.sYearCode || y.yearCode}</td>
                        <td className="py-3.5 px-4 text-center table-cell-center">
                          {y.isCurrent ? (
                            <TextLabel className="inline-flex items-center text-xs font-bold text-blue-700">
                              Đang dùng
                            </TextLabel>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: HỌC KỲ (Terms) */}
          {activeTab === "terms" && (
            <div className="space-y-4">
              <FilterBar
                actions={
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-slate-500 font-semibold">Chọn năm học:</span>
                    <select aria-label="Năm học"
                      value={selectedYearId}
                      onChange={(e) => setSelectedYearId(e.target.value)}
                      className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800"
                    >
                      {years.map((y) => (
                        <option key={y.id} value={y.id}>
                          {y.sYearCode || y.yearCode}
                        </option>
                      ))}
                    </select>
                  </div>
                }
              >
                <span className="text-xs font-bold text-slate-800">Học kỳ theo năm học được chọn</span>
              </FilterBar>

              <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-xs">
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Mã kỳ</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Tên học kỳ</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Hiện tại</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Chốt điểm</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {terms.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-8 text-center text-slate-400">
                            {loadFailures.terms !== undefined ? "Chưa tải được học kỳ của năm này. Bấm \"Thử lại\" ở trên." : "Năm học này chưa có học kỳ nào được thiết lập."}
                          </td>
                        </tr>
                      ) : (
                        terms.map((t, index) => (
                          <Fragment key={t.id}>
                            {(index === 0 || Boolean(terms[index - 1]?.isSummer) !== Boolean(t.isSummer)) && (
                              <tr className={t.isSummer ? "bg-amber-50/70" : "bg-slate-50/70"}>
                                <td colSpan={4} className={`px-4 py-2 text-xs font-bold uppercase tracking-wider ${t.isSummer ? "text-amber-800" : "text-slate-500"}`}>
                                  {t.isSummer ? "Kỳ phụ" : "Học kỳ chính"}
                                </td>
                              </tr>
                            )}
                            <tr className="hover:bg-slate-50/70 transition-colors">
                              <td className="py-3.5 px-4 font-bold font-mono text-slate-900 text-center table-cell-center">{t.sTermCode || t.termCode}</td>
                              <td className="py-3.5 px-4 font-semibold text-slate-800 text-center table-cell-center">{t.sTermName || t.termName}</td>
                              <td className="py-3.5 px-4 text-center table-cell-center">
                                {t.isCurrent ? (
                                  <TextLabel className="text-xs font-bold text-blue-700">
                                    Đang dùng
                                  </TextLabel>
                                ) : (
                                  <span className="text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-center table-cell-center">
                                {t.isSummer || t.bIsSummer ? (
                                  <span className="text-xs text-slate-400">Không áp dụng</span>
                                ) : t.gradesFinalizedAt ? (
                                  <span className="inline-flex flex-col text-xs font-semibold text-emerald-700 items-center">
                                    <span>Đã chốt điểm</span>
                                    <span className="font-normal text-slate-400">{new Date(t.gradesFinalizedAt).toLocaleString("vi-VN")}</span>
                                  </span>
                                ) : (
                                  <span className="text-xs text-amber-700">Chưa chốt</span>
                                )}
                              </td>
                            </tr>
                          </Fragment>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: HỌC PHẦN (Courses) */}
          {activeTab === "courses" && (
            <div className="space-y-4">
              <FilterBar
                onReset={() => setSearchQuery("")}
                actions={
                  <span className="text-xs text-slate-500 font-medium">
                    Tổng cộng: <strong className="font-semibold text-slate-900">{courses.length}</strong> học phần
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
              </FilterBar>

              <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="table-cards w-full text-left text-xs">
                    <thead>
                      <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-xs">
                        <th scope="col" className="py-3 px-4 text-left table-cell-left">Mã HP</th>
                        <th scope="col" className="py-3 px-4 text-left table-cell-left">Tên học phần</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Số tín chỉ</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Lý thuyết / Thực hành</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {courses
                        .filter((c) =>
                          !searchQuery ||
                          (c.sCourseId || c.courseCode || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
                          (c.sCourseName || c.courseName || "").toLowerCase().includes(searchQuery.toLowerCase())
                        )
                        .map((c) => (
                          <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-left table-cell-left">
                              {c.sCourseId || c.courseCode}
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-slate-800 text-left table-cell-left">
                              {c.sCourseName || c.courseName}
                            </td>
                            <td data-label="Số tín chỉ" className="py-3.5 px-4 font-mono font-bold text-emerald-600 text-center table-cell-center">
                              {formatCatalogCredits(c.creditValues)}
                            </td>
                            <td data-label="Lý thuyết / Thực hành" className="py-3.5 px-4 text-slate-600 text-center table-cell-center">
                              {formatCourseHours(c.theoryHours, c.practiceHours)}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: CHƯƠNG TRÌNH ĐÀO TẠO (Programs) */}
          {activeTab === "programs" && (
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                  Chương trình Đào tạo Đại học ({programs.length})
                </h3>
              </div>

              <div className="overflow-x-auto">
                <table className="table-cards w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-xs">
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Mã CTĐT</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Tên chương trình</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Ngành đào tạo</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Bậc / Hệ đào tạo</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Số học phần</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {programs.map((p) => (
                      <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-center table-cell-center">{p.programCode}</td>
                        <td className="py-3.5 px-4 font-semibold text-slate-800 text-center table-cell-center">{p.programName}</td>
                        <td data-label="Ngành đào tạo" className="py-3.5 px-4 text-slate-600 text-center table-cell-center">{p.majorName || "—"}</td>
                        <td data-label="Bậc / Hệ đào tạo" className="py-3.5 px-4 text-slate-600 text-center table-cell-center">
                          {[p.degreeLevel, p.studyType].filter(Boolean).join(" • ") || "—"}
                        </td>
                        <td data-label="Số học phần" className="py-3.5 px-4 font-mono font-bold text-blue-600 text-center table-cell-center">{p.courseCount ?? "—"} học phần</td>
                        <td className="py-3.5 px-4 text-center table-cell-center">
                          <TableAction
                            icon={BookOpen}
                            label="Xem khung môn"
                            tone="emerald"
                            onClick={() => router.push(`/academics/training-programs/${p.id}`)}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 5: KHÓA SINH VIÊN (Cohorts) */}
          {activeTab === "cohorts" && (
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                  Khóa Sinh viên ({cohorts.length})
                </h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-xs">
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Mã khóa</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Tên khóa</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cohorts.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-center table-cell-center">{c.cohortCode}</td>
                        <td className="py-3.5 px-4 font-semibold text-slate-800 text-center table-cell-center">{c.cohortName}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 6: LỚP HỌC (Classes) */}
          {activeTab === "classes" && (
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                  Danh sách Lớp sinh viên ({classes.length})
                </h3>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase text-xs">
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Lớp</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Khóa</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Sĩ số</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Cố vấn học tập</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classes.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-center table-cell-center">{classLabel(c.classId, c.className)}</td>
                        <td className="py-3.5 px-4 text-center table-cell-center">
                          <TextLabel className="font-mono font-semibold text-slate-700">
                            {cohorts.find((co) => co.id === c.cohortId)?.cohortCode || (loadFailures.cohorts !== undefined ? "Chưa tải được" : "Chưa gán")}
                          </TextLabel>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-slate-800 text-center table-cell-center">{c.studentCount ?? "—"}</td>
                        <td className="py-3.5 px-4 text-slate-800 text-center table-cell-center">{c.advisorName || "Chưa phân công"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 7: KẾ HOẠCH ĐÀO TẠO (Plans) */}
          {activeTab === "plans" && (
            <div className="bg-white border border-slate-200/90 rounded-2xl shadow-xs overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900" style={{ fontFamily: "Be Vietnam Pro, sans-serif" }}>
                    Kế hoạch Đào tạo theo Học kỳ ({plans.length})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Kế hoạch mở môn và chỉ tiêu tín chỉ để đối soát tiến độ sinh viên
                  </p>
                </div>
              </div>

              <div className="flex flex-col">
                {[
                  { key: 'locked', title: 'Đã khóa', data: plans.filter((p: ApiData) => p.status === 'locked') },
                  { key: 'draft', title: 'Bản nháp', data: plans.filter((p: ApiData) => p.status === 'draft') },
                  { key: 'archived', title: 'Lưu trữ', data: plans.filter((p: ApiData) => p.status === 'archived') }
                ].map(group => (
                  <details key={group.key} open={group.key !== "archived"} className="border-t border-slate-100 first:border-0">
                    <summary className="px-4 py-2.5 bg-slate-50/50 cursor-pointer text-xs font-bold text-slate-700 uppercase tracking-wide">
                      {group.title} ({group.data.length})
                    </summary>
                    {group.data.length === 0 ? (
                      <div className="py-6 text-center text-slate-400 text-xs">
                        Không có kế hoạch nào.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="table-cards w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50/30 border-y border-slate-100 text-slate-500 font-semibold uppercase text-xs">
                              <th scope="col" className="py-2.5 px-4 text-center table-cell-center">Khóa / CTĐT</th>
                              <th scope="col" className="py-2.5 px-4 text-center table-cell-center">Học kỳ</th>
                              <th scope="col" className="py-2.5 px-4 text-center table-cell-center">Lộ trình</th>
                              <th scope="col" className="py-2.5 px-4 text-center table-cell-center">Phiên bản</th>
                              <th scope="col" className="py-2.5 px-4 text-center table-cell-center">Trạng thái</th>
                              <th scope="col" className="py-2.5 px-4 text-center table-cell-center">Thao tác</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {[...group.data].sort((a, b) => {
                              const c1 = a.cohortCode || "";
                              const c2 = b.cohortCode || "";
                              if (c1 !== c2) return c2.localeCompare(c1);
                              const p1 = a.programCode || "";
                              const p2 = b.programCode || "";
                              if (p1 !== p2) return p1.localeCompare(p2);
                              return (a.curriculumSemesterNo || 0) - (b.curriculumSemesterNo || 0);
                            }).map((pl: ApiData) => (
                              <tr key={pl.id} className="hover:bg-slate-50/70 transition-colors">
                                <td className="py-3 px-4 font-bold text-slate-900 text-center table-cell-center">
                                  <div>{pl.cohortCode || "—"}</div>
                                  <div className="text-xs text-slate-400 font-mono">{pl.programCode || "—"}</div>
                                </td>
                                <td data-label="Học kỳ" className="py-3 px-4 text-slate-700 font-medium text-center table-cell-center">
                                  <div>{shortTerm(pl.termCode, pl.academicYearCode)}</div>
                                </td>
                                <td data-label="Lộ trình" className="py-3 px-4 text-center font-mono font-bold text-slate-800 table-cell-center">
                                  {studySemesterLabel(pl.curriculumSemesterNo)}
                                </td>
                                <td data-label="Phiên bản" className="py-3 px-4 text-center font-mono table-cell-center">
                                  v{pl.version || 1}
                                </td>
                                <td data-label="Trạng thái" className="py-3 px-4 text-center table-cell-center">
                                  <div className="flex flex-wrap items-center gap-1.5 justify-center">
                                    <TextLabel
                                      className={`inline-flex items-center    text-xs font-bold ${pl.status === "locked"
                                        ? "bg-blue-50 text-blue-700  "
                                        : pl.status === "archived"
                                          ? "bg-slate-100 text-slate-600  "
                                          : "bg-amber-50 text-amber-700  "
                                        }`}
                                    >
                                      {planStatusLabel(pl.status)}
                                    </TextLabel>
                                    {pl.isCurrent && (
                                      <TextLabel className="inline-flex items-center text-xs font-bold text-emerald-700">
                                        Hiện hành
                                      </TextLabel>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-4 text-center space-x-1 whitespace-nowrap table-cell-center">
                                  <TableAction
                                    icon={Eye}
                                    label="Xem chi tiết học phần kế hoạch"
                                    tone="blue"
                                    onClick={() => handleViewPlanCourses(pl.id)}
                                  />
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </details>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal: Xem Chi tiết Học phần trong Kế hoạch (PlanCoursesModal) */}
      <Modal
        isOpen={showPlanCoursesModal}
        onClose={() => setShowPlanCoursesModal(false)}
        title="Chi tiết Học phần Kế hoạch Đào tạo"
        maxWidth="2xl"
      >
        {planCoursesLoading ? (
          <LoadingState variant="detail" label="Đang tải học phần…" />
        ) : planDetailError ? (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
            Chưa tải được kế hoạch này. {planDetailError}
            <button type="button" onClick={() => handleViewPlanCourses(viewedPlanId)} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
          </div>
        ) : selectedPlanDetail ? (
          <div className="space-y-4">
            {/* Meta Context */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block text-xs uppercase font-bold">Khóa / CTĐT</span>
                <span className="font-bold text-slate-800">
                  {selectedPlanDetail.cohortCode} • {selectedPlanDetail.programCode}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-xs uppercase font-bold">Học kỳ lộ trình</span>
                <span className="font-bold text-slate-800">{studySemesterLabel(selectedPlanDetail.curriculumSemesterNo)}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-xs uppercase font-bold">Phiên bản</span>
                <span className="font-mono font-bold text-slate-800">v{selectedPlanDetail.version}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-xs uppercase font-bold">Trạng thái</span>
                <span className="font-bold text-emerald-700">
                  {planStatusLabel(selectedPlanDetail.status)}
                </span>
              </div>
            </div>

            {/* Stats */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="bg-slate-100/70 p-3 rounded-xl border border-slate-200/80">
                <div className="text-xs uppercase font-bold text-slate-400">Tổng học phần</div>
                <div className="text-lg font-bold font-mono text-slate-800">
                  {selectedPlanDetail.courses?.length || 0} HP
                </div>
              </div>
              <div className="bg-blue-50/70 p-3 rounded-xl border border-blue-200/80">
                <div className="text-xs uppercase font-bold text-blue-500">TC các học phần</div>
                <div className="text-lg font-bold font-mono text-blue-700">
                  {selectedPlanDetail.courses?.reduce((s: number, c: ApiData) => s + (c.credits || 0), 0) || 0} TC
                </div>
              </div>
              <div className="bg-emerald-50/70 p-3 rounded-xl border border-emerald-200/80">
                <div className="text-xs uppercase font-bold text-emerald-500">Bắt buộc</div>
                <div className="text-lg font-bold font-mono text-emerald-700">
                  {selectedPlanDetail.courses?.filter((c: ApiData) => c.requirementType === "mandatory").length || 0} HP
                </div>
              </div>
              <div className="bg-amber-50/70 p-3 rounded-xl border border-amber-200/80">
                <div className="text-xs uppercase font-bold text-amber-500">Tự chọn yêu cầu</div>
                <div className="text-lg font-bold font-mono text-amber-700">
                  &ge; {selectedPlanDetail.requiredElectiveCredits || 0} TC
                </div>
              </div>
            </div>

            {/* Courses Table */}
            <div className="border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
              <table className="table-cards w-full text-left text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold text-xs uppercase">
                    <th scope="col" className="py-2.5 px-3 text-left table-cell-left">Mã HP</th>
                    <th scope="col" className="py-2.5 px-3 text-left table-cell-left">Tên học phần</th>
                    <th scope="col" className="py-2.5 px-3 text-center table-cell-center">Số TC</th>
                    <th scope="col" className="py-2.5 px-3 text-center table-cell-center">Nhóm môn</th>
                    <th scope="col" className="py-2.5 px-3 text-center table-cell-center">Đăng ký</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedPlanDetail.courses?.map((c: ApiData) => (
                    <tr key={c.id || c.courseId} className="hover:bg-slate-50/60">
                      <td className="py-2 px-3 font-mono font-bold text-slate-800 text-left table-cell-left">{c.courseCode}</td>
                      <td className="py-2 px-3 font-medium text-slate-800 text-left table-cell-left">{c.courseName}</td>
                      <td data-label="Số TC" className="py-2 px-3 text-center font-mono font-bold text-emerald-600 table-cell-center">
                        {c.credits} TC
                      </td>
                      <td data-label="Nhóm môn" className="py-2 px-3 text-center table-cell-center">
                        <TextLabel
                          className={`inline-flex items-center    text-xs font-bold ${c.requirementType === "mandatory"
                            ? "bg-blue-50 text-blue-700"
                            : "bg-amber-50 text-amber-700"
                            }`}
                        >
                          {c.requirementType === "mandatory" ? "Bắt buộc" : "Tự chọn"}
                        </TextLabel>
                      </td>
                      <td data-label="Đăng ký" className="py-2 px-3 text-center table-cell-center">
                        {c.isRegistrationRequired ? (
                          <TextLabel className="text-xs font-bold text-blue-600">
                            Bắt buộc
                          </TextLabel>
                        ) : (
                          <span className="text-xs text-slate-500">{c.choiceGroupCode ? "Chọn trong nhóm" : "Tùy chọn"}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowPlanCoursesModal(false)}
                className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold rounded-xl"
              >
                Đóng
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

    </div>
  );
}
