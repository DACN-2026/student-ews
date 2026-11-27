"use client";

import LoadingState, { LoadingIndicator } from "@/components/ui/LoadingState";

import TableAction from "@/components/ui/TableAction";
import { CheckCheck, BookOpen, Eye, LockKeyhole, CircleCheck, Archive } from "lucide-react";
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

export default function AcademicsPage() {
  const { user, can, status } = useAuthStore();
  const isClassAdvisor = user?.role === "CLASS_ADVISOR";
  const isFacultyBoard = user?.role === "FACULTY_BOARD";

  const scopeBadgeText = isClassAdvisor
    ? "GVCN / CVHT • Chỉ xem"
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
  const [finalizingTermId, setFinalizingTermId] = useState<string | null>(null);
  const [programs, setPrograms] = useState<ApiData[]>([]);
  const [courses, setCourses] = useState<ApiData[]>([]);
  const [classes, setClasses] = useState<ApiData[]>([]);
  const [cohorts, setCohorts] = useState<ApiData[]>([]);
  const [plans, setPlans] = useState<ApiData[]>([]);

  // Search in tabs
  const [searchQuery, setSearchQuery] = useState("");

  // Router and Plan Detail & Editor State
  const router = useRouter();
  const [showPlanCoursesModal, setShowPlanCoursesModal] = useState(false);
  const [selectedPlanDetail, setSelectedPlanDetail] = useState<ApiData | null>(null);
  const [planCoursesLoading, setPlanCoursesLoading] = useState(false);
  const [planDetailError, setPlanDetailError] = useState("");
  const [viewedPlanId, setViewedPlanId] = useState("");
  // Only the latest request may fill a dialog.
  const planDetailRequest = useRef(0);
  const programCoursesRequest = useRef(0);

  const [showPlanEditorModal, setShowPlanEditorModal] = useState(false);
  const [planEditorForm, setPlanEditorForm] = useState({
    cohortId: "",
    trainingProgramId: "",
    academicYearId: "",
    academicTermId: "",
    curriculumSemesterNo: 1,
    requiredElectiveCredits: 0,
    isProgramFinal: false,
  });
  const [programCoursesForPlan, setProgramCoursesForPlan] = useState<ApiData[]>([]);
  const [selectedPlanCourses, setSelectedPlanCourses] = useState<
    Record<string, { requirementType: string; choiceGroupCode: string; isRegistrationRequired: boolean }>
  >({});
  const [planSubmitting, setPlanSubmitting] = useState(false);
  const [planCoursesState, setPlanCoursesState] = useState<{ status: "loading" | "ready" | "failed"; reason?: string; tickFirstSemester?: boolean }>({ status: "ready" });

  const loadedCatalogs = useRef(new Set<string>());
  const [loadFailures, setLoadFailures] = useState<LoadFailures>({});
  const [catalogRetry, setCatalogRetry] = useState(0);

  // Fetch only the active tab and options needed by an open form.
  useEffect(() => {
    const controller = new AbortController();
    const needed: string[] = [activeTab === "terms" ? "years" : activeTab];
    if (activeTab === "classes") needed.push("cohorts");
    if (activeTab === "plans") needed.push("years", "programs", "cohorts");
    if (showPlanEditorModal) needed.push("years", "programs", "cohorts");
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
  }, [activeTab, showPlanEditorModal, catalogRetry]);

  // Load terms only while their tab or the plan editor needs them.
  useEffect(() => {
    if (!selectedYearId || activeTab !== "terms" && !showPlanEditorModal) return;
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
  }, [selectedYearId, activeTab, showPlanEditorModal, catalogRetry]);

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

  const handleFinalizeTermGrades = async (term: ApiData) => {
    if (!selectedYearId || !term.id || term.isSummer || term.bIsSummer) return;
    const label = `${term.sTermCode || term.termCode} - ${term.sTermName || term.termName}`;
    if (!window.confirm(`Xác nhận đã chốt điểm ${label}? Hệ thống sẽ tự động chạy cảnh báo học tập cho toàn bộ phạm vi áp dụng.`)) return;
    try {
      setFinalizingTermId(String(term.id));
      const response = await apiFetch(`/api/v1/academic-years/${selectedYearId}/terms/${term.id}/finalize-grades`, {
        method: "POST",
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error?.message || "Không thể xác nhận chốt điểm học kỳ");
      const termsResponse = await apiFetch(`/api/v1/academic-years/${selectedYearId}/terms`);
      if (termsResponse.ok) {
        const json = await termsResponse.json();
        setTerms(json.items || json || []);
      }
      const evaluation = data?.evaluation;
      alert(evaluation?.failed
        ? `Đã chốt điểm. Đánh giá tự động còn ${evaluation.failed} phạm vi chưa thành công; bấm “Chạy lại an toàn” ở học kỳ này.`
        : `Đã chốt điểm và hoàn tất đánh giá tự động cho ${evaluation?.scopeCount || 0} nhóm sinh viên theo kế hoạch đào tạo.`);
    } catch (error) {
      alert(error instanceof Error ? error.message : "Không thể xác nhận chốt điểm học kỳ");
    } finally {
      setFinalizingTermId(null);
    }
  };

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

  // Courses of the program chosen in the plan form. Opening the form ticks the first semester.
  const loadPlanProgramCourses = async (programId: string, tickFirstSemester: boolean) => {
    const request = ++programCoursesRequest.current;
    setProgramCoursesForPlan([]);
    setSelectedPlanCourses({});
    setPlanCoursesState({ status: "loading" });
    try {
      const json = await readApiJson<ApiData>(await apiFetch(`/api/v1/training-programs/${programId}/courses?forPlan=true`));
      if (request !== programCoursesRequest.current) return;
      const items: ApiData[] = Array.isArray(json.items) ? json.items : Array.isArray(json) ? json : [];
      setProgramCoursesForPlan(items);
      if (tickFirstSemester) {
        const initSelected: Parameters<typeof setSelectedPlanCourses>[0] = {};
        items.forEach((c: ApiData) => {
          if (c.semesterNo === 1) {
            initSelected[c.courseId] = {
              requirementType: c.requirementType === "Tự Chọn" ? "elective" : "mandatory",
              choiceGroupCode: "",
              isRegistrationRequired: c.requirementType === "Bắt Buộc",
            };
          }
        });
        setSelectedPlanCourses(initSelected);
      }
      setPlanCoursesState({ status: "ready" });
    } catch (error) {
      if (request === programCoursesRequest.current) setPlanCoursesState({ status: "failed", tickFirstSemester, reason: error instanceof Error ? error.message : "Không thể tải học phần." });
    }
  };

  // Plan open editor
  const handleOpenPlanEditor = async () => {
    if (loading) return;
    const defaultCohort = cohorts[0]?.id || "";
    const defaultProgram = programs[0]?.id || "";
    const defaultYear = years[0]?.id || "";
    const defaultTerm = years[0]?.terms?.find((term: ApiData) => !term.isSummer)?.id || "";

    setPlanEditorForm({
      cohortId: defaultCohort,
      trainingProgramId: defaultProgram,
      academicYearId: defaultYear,
      academicTermId: defaultTerm,
      curriculumSemesterNo: 1,
      requiredElectiveCredits: 0,
      isProgramFinal: false,
    });
    setShowPlanEditorModal(true);

    if (defaultProgram) {
      await loadPlanProgramCourses(defaultProgram, true);
    } else {
      setProgramCoursesForPlan([]);
      setSelectedPlanCourses({});
      setPlanCoursesState({ status: "ready" });
    }
  };

  const handlePlanProgramChange = async (progId: string) => {
    setPlanEditorForm((prev) => ({ ...prev, trainingProgramId: progId }));
    await loadPlanProgramCourses(progId, false);
  };

  const handleTogglePlanCourse = (c: ApiData) => {
    setSelectedPlanCourses((prev) => {
      const next = { ...prev };
      if (next[c.courseId]) {
        delete next[c.courseId];
      } else {
        next[c.courseId] = {
          requirementType: c.requirementType === "Tự Chọn" ? "elective" : "mandatory",
          choiceGroupCode: "",
          isRegistrationRequired: c.requirementType === "Bắt Buộc",
        };
      }
      return next;
    });
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (planCoursesState.status !== "ready") return;
    if (!planEditorForm.cohortId || !planEditorForm.academicTermId) {
      alert("Vui lòng chọn Khóa và Học kỳ áp dụng!");
      return;
    }

    const courseIds = Object.entries(selectedPlanCourses).map(([courseId, cfg]) => {
      const orig = programCoursesForPlan.find((p) => p.courseId === courseId);
      return {
        courseId,
        courseCode: orig?.courseCode,
        courseName: orig?.courseName,
        credits: orig?.credits || 3,
        requirementType: cfg.requirementType,
        choiceGroupCode: cfg.choiceGroupCode || undefined,
        isRegistrationRequired: cfg.isRegistrationRequired,
      };
    });

    try {
      setPlanSubmitting(true);
      const res = await apiFetch("/api/v1/training-progress/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cohortId: planEditorForm.cohortId,
          trainingProgramId: planEditorForm.trainingProgramId,
          academicTermId: planEditorForm.academicTermId,
          curriculumSemesterNo: Number(planEditorForm.curriculumSemesterNo),
          requiredElectiveCredits: Number(planEditorForm.requiredElectiveCredits),
          isProgramFinal: planEditorForm.isProgramFinal,
          courseIds,
        }),
      });

      if (res.ok) {
        setShowPlanEditorModal(false);
        alert("Đã tạo kế hoạch đào tạo thành công!");
        const plRes = await apiFetch("/api/v1/training-progress/plans?includeArchived=true&pageSize=100");
        if (plRes.ok) {
          const plJson = await plRes.json();
          setPlans(Array.isArray(plJson.items) ? plJson.items : Array.isArray(plJson) ? plJson : []);
        }
      } else {
        const err = await res.json();
        alert(err.error?.message || "Lỗi khi tạo kế hoạch đào tạo");
      }
    } catch (err) {
      console.error(err);
      alert("Lỗi kết nối máy chủ");
    } finally {
      setPlanSubmitting(false);
    }
  };

  const handleLockPlan = async (planId: string) => {
    if (!confirm("Khóa kế hoạch đào tạo? Sau khi khóa, kế hoạch sẽ trở thành căn cứ tính toán tiến độ.")) return;
    try {
      const res = await apiFetch(`/api/v1/training-progress/plans/${planId}/lock`, { method: "POST" });
      if (res.ok) {
        alert("Đã khóa kế hoạch đào tạo thành công!");
        const plRes = await apiFetch("/api/v1/training-progress/plans?includeArchived=true&pageSize=100");
        if (plRes.ok) {
          const plJson = await plRes.json();
          setPlans(Array.isArray(plJson.items) ? plJson.items : Array.isArray(plJson) ? plJson : []);
        }
      } else {
        const err = await res.json();
        alert(err.error?.message || "Lỗi khi khóa kế hoạch");
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleActivatePlan = async (planId: string) => {
    try {
      const res = await apiFetch(`/api/v1/training-progress/plans/${planId}/activate`, { method: "POST" });
      if (res.ok) {
        alert("Đã kích hoạt kế hoạch hiện hành!");
        const plRes = await apiFetch("/api/v1/training-progress/plans?includeArchived=true&pageSize=100");
        if (plRes.ok) {
          const plJson = await plRes.json();
          setPlans(Array.isArray(plJson.items) ? plJson.items : Array.isArray(plJson) ? plJson : []);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleArchivePlan = async (planId: string) => {
    if (!confirm("Lưu trữ kế hoạch này?")) return;
    try {
      const res = await apiFetch(`/api/v1/training-progress/plans/${planId}/archive`, { method: "POST" });
      if (res.ok) {
        alert("Đã chuyển kế hoạch vào lưu trữ!");
        const plRes = await apiFetch("/api/v1/training-progress/plans?includeArchived=true&pageSize=100");
        if (plRes.ok) {
          const plJson = await plRes.json();
          setPlans(Array.isArray(plJson.items) ? plJson.items : Array.isArray(plJson) ? plJson : []);
        }
      }
    } catch (err) {
      console.error(err);
    }
  };

  if (status !== "loading" && status !== "idle" && !can(["academic_term.manage", "progress.read", "progress.plan.manage"])) {
    return <ForbiddenState />;
  }

  const listFailure = failureText(loadFailures, academicListsInView(activeTab, showPlanEditorModal));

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
              Quản trị Đào tạo & Khung Chương trình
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
          <p className="mt-0.5 text-xs text-slate-400">Dữ liệu lấy từ hệ thống của Trường, chỉ xem. Kế hoạch đào tạo và chốt điểm do hệ thống quản lý.</p>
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
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Trạng thái</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Năm hiện tại</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {years.map((y) => (
                      <tr key={y.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-bold font-mono text-slate-900 text-center table-cell-center">{y.sYearCode || y.yearCode}</td>
                        <td className="py-3.5 px-4 text-center table-cell-center">
                          <TextLabel className={`inline-flex items-center    text-xs font-semibold ${y.status === "open" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600"
                            }`}>
                            {y.status === "open" ? "Đang mở" : "Đã đóng"}
                          </TextLabel>
                        </td>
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
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Thứ tự</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Kỳ hè</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Hiện tại</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Trạng thái</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Chốt điểm</th>
                        <th scope="col" className="py-3 px-4 text-center table-cell-center">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {terms.length === 0 ? (
                        <tr>
                          <td colSpan={8} className="py-8 text-center text-slate-400">
                            {loadFailures.terms !== undefined ? "Chưa tải được học kỳ của năm này. Bấm \"Thử lại\" ở trên." : "Năm học này chưa có học kỳ nào được thiết lập."}
                          </td>
                        </tr>
                      ) : (
                        terms.map((t, index) => (
                          <Fragment key={t.id}>
                            {(index === 0 || Boolean(terms[index - 1]?.isSummer) !== Boolean(t.isSummer)) && (
                              <tr className={t.isSummer ? "bg-amber-50/70" : "bg-slate-50/70"}>
                                <td colSpan={8} className={`px-4 py-2 text-xs font-bold uppercase tracking-wider ${t.isSummer ? "text-amber-800" : "text-slate-500"}`}>
                                  {t.isSummer ? "Kỳ phụ" : "Học kỳ chính"}
                                </td>
                              </tr>
                            )}
                            <tr className="hover:bg-slate-50/70 transition-colors">
                              <td className="py-3.5 px-4 font-bold font-mono text-slate-900 text-center table-cell-center">{t.sTermCode || t.termCode}</td>
                              <td className="py-3.5 px-4 font-semibold text-slate-800 text-center table-cell-center">{t.sTermName || t.termName}</td>
                              <td className="py-3.5 px-4 text-slate-600 text-center table-cell-center">{t.sTermOrder || t.termOrder}</td>
                              <td className="py-3.5 px-4 text-center table-cell-center">
                                {t.bIsSummer || t.isSummer ? (
                                  <TextLabel className="text-xs font-bold text-amber-700">
                                    Học kỳ hè
                                  </TextLabel>
                                ) : (
                                  <span className="text-slate-400">Chính</span>
                                )}
                              </td>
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
                                <TextLabel className="inline-flex items-center text-xs font-semibold text-emerald-800">
                                  {t.status || "Đang mở"}
                                </TextLabel>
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
                              <td className="py-3.5 px-4 text-center table-cell-center">
                                {can("academic_term.manage") && !(t.isSummer || t.bIsSummer) && (
                                  <TableAction
                                    icon={CheckCheck}
                                    label={finalizingTermId === t.id ? "Đang xử lý..." : t.gradesFinalizedAt ? "Chạy lại an toàn" : "Xác nhận đã chốt điểm"}
                                    tone="emerald"
                                    disabled={finalizingTermId === t.id}
                                    onClick={() => void handleFinalizeTermGrades(t)}
                                    loading={finalizingTermId === t.id}
                                  />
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
                  <table className="w-full text-left text-xs">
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
                            <td className="py-3.5 px-4 font-mono font-bold text-emerald-600 text-center table-cell-center">
                              {formatCatalogCredits(c.creditValues)}
                            </td>
                            <td className="py-3.5 px-4 text-slate-600 text-center table-cell-center">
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
                <table className="w-full text-left text-xs">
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
                        <td className="py-3.5 px-4 text-slate-600 text-center table-cell-center">{p.majorName || "Công nghệ Thông tin"}</td>
                        <td className="py-3.5 px-4 text-slate-600 text-center table-cell-center">
                          {p.degreeLevel || "Đại học"} • {p.studyType || "Chính quy"}
                        </td>
                        <td className="py-3.5 px-4 font-mono font-bold text-blue-600 text-center table-cell-center">{p.courseCount || 42} học phần</td>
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
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Thời gian tạo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cohorts.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-center table-cell-center">{c.cohortCode}</td>
                        <td className="py-3.5 px-4 font-semibold text-slate-800 text-center table-cell-center">{c.cohortName}</td>
                        <td className="py-3.5 px-4 text-slate-400 text-center table-cell-center">
                          {c.createdAt ? new Date(c.createdAt).toLocaleDateString("vi-VN") : "—"}
                        </td>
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
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Mã lớp</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Tên lớp</th>
                      <th scope="col" className="py-3 px-4 text-center table-cell-center">Khóa trực thuộc</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {classes.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono font-bold text-slate-900 text-center table-cell-center">{c.classId}</td>
                        <td className="py-3.5 px-4 font-semibold text-slate-800 text-center table-cell-center">{c.className}</td>
                        <td className="py-3.5 px-4 text-center table-cell-center">
                          <TextLabel className="font-mono font-semibold text-slate-700">
                            {cohorts.find((co) => co.id === c.cohortId)?.cohortCode || (loadFailures.cohorts !== undefined ? "Chưa tải được" : "Chưa gán")}
                          </TextLabel>
                        </td>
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
                {can("progress.plan.manage") && (
                  <button
                    type="button"
                    onClick={handleOpenPlanEditor}
                    disabled={["years", "programs", "cohorts"].some((key) => loadFailures[key] !== undefined)}
                    className="disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--color-primary)] hover:bg-[var(--color-primary)]/90 text-white text-xs font-semibold rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <line x1="12" y1="5" x2="12" y2="19" />
                      <line x1="5" y1="12" x2="19" y2="12" />
                    </svg>
                    <span>Tạo Kế hoạch mới</span>
                  </button>
                )}
              </div>

              <div className="flex flex-col">
                {[
                  { key: 'locked', title: 'Đã khóa', data: plans.filter((p: ApiData) => p.status === 'locked') },
                  { key: 'draft', title: 'Bản nháp', data: plans.filter((p: ApiData) => p.status === 'draft') },
                  { key: 'archived', title: 'Lưu trữ', data: plans.filter((p: ApiData) => p.status === 'archived') }
                ].map(group => (
                  <div key={group.key} className="border-t border-slate-100 first:border-0">
                    <div className="px-4 py-2.5 bg-slate-50/50 flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700 uppercase tracking-wide">{group.title} ({group.data.length})</span>
                    </div>
                    {group.data.length === 0 ? (
                      <div className="py-6 text-center text-slate-400 text-xs">
                        Không có kế hoạch nào.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="bg-slate-50/30 border-y border-slate-100 text-slate-500 font-semibold uppercase text-xs">
                              <th scope="col" className="py-2.5 px-4 text-center table-cell-center">Khóa / CTĐT</th>
                              <th scope="col" className="py-2.5 px-4 text-center table-cell-center">Học kỳ / Năm học</th>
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
                                  <div>{pl.cohortCode || "Khóa"}</div>
                                  <div className="text-xs text-slate-400 font-mono">{pl.programCode || "CTĐT"}</div>
                                </td>
                                <td className="py-3 px-4 text-slate-700 font-medium text-center table-cell-center">
                                  <div>{pl.termCode || "HK01"}</div>
                                  <div className="text-xs text-slate-400">{pl.academicYearCode || ""}</div>
                                </td>
                                <td className="py-3 px-4 text-center font-mono font-bold text-slate-800 table-cell-center">
                                  HK {pl.curriculumSemesterNo}
                                </td>
                                <td className="py-3 px-4 text-center font-mono table-cell-center">
                                  v{pl.version || 1}
                                </td>
                                <td className="py-3 px-4 text-center table-cell-center">
                                  <div className="flex flex-wrap items-center gap-1.5 justify-center">
                                    <TextLabel
                                      className={`inline-flex items-center    text-xs font-bold ${pl.status === "locked"
                                        ? "bg-blue-50 text-blue-700  "
                                        : pl.status === "archived"
                                          ? "bg-slate-100 text-slate-600  "
                                          : "bg-amber-50 text-amber-700  "
                                        }`}
                                    >
                                      {pl.status === "locked" ? "Đã khóa" : pl.status === "archived" ? "Lưu trữ" : "Bản nháp"}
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
                                  {can("progress.plan.manage") && pl.status === "draft" && (
                                    <TableAction
                                      icon={LockKeyhole}
                                      label="Khóa kế hoạch để tính toán"
                                      tone="emerald"
                                      onClick={() => handleLockPlan(pl.id)}
                                    />
                                  )}
                                  {can("progress.plan.manage") && pl.status === "locked" && !pl.isCurrent && (
                                    <TableAction
                                      icon={CircleCheck}
                                      label="Kích hoạt làm kế hoạch hiện hành"
                                      tone="violet"
                                      onClick={() => handleActivatePlan(pl.id)}
                                    />
                                  )}
                                  {can("progress.plan.manage") && pl.status !== "archived" && (
                                    <TableAction
                                      icon={Archive}
                                      label="Lưu trữ kế hoạch"
                                      onClick={() => handleArchivePlan(pl.id)}
                                    />
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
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
                <span className="font-bold text-slate-800">HK {selectedPlanDetail.curriculumSemesterNo}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-xs uppercase font-bold">Phiên bản</span>
                <span className="font-mono font-bold text-slate-800">v{selectedPlanDetail.version}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-xs uppercase font-bold">Trạng thái</span>
                <span className="font-bold text-emerald-700">
                  {selectedPlanDetail.status === "locked" ? "Đã khóa" : selectedPlanDetail.status}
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
              <table className="w-full text-left text-xs">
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
                      <td className="py-2 px-3 text-center font-mono font-bold text-emerald-600 table-cell-center">
                        {c.credits} TC
                      </td>
                      <td className="py-2 px-3 text-center table-cell-center">
                        <TextLabel
                          className={`inline-flex items-center    text-xs font-bold ${c.requirementType === "mandatory"
                            ? "bg-blue-50 text-blue-700"
                            : "bg-amber-50 text-amber-700"
                            }`}
                        >
                          {c.requirementType === "mandatory" ? "Bắt buộc" : "Tự chọn"}
                        </TextLabel>
                      </td>
                      <td className="py-2 px-3 text-center table-cell-center">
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

      {/* Modal: Tạo Kế hoạch Đào tạo mới (PlanEditorModal) */}
      <Modal
        isOpen={showPlanEditorModal}
        busy={planSubmitting}
        onClose={() => setShowPlanEditorModal(false)}
        title="Tạo Kế hoạch Đào tạo mới (Học kỳ)"
        maxWidth="2xl"
      >
        <form onSubmit={handleSavePlan} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Khóa sinh viên <span className="text-red-500">*</span>
              </label>
              <select aria-label="Khóa sinh viên"
                required
                value={planEditorForm.cohortId}
                onChange={(e) => setPlanEditorForm({ ...planEditorForm, cohortId: e.target.value })}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800"
              >
                {cohorts.map((co) => (
                  <option key={co.id} value={co.id}>
                    {co.cohortCode} - {co.cohortName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Chương trình đào tạo <span className="text-red-500">*</span>
              </label>
              <select aria-label="Chương trình đào tạo"
                required
                value={planEditorForm.trainingProgramId}
                onChange={(e) => handlePlanProgramChange(e.target.value)}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800"
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.programCode} - {p.programName}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Học kỳ áp dụng <span className="text-red-500">*</span>
              </label>
              <select aria-label="Học kỳ áp dụng"
                required
                value={planEditorForm.academicTermId}
                onChange={(e) => setPlanEditorForm({ ...planEditorForm, academicTermId: e.target.value })}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs font-medium text-slate-800"
              >
                {terms.filter((t) => !t.isSummer).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.termCode} - {t.termName}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-slate-500">Kỳ hè không có milestone hoặc kế hoạch đào tạo riêng.</p>
              {loadFailures.terms !== undefined && (
                <p role="alert" className="mt-1 text-xs text-rose-700">
                  Chưa tải được học kỳ.
                  <button type="button" onClick={() => setCatalogRetry((value) => value + 1)} className="ml-1 cursor-pointer font-semibold underline">Thử lại</button>
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Học kỳ lộ trình (1 - 8) <span className="text-red-500">*</span>
              </label>
              <input aria-label="Học kỳ lộ trình"
                type="number"
                min={1}
                max={12}
                required
                value={planEditorForm.curriculumSemesterNo}
                onChange={(e) =>
                  setPlanEditorForm({ ...planEditorForm, curriculumSemesterNo: parseInt(e.target.value) || 1 })
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                TC tự chọn yêu cầu
              </label>
              <input aria-label="Tín chỉ tự chọn yêu cầu"
                type="number"
                min={0}
                max={30}
                value={planEditorForm.requiredElectiveCredits}
                onChange={(e) =>
                  setPlanEditorForm({ ...planEditorForm, requiredElectiveCredits: parseInt(e.target.value) || 0 })
                }
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-800"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="isFinal"
              checked={planEditorForm.isProgramFinal}
              onChange={(e) => setPlanEditorForm({ ...planEditorForm, isProgramFinal: e.target.checked })}
              className="rounded text-[var(--color-primary)]"
            />
            <label htmlFor="isFinal" className="text-xs font-semibold text-slate-700 cursor-pointer">
              Đánh dấu là Kế hoạch cuối cùng của CTĐT (Kế hoạch hoàn thành tốt nghiệp)
            </label>
          </div>

          {/* Course Pick list from Program */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Chọn học phần mở trong kế hoạch này ({Object.keys(selectedPlanCourses).length} đã chọn)
              </label>
              <span className="text-xs text-slate-400">
                Lấy từ CTĐT {programs.find((p) => p.id === planEditorForm.trainingProgramId)?.programCode}
              </span>
            </div>

            <div className="border border-slate-200 rounded-xl max-h-56 overflow-y-auto divide-y divide-slate-100">
              {planCoursesState.status === "loading" ? (
                <div className="p-4 text-center"><LoadingIndicator label="Đang tải học phần…" /></div>
              ) : planCoursesState.status === "failed" ? (
                <div role="alert" className="p-4 text-center text-xs text-rose-700">
                  Chưa tải được học phần của chương trình này. {planCoursesState.reason}
                  <button type="button" onClick={() => loadPlanProgramCourses(planEditorForm.trainingProgramId, Boolean(planCoursesState.tickFirstSemester))} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button>
                </div>
              ) : programCoursesForPlan.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  CTĐT chưa có học phần nào. Hãy thêm học phần vào CTĐT trước.
                </div>
              ) : (
                programCoursesForPlan.map((c) => {
                  const isChecked = Boolean(selectedPlanCourses[c.courseId]);
                  const cfg = selectedPlanCourses[c.courseId] || {
                    requirementType: c.requirementType === "Tự Chọn" ? "elective" : "mandatory",
                    choiceGroupCode: "",
                    isRegistrationRequired: c.requirementType === "Bắt Buộc",
                  };
                  return (
                    <div
                      key={c.id || c.courseId}
                      className={`p-2.5 flex items-center justify-between text-xs gap-2 ${isChecked ? "bg-emerald-50/40" : "hover:bg-slate-50"
                        }`}
                    >
                      <div className="flex items-center gap-2 flex-1">
                        <input aria-label={`Chọn học phần ${c.courseName}`}
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleTogglePlanCourse(c)}
                          className="rounded text-[var(--color-primary)]"
                        />
                        <div>
                          <span className="font-mono font-bold text-slate-900 mr-2">{c.courseCode}</span>
                          <span className="font-semibold text-slate-800">{c.courseName}</span>
                          <span className="text-emerald-700 font-mono font-bold ml-2">({c.credits} TC)</span>
                          {c.addedByRule && (
                            <span title="Chương trình đào tạo và kế hoạch giảng dạy yêu cầu; dữ liệu nguồn chưa ghi" className="ml-2 inline-block whitespace-nowrap rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-slate-600">Theo quy định</span>
                          )}
                        </div>
                      </div>

                      {isChecked && (
                        <div className="flex items-center gap-2">
                          <select aria-label="Loại yêu cầu của học phần"
                            value={cfg.requirementType}
                            onChange={(e) =>
                              setSelectedPlanCourses((prev) => ({
                                ...prev,
                                [c.courseId]: { ...cfg, requirementType: e.target.value },
                              }))
                            }
                            className="bg-white border border-slate-200 rounded px-2 py-1 text-xs"
                          >
                            <option value="mandatory">Bắt buộc</option>
                            <option value="elective">Tự chọn</option>
                          </select>

                          <input aria-label="Nhóm lựa chọn"
                            type="text"
                            placeholder="Nhóm chọn (VD: NHOM1)"
                            value={cfg.choiceGroupCode}
                            onChange={(e) =>
                              setSelectedPlanCourses((prev) => ({
                                ...prev,
                                [c.courseId]: { ...cfg, choiceGroupCode: e.target.value },
                              }))
                            }
                            className="w-28 bg-white border border-slate-200 rounded px-2 py-1 text-xs font-mono"
                          />
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setShowPlanEditorModal(false)}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={planSubmitting || planCoursesState.status !== "ready"}
              className="px-5 py-2 text-xs font-semibold text-white bg-[var(--color-primary)] hover:opacity-90 rounded-xl disabled:opacity-50"
            >
              {planSubmitting ? "Đang tạo..." : "Lưu Kế hoạch Đào tạo"}
            </button>
          </div>
        </form>
      </Modal>

    </div>
  );
}
