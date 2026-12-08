"use client";

import { shortTerm } from "@/lib/term-choice";
import { useEffect, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { readApiJson } from "@/lib/api-data";
import { useAuthStore } from "@/stores/authStore";
import { type InterventionStatus, type WarningBusinessStatus } from "@/lib/intervention-workflow";
import { formatHistoryDate, type SupportEpisode, type WarningHistoryEvent } from "@/lib/warning-history";
import { visibleWarningReasons, warningCurriculumReviewCourses, warningPendingDebtCourses, warningPendingProgressCourses, warningRuleCode, warningSemesterHistory, WARNING_STATE_LABELS, type ProfileWarningReason, type ProfileWarningScan } from "@/lib/student-warning-view";
import { getHumanUnEvaluatedExplanation, humanRuleName } from "@/lib/warning-rule-details";
import { LoadingIndicator } from "@/components/ui/LoadingState";
import ContactButton from "./ContactButton";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import SupportLog from "./SupportLog";
import { supportLogEntries } from "@/lib/support-log";
import { canMarkContact } from "@/lib/warning-queue";
import WarningStudentDetailModal, { type WarningStudentDetailTarget } from "./WarningStudentDetailModal";
import { CaseReasons, TermSection } from "./WarningCaseReasons";
import { forecastLines, unsaidSignals, type StudentSignalsResponse } from "@/lib/term-signals";
import { profileTermLines, type StudentWarningSequenceView } from "@/lib/warning-sequence";
import { warningAssessmentGaps } from "@/lib/warning-assessment-gaps";
import { decimal } from "@/lib/format-number";

export type StudentInterventionCase = { caseId: string; interventionStatus: InterventionStatus; nextFollowUpAt: string | null; overdue?: boolean; latestWarningResultId?: string | null; latestBusinessStatus?: WarningBusinessStatus | null; assignedUserName?: string | null; readOnly?: boolean; contactedAt?: string | null; contactedByName?: string | null };
export type StudentWarningData = {
  presentationState: string; warningLevel: string; warningReasons: ProfileWarningReason[];
  warningInfo: { id: string; termGpa4: number | null; regulatoryCoverage?: string; ruleResults?: unknown } | null;
  warningHistory: ProfileWarningScan[]; interventionHistory: WarningHistoryEvent[]; interventionEpisodes?: SupportEpisode[];
  warningActions?: Array<{ id: string; actionType: string; status: string; note: string | null; actorName?: string; createdAt: string }>;
};
export type StudentInterventionDetail = { case: StudentInterventionCase; history: WarningHistoryEvent[] };
export type WarningWorkspaceStudent = { id: string; fullName: string; studentCode: string; classCode: string; programCode: string; isInClass?: boolean; isSuspended?: boolean; suspension?: { decisionNumber: string; fromYear: string; fromTerm: number } | null };
export type WarningWorkspaceDecision = { title?: string; id: string; decisionName?: string; decisionNumber?: string; signDate?: string; createdAt?: string; isAcademicWarning?: boolean };
type Props = {
  student: WarningWorkspaceStudent; warning: StudentWarningData | null; interventionCase: StudentInterventionCase | null;
  decisions: WarningWorkspaceDecision[];
  /** The profile could not fetch the result or the support case: neither is the same as having none. */
  warningFailed?: boolean; caseFailed?: boolean; onRetry?: () => void;
  /** The contact mark changed, so the lists that count it can be read again. */
  onContactChanged?: (next: { contactedAt: string | null; contactedByName: string | null }) => void;
};

/** One read about the student. A response for another student or an earlier attempt is not shown. */
function useRead<T>(url: string) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; data: T | null } | null>(null);
  const key = `${url}#${attempt}`;
  useEffect(() => {
    const controller = new AbortController();
    apiFetch(url, { signal: controller.signal })
      .then((response) => readApiJson<T>(response))
      .then((data) => { if (!controller.signal.aborted) setLoaded({ key, data }); })
      .catch(() => { if (!controller.signal.aborted) setLoaded({ key, data: null }); });
    return () => controller.abort();
  }, [url, key]);
  const current = loaded?.key === key ? loaded : null;
  return { data: current?.data ?? null, loading: !current, failed: Boolean(current && !current.data), retry: () => setAttempt((value) => value + 1) };
}

const RECORD = "group rounded-xl border border-slate-200 bg-white px-4 py-1";
const RECORD_SUMMARY = "flex min-h-9 cursor-pointer list-none flex-wrap items-center justify-between gap-2 text-sm font-semibold text-slate-800 max-md:min-h-11";
const LINK = "cursor-pointer text-xs font-semibold text-[var(--color-primary)] underline underline-offset-2 max-md:min-h-11";

/** A record kept at the foot of the tab, closed until asked for. */
function Record({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return <details className={RECORD}>
    <summary className={RECORD_SUMMARY}><span>{title}</span><span className="flex items-center gap-2 text-xs font-normal text-slate-500">{aside}<ChevronDown size={16} aria-hidden="true" className="group-open:rotate-180" /></span></summary>
    <div className="space-y-3 pb-3 pt-2">{children}</div>
  </details>;
}

function Group({ title, note, items }: { title: string; note: string; items: Array<{ key: string; text: ReactNode }> }) {
  if (!items.length) return null;
  return <div className="space-y-1 text-xs leading-5">
    <h4 className="font-semibold text-slate-800">{title} ({items.length})</h4>
    <p className="text-slate-500">{note}</p>
    <ul className="list-disc space-y-1 pl-5 text-slate-700">{items.map((item) => <li key={item.key}>{item.text}</li>)}</ul>
  </div>;
}

export default function StudentWarningWorkspace({ student, warning, interventionCase, decisions, warningFailed, caseFailed, onRetry, onContactChanged }: Props) {
  const { user, can } = useAuthStore();
  const [loadedDetail, setDetail] = useState<StudentInterventionDetail | null>(null);
  const [loadFailure, setLoadFailure] = useState<{ caseId: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [unsaved, setUnsaved] = useState(false);
  useUnsavedChanges(unsaved);
  const [sourceTarget, setSourceTarget] = useState<WarningStudentDetailTarget | null>(null);
  const studentPath = `/api/v1/academic-warnings/students/${encodeURIComponent(student.id)}`;
  const term = useRead<StudentSignalsResponse>(`${studentPath}/signals`);
  const chain = useRead<StudentWarningSequenceView>(`${studentPath}/sequence`);
  const caseId = interventionCase?.caseId;
  const detail = loadedDetail?.case.caseId === caseId ? loadedDetail : null;
  const loadError = loadFailure && loadFailure.caseId === caseId ? loadFailure.message : "";
  useEffect(() => {
    if (!caseId) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await apiFetch(`/api/v1/academic-warnings/interventions/${caseId}`, { signal: controller.signal });
        if (!response.ok) throw new Error(response.status === 403 ? "Bạn chưa có quyền xem hồ sơ can thiệp này." : "Chưa tải được hồ sơ can thiệp.");
        const data: StudentInterventionDetail = await response.json();
        if (!controller.signal.aborted) { setDetail(data); setLoadFailure(null); }
      } catch (error) { if (!controller.signal.aborted) setLoadFailure({ caseId, message: error instanceof Error ? error.message : "Chưa tải được hồ sơ can thiệp." }); }
    })();
    return () => controller.abort();
  }, [caseId, attempt]);

  const current = detail?.case || interventionCase;
  // A departed or paused student gets no new support, suggestions or reminders.
  const frozen = student.isInClass === false || Boolean(student.isSuspended);
  const history = warningSemesterHistory(warning?.warningHistory || []);
  const selected = history.find(item => item.id === warning?.warningInfo?.id);
  const termLabel = selected ? shortTerm(selected.termCode, selected.academicYear) : "";
  const caseAssessment = history.find(item => item.id === current?.latestWarningResultId);
  const historicalCase = Boolean(caseId && warning?.warningInfo?.id && current?.latestWarningResultId !== warning.warningInfo.id);
  const state = warning?.presentationState || "INSUFFICIENT_DATA";
  const reasons = visibleWarningReasons(warning?.warningReasons || []);
  const progressRelated = reasons.some(reason => /ACCUMULATED_DEBT|PROGRESS/.test(warningRuleCode(reason)));
  const academicDecisions = decisions.filter(item => item.isAcademicWarning);

  // Students who left their class are not followed in the term in progress.
  const watched = term.data?.watched === true;
  const signals = watched ? term.data!.signals : [];
  const termLines = profileTermLines(unsaidSignals(signals, reasons) ?? [], chain.data, frozen);
  const forecast = watched ? forecastLines(term.data!.forecast, signals) : [];
  const phone = term.data?.phone;
  const arrived = chain.data && !chain.data.sequence && chain.data.arrivedTermLabel
    ? `Chuyển trường đến từ ${chain.data.arrivedTermLabel}, từ đó chưa có học kỳ chính nào kết thúc.` : "";

  const gaps = warningAssessmentGaps(warning?.warningInfo?.ruleResults);
  const curriculumCourses = warningCurriculumReviewCourses(warning?.warningInfo?.ruleResults);
  const progressPending = warningPendingProgressCourses(warning?.warningInfo?.ruleResults);
  const debtPending = warningPendingDebtCourses(warning?.warningInfo?.ruleResults);
  const pendingCount = new Set([...progressPending, ...debtPending].map(course => course.courseCode)).size;
  const partial = warning?.warningInfo?.regulatoryCoverage === "PARTIAL";
  const insufficient = chain.data?.insufficientTermLabels ?? [];
  const gapSummary = [
    gaps.missingData.length ? `${gaps.missingData.length} chỉ số chưa hoàn tất đối chiếu` : "",
    gaps.verification.length ? `${gaps.verification.length} chỉ số cần xác minh` : "",
    curriculumCourses.length ? `${curriculumCourses.length} môn chờ xác nhận` : "",
    pendingCount ? `${pendingCount} môn chờ điểm` : "",
  ].filter(Boolean).join(" · ");

  const retryLink = <button type="button" onClick={onRetry} className="ml-2 cursor-pointer font-semibold underline underline-offset-2">Thử lại</button>;
  const termFailed = term.failed || chain.failed;
  const termSection = <>
    {term.loading && <LoadingIndicator label="Đang tải việc của kỳ này…" />}
    {termFailed && <p role="alert" className="text-xs text-red-700">Chưa tải được việc của kỳ này.<button type="button" onClick={() => { term.retry(); chain.retry(); }} className="ml-2 cursor-pointer font-semibold underline underline-offset-2 max-md:min-h-11">Thử lại</button></p>}
    <TermSection studentId={student.id} title={frozen ? "Chuỗi cảnh báo" : undefined} label={term.data?.term?.label} signals={termLines} notes={forecast}
      empty={watched && term.data?.term && !frozen && !termFailed ? "Chưa ghi nhận việc cần chú ý trong kỳ này." : undefined} />
  </>;
  if (warningFailed && !warning) return <div data-student-warning-workspace className="space-y-5">
    <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900">Chưa tải được kết quả cảnh báo và hỗ trợ của sinh viên.{retryLink}</p>
    {termSection}
  </div>;

  const contactable = canMarkContact(user?.role, can) && !frozen && !current?.readOnly && current?.interventionStatus !== "RESOLVED";
  // A student with nothing recorded gets the result alone; a paused or departed one keeps only a past contact.
  const needsContact = frozen ? Boolean(current?.contactedAt) : Boolean(caseId || caseFailed || reasons.length || signals.length || warning?.warningActions?.length);
  const supportLog = supportLogEntries(warning?.interventionHistory, detail?.history);
  const canRecord = Boolean(detail) && contactable && can(["academic_warning.action.create"]);
  const levelClass = student.isSuspended ? "text-slate-700" : state === "HIGH_RISK" || state === "VERIFY_REQUIRED" ? "text-red-600"
    : state === "MONITORING" ? "text-amber-700" : state === "INSUFFICIENT_DATA" ? "text-slate-600" : "text-emerald-700";

  return <div className="space-y-5" data-student-warning-workspace data-warning-result-id={warning?.warningInfo?.id} data-intervention-case-id={caseId}>
    {historicalCase && <p className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs leading-relaxed text-blue-800">{caseAssessment ? `Hồ sơ can thiệp đang xem gắn với ${shortTerm(caseAssessment.termCode, caseAssessment.academicYear)}. ` : "Hồ sơ can thiệp đang xem chưa liên kết với kết quả đánh giá mới nhất. "}Số liệu học vụ bên dưới là kết quả chính thức mới nhất, cùng nguồn với hồ sơ sinh viên. Các cập nhật can thiệp được lưu vào hồ sơ đang mở.</p>}
    {student.isInClass === false ? <p className="rounded-lg bg-slate-100 p-3 text-xs leading-5 text-slate-700">Đã rời lớp. Hồ sơ cảnh báo và hỗ trợ trước đây được giữ để tra cứu; không tiếp tục theo dõi hoặc tạo hỗ trợ mới.</p>
      : student.isSuspended ? <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs leading-6 text-slate-700">Hồ sơ được đóng băng từ {shortTerm(student.suspension?.fromTerm, student.suspension?.fromYear)} theo quyết định {student.suspension?.decisionNumber}. Sinh viên vẫn thuộc lớp. Các kết quả bên dưới là lịch sử trước kỳ nghỉ; dừng tính cảnh báo, nhắc việc và hỗ trợ mới đến khi quyết định tiếp nhận học lại có hiệu lực.</p>
      : null}

    <section aria-label="Mức và liên hệ" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <h2 className={`text-sm font-bold ${levelClass}`}>{student.isSuspended ? "Đang nghỉ học tạm thời · Cảnh báo lịch sử" : WARNING_STATE_LABELS[state]}</h2>
          {!warning?.warningInfo && <span className="text-xs text-slate-600">{arrived || "Chưa có kỳ đánh giá chính thức."}</span>}
        </div>
        {needsContact && <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {phone && <p className="text-xs leading-5 text-slate-600">Số điện thoại: <span className="font-mono font-semibold text-slate-800">{phone}</span></p>}
          {caseId ? <>
            {!detail && !loadError && <LoadingIndicator label="Đang tải hồ sơ…" />}
            {loadError && <p role="alert" className="text-xs text-amber-900">{loadError}<button type="button" onClick={() => { setLoadFailure(null); setAttempt(value => value + 1); }} className="ml-2 cursor-pointer font-semibold underline">Thử lại</button></p>}
            {detail && <ContactButton fit caseId={caseId} contact={{ contactedAt: current?.contactedAt ?? null, contactedByName: current?.contactedByName ?? null }} canMark={contactable} actorName={user?.fullName ?? ""}
              onChange={next => { setDetail(previous => previous ? { ...previous, case: { ...previous.case, ...next } } : previous); onContactChanged?.(next); }} />}
          </> : caseFailed ? <p role="alert" className="text-xs text-amber-900">Chưa tải được hồ sơ can thiệp.{retryLink}</p>
            : <p className="basis-full text-xs leading-5 text-slate-600">{reasons.length ? "Chưa có hồ sơ cần liên hệ. Cần kiểm tra kết quả cảnh báo."
              : signals.length ? "Chỉ có việc của kỳ đang học nên chưa đánh dấu đã liên hệ được." : "Chưa có hồ sơ cần liên hệ."}</p>}
        </div>}
      </div>
      {(canRecord || supportLog.length > 0) && <SupportLog key={caseId} caseId={caseId} entries={supportLog} canWrite={canRecord} onSaved={() => setAttempt(value => value + 1)} onDraft={setUnsaved} />}
    </section>

    {warning?.warningInfo && <div>
      <CaseReasons caseId={caseId} studentId={student.id} resultId={warning.warningInfo.id} termLabel={termLabel} reasons={reasons}
        title={frozen ? `Cảnh báo đã ghi nhận trước khi ${student.isInClass === false ? "rời lớp" : "tạm dừng"}` : undefined}
        empty={state === "INSUFFICIENT_DATA" ? "Chưa đủ dữ liệu để xác định nguyên nhân. Kiểm tra bảng điểm trước khi kết luận." : `Chưa ghi nhận tiêu chí cần cảnh báo${termLabel && ` trong kết quả ${termLabel}`}.`} />
      {progressRelated && <button type="button" aria-haspopup="dialog" onClick={() => setSourceTarget({ warningResultId: warning.warningInfo?.id, periodLabel: termLabel || undefined })} className={`mt-2 ${LINK}`}>Xem toàn bộ tiến độ học tập</button>}
    </div>}

    {termSection}

    <div className="space-y-3">
      {history.length > 0 && <Record title="Lịch sử đánh giá theo học kỳ" aside={`${history.length} học kỳ`}>
        <p className="text-xs text-slate-500">Mỗi học kỳ hiển thị kết quả chính thức gần nhất. Các lần tính lại cùng kỳ không được tính thành cảnh báo mới.</p>
        <ul className="divide-y divide-slate-100">{history.map(item => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"><span className="font-medium text-slate-800">{shortTerm(item.termCode, item.academicYear)}{item.id === warning?.warningInfo?.id && <span className="ml-2 text-xs text-slate-600">Kỳ xét gần nhất</span>}</span><span className="flex flex-wrap gap-x-4 gap-y-1"><span className="text-slate-500">GPA kỳ: <strong className="font-mono text-slate-800">{item.termGpa4 == null ? "—" : decimal(Number(item.termGpa4))}</strong></span><span className={item.businessStatus === "HIGH_RISK" || item.businessStatus === "VERIFY_REQUIRED" ? "text-red-700" : item.businessStatus === "MONITORING" ? "text-amber-700" : "text-slate-600"}>{WARNING_STATE_LABELS[item.businessStatus]}{item.reasonCount > 0 && ` · ${item.reasonCount} nguyên nhân`}</span></span></li>)}</ul>
      </Record>}
      {academicDecisions.length > 0 && <Record title="Quyết định học vụ" aside={`${academicDecisions.length} quyết định`}>
        {academicDecisions.map(item => <p key={item.id} className="text-xs leading-relaxed text-slate-700">{item.title || item.decisionName} · Số {item.decisionNumber || "—"}{(item.signDate || item.createdAt) && ` · ${formatHistoryDate((item.signDate || item.createdAt)!)}`}</p>)}
      </Record>}
      {(partial || gapSummary || insufficient.length > 0) && <Record title="Phần chưa đánh giá được" aside={gapSummary}>
        {partial && <p className="text-xs leading-5 text-slate-600">Một số tiêu chí chưa được đánh giá tại mốc này (như kỳ không đăng ký, đang chờ kết quả hoặc chưa có GPA để so sánh). Mức hiện tại chỉ phản ánh phần đã đánh giá.</p>}
        {insufficient.length > 0 && <p className="text-xs leading-5 text-slate-600">Chuỗi cảnh báo: {insufficient.join(", ")} chưa đủ căn cứ.</p>}
        <Group title="Thông tin cần xác minh trước khi kết luận" note="Đã có dữ liệu ghi nhận, nhưng cần xác minh kết quả thi hoặc phạm vi chương trình đào tạo. Chưa kết luận học vụ đối với phần này."
          items={gaps.verification.map(group => ({ key: group.key, text: <><strong>{humanRuleName(group.rules[0].ruleCode)}:</strong> {getHumanUnEvaluatedExplanation(group.rules[0])}</> }))} />
        <Group title="Chỉ tiêu chưa hoàn tất đối chiếu" note="Phần hệ thống chưa đối chiếu được trên dữ liệu Trường."
          items={gaps.missingData.map(group => ({ key: group.key, text: <><strong>{humanRuleName(group.rules[0].ruleCode)}:</strong> {getHumanUnEvaluatedExplanation(group.rules[0])}</> }))} />
        <Group title="Học phần chờ xác nhận được tính vào chương trình đào tạo" note="Cần giáo vụ xác nhận môn thuộc yêu cầu của sinh viên hoặc được phép thay thế trước khi tính vào tín chỉ còn nợ và tiến độ."
          items={curriculumCourses.map((course, index) => ({ key: `${course.courseCode}-${index}`, text: <><span className="font-mono">{course.courseCode}</span> · {course.courseName} · {course.credits} TC{course.academicYear && <> · {shortTerm(course.termCode, course.academicYear)}</>} · Danh mục: {course.catalogProgramCode} · {course.outcome === "pending" ? "Chờ điểm; chưa tính là học phần không đạt" : course.outcome === "passed" ? "Đã đạt; chờ xác nhận được tính vào chương trình" : course.outcome === "VT" ? "Vắng thi (VT); chờ xác nhận học phần tương ứng trong chương trình" : course.outcome === "failed" ? "Chưa đạt; chờ xác nhận đây là môn sinh viên phải hoàn thành" : "Chưa xác định kết quả"}</> }))} />
        <Group title="Tiến độ: học lại, cải thiện và chờ điểm" note="Lượt học đang chờ điểm chưa bổ sung tín chỉ và không tạo thêm một lần không đạt."
          items={progressPending.map(course => ({ key: course.courseCode, text: <><span className="font-mono">{course.courseCode}</span> · {course.courseName} · {course.credits} TC · {course.context === "IMPROVEMENT" ? "Đã có kết quả đạt; đang chờ điểm cải thiện" : course.context === "RETAKE" ? "Đã có kết quả không đạt; đang chờ kết quả học lại/bù môn" : "Đang chờ kết quả; chưa có kết quả đạt/không đạt trước đó được xác định"}</> }))} />
        <Group title="Nợ tín chỉ: học phần đang học hoặc chờ điểm" note="Không tự cộng lần học còn chờ điểm thành nợ F; nợ đã xác định chỉ hết khi có kết quả đạt hoặc thay thế hợp lệ."
          items={debtPending.map(course => ({ key: course.courseCode, text: <><span className="font-mono">{course.courseCode}</span> · {course.courseName} · {course.credits} TC · {course.previousOutcome === "PASSED" ? "Đã có kết quả đạt; đang chờ kết quả mới" : course.previousOutcome === "FAILED" ? "Còn nợ F; đang chờ kết quả mới" : "Chưa có kết quả đạt/F được xác định"}</> }))} />
      </Record>}
    </div>
    {sourceTarget && <WarningStudentDetailModal key={sourceTarget.warningResultId || "current"} target={sourceTarget} student={student} onClose={() => setSourceTarget(null)} />}
  </div>;
}
