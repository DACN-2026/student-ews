"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Info, Save } from "lucide-react";
import { apiFetch } from "@/lib/api-client";
import { useAuthStore } from "@/stores/authStore";
import { useUnsavedLock } from "@/lib/use-unsaved-lock";
import { UNSAVED_ALLOWED } from "@/lib/unsaved-lock";
import { outdatedNotice, recalculationAfterRetry, savedNotice, type WarningRecalculation } from "@/lib/warning-recalculation";
import ForbiddenState from "@/components/ui/ForbiddenState";
import LoadingState from "@/components/ui/LoadingState";
import WarningPolicyReference, { WarningRegulationDocument } from "./WarningPolicyReference";
import WarningNumberField from "./WarningNumberField";
import ConductSourceNotice from "./ConductSourceNotice";
import {
  conductSignalsAvailable, gpaAdvisoryExample, signalFields, signalGroups, signalDisplayValue, signalStoredValue,
  validateWarningConfiguration, warningNumber, warningConfigurationKey,
  type CreditField, type OptionalField, type WarningConfiguration, type WarningSettings,
} from "@/lib/early-warning-configuration";

const inputClass = "min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-800 transition-colors hover:border-slate-400 focus:border-lime-700 focus:outline-none focus:ring-2 focus:ring-lime-700/25 disabled:bg-slate-50";
const sectionClass = "rounded-xl border border-slate-200 bg-white";

export default function EarlyWarningSettingsPage() {
  const { can, status } = useAuthStore();
  const permitted = can("academic_warning.policy.manage");
  const [configuration, setConfiguration] = useState<WarningConfiguration | null>(null);
  const [savedConfiguration, setSavedConfiguration] = useState<WarningConfiguration | null>(null);
  const [error, setError] = useState("");
  const [conflict, setConflict] = useState(false);
  const [saved, setSaved] = useState<{ version: number; recalculation: WarningRecalculation } | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [outdated, setOutdated] = useState<{ id: string; label: string } | null>(null);
  const [attempt, setAttempt] = useState<WarningRecalculation>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [retry, setRetry] = useState(0);
  const [exampleYear, setExampleYear] = useState(1);

  useEffect(() => {
    if (!permitted || status !== "authenticated") return;
    const controller = new AbortController();
    void (async () => {
      await Promise.resolve();
      if (controller.signal.aborted) return;
      setLoading(true); setError(""); setConflict(false); setSaved(null);
      try {
        const response = await apiFetch("/api/v1/academic-warnings/policies/early-warning", { signal: controller.signal, cache: "no-store" });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error?.message || "Không thể tải cấu hình.");
        if (!controller.signal.aborted) {
          const { outdatedResults = null, ...loaded } = data;
          setConfiguration(loaded); setSavedConfiguration(loaded);
          setOutdated(outdatedResults); setAttempt(null);
        }
      } catch (failure) { if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Không thể tải cấu hình."); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    })();
    return () => controller.abort();
  }, [permitted, status, retry]);

  const errors = configuration ? validateWarningConfiguration(configuration) : {};
  const invalid = Object.keys(errors).length > 0;
  const dirty = Boolean(configuration && savedConfiguration && (
    warningConfigurationKey(configuration) !== warningConfigurationKey(savedConfiguration)
  ));
  useUnsavedLock(dirty, formRef);
  function edited() { setSaved(null); setError(""); }
  function setting(key: keyof WarningSettings, value: WarningSettings[keyof WarningSettings]) {
    if ((key === "conductScoreBelow" || key === "conductScoreDrop") && value !== null
      && configuration && !conductSignalsAvailable(configuration.settings)) return;
    setConfiguration(previous => previous ? { ...previous, settings: { ...previous.settings, [key]: value } } : previous);
    edited();
  }
  function discard() {
    setConfiguration(savedConfiguration);
    edited();
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!configuration || !permitted || saving || !dirty) return;
    if (invalid) { setError("Kiểm tra các ô được đánh dấu trước khi lưu."); return; }
    setSaving(true); setError(""); setSaved(null);
    const nextSettings = { ...configuration.settings };
    try {
      const response = await apiFetch("/api/v1/academic-warnings/policies/early-warning", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ basePolicyId: configuration.id, name: configuration.name.trim(), marginGpa4: configuration.marginGpa4, settings: nextSettings }),
      });
      const data = await response.json();
      if (!response.ok) { setConflict(response.status === 409); throw new Error(data.error?.message || "Không thể lưu cấu hình."); }
      const stored = { ...configuration, name: configuration.name.trim(), settings: nextSettings, id: data.id, version: data.version };
      setConfiguration(stored); setSavedConfiguration(stored); setConflict(false);
      setSaved({ version: data.version, recalculation: data.recalculation ?? null });
      // Saving recalculated the same term under the current rules.
      if (data.recalculation && !data.recalculation.error && data.recalculation.termId === outdated?.id) setOutdated(null);
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Không thể lưu cấu hình."); }
    finally { setSaving(false); }
  }

  async function recalculateTerm(previous: NonNullable<WarningRecalculation>) {
    try {
      const response = await apiFetch(`/api/v1/academic-warnings/terms/${previous.termId}/retry`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirmGradesFinalized: false }),
      });
      return recalculationAfterRetry(previous, { ok: response.ok, body: await response.json() });
    } catch (failure) {
      return recalculationAfterRetry(previous, { ok: false, body: { error: { message: failure instanceof Error ? failure.message : undefined } } });
    }
  }

  async function recalculateOutdated() {
    if (!outdated || retrying) return;
    setRetrying(true);
    setAttempt(await recalculateTerm({ termId: outdated.id, termLabel: outdated.label, scopeCount: 0, completed: 0, skipped: 0, failed: 0, error: null }));
    setRetrying(false);
  }

  async function retryRecalculation() {
    const previous = saved?.recalculation;
    if (!saved || !previous?.termId || retrying) return;
    setRetrying(true);
    const next = await recalculateTerm(previous);
    // Ignored when the thresholds were edited in the meantime.
    setSaved(current => current?.version === saved.version ? { version: saved.version, recalculation: next } : current);
    setRetrying(false);
  }

  if (status !== "loading" && status !== "idle" && !permitted) return <ForbiddenState title="Không có quyền cấu hình chính sách" description="Chức năng này dành cho người được cấp quyền quản lý chính sách cảnh báo học tập." />;
  if (loading) return <div className="mx-auto max-w-6xl p-4 sm:p-6"><LoadingState variant="page" label="Đang tải cấu hình cảnh báo học tập…" /></div>;

  function creditPair(title: string, description: string, monitoring: CreditField, high: CreditField, max: number) {
    if (!configuration) return null;
    const lower = configuration.settings[monitoring];
    const upper = configuration.settings[high];
    return <fieldset className="min-w-0 space-y-4 border-t border-slate-100 px-5 py-5 sm:px-6">
      <legend className="sr-only">{title}</legend>
      <div><h3 className="text-sm font-semibold text-slate-900">{title}</h3><p className="mt-1.5 text-xs leading-5 text-slate-600">{description}</p></div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <WarningNumberField id={monitoring} label="Cần chú ý từ" unit="tín chỉ" value={lower} min={1} max={max} onChange={value => setting(monitoring, value)} error={errors[monitoring]} />
        <WarningNumberField id={high} label="Nguy cơ cao từ" unit="tín chỉ" value={upper} min={1} max={max} onChange={value => setting(high, value)} error={errors[high]} />
      </div>
      {!errors[monitoring] && !errors[high] && <p className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-slate-50 px-3 py-2.5 text-xs leading-5" aria-live="polite">
        <span className="font-medium text-amber-800">Cần chú ý: {warningNumber(lower)} đến dưới {warningNumber(upper)} TC</span>
        <span className="font-medium text-red-700">Nguy cơ cao: từ {warningNumber(upper)} TC</span>
      </p>}
      {monitoring === "progressMonitoringFrom" && <p className="text-xs leading-5 text-slate-500">Học phần bắt buộc của các học kỳ đã qua mà chưa hoàn thành vẫn cần chú ý. Nếu số tín chỉ bắt buộc còn thiếu đạt ngưỡng nguy cơ cao, hệ thống ưu tiên mức nguy cơ cao kể cả khi tổng tín chỉ không thiếu.</p>}
    </fieldset>;
  }

  const selectedYear = configuration?.regulatory.cumulativeGpaByYear.find(year => year.yearLevel === exampleYear)
    || configuration?.regulatory.cumulativeGpaByYear[0];
  const enabledSignals = configuration ? (Object.keys(signalFields) as OptionalField[]).filter(key => configuration.settings[key] !== null).length : 0;
  const conductAvailable = configuration ? conductSignalsAvailable(configuration.settings) : false;
  const notice = saved ? savedNotice(saved.version, saved.recalculation) : null;
  const stale = outdated ? outdatedNotice(outdated.label, attempt) : null;

  return <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-2xl font-bold tracking-tight text-slate-900">Cấu hình Cảnh báo học tập</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Thiết lập ngưỡng theo dõi từ kết quả học kỳ chính trước để giáo viên chủ nhiệm và cố vấn học tập chủ động hỗ trợ sinh viên.</p>
      </div>
      <Link href="/reports" className="inline-flex min-h-10 items-center gap-2 rounded-lg px-2 text-xs font-semibold text-slate-600 hover:text-lime-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700"><ArrowLeft size={15} aria-hidden="true" />Về Cảnh báo học tập</Link>
    </header>
    {stale && <div role="status" {...{ [UNSAVED_ALLOWED]: "" }} className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm leading-6 ${stale.problem ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
      <p className="flex min-w-0 items-start gap-2">{stale.problem ? <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0" /> : <Check size={18} aria-hidden="true" className="mt-0.5 shrink-0" />}<span>{retrying && stale.canRetry ? `Đang tính lại cảnh báo ${outdated?.label}. Việc này có thể mất vài phút.` : stale.message}</span></p>
      {stale.canRetry
        ? can("academic_warning.calculate") && <button type="button" disabled={retrying} onClick={() => void recalculateOutdated()} className="min-h-11 shrink-0 rounded-lg bg-amber-800 px-4 text-sm font-semibold text-white hover:bg-amber-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700 disabled:cursor-wait disabled:opacity-60">{retrying ? "Đang tính lại…" : "Tính lại"}</button>
        : <Link href="/reports" className="shrink-0 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700">Mở Cảnh báo học tập</Link>}
    </div>}
    <WarningRegulationDocument />
    {error && <div id="configuration-error" {...{ [UNSAVED_ALLOWED]: "" }} role="alert" className="scroll-mt-6 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">{error}
      {(!configuration || conflict) && <button type="button" onClick={() => setRetry(value => value + 1)} className="ml-2 min-h-9 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">{conflict ? "Tải bản mới và bỏ thay đổi đang nhập" : "Thử tải lại"}</button>}
    </div>}
    {configuration && <form ref={formRef} {...{ [UNSAVED_ALLOWED]: "" }} onSubmit={save} noValidate>
      <fieldset disabled={saving} className="min-w-0">
        <legend className="sr-only">Cấu hình ngưỡng hỗ trợ sớm</legend>
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="min-w-0 space-y-5">
            <section className={`${sectionClass} p-5 sm:p-6`} aria-labelledby="policy-title">
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="policy-title" className="font-semibold text-slate-900">Chính sách đang áp dụng</h2><span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><Check size={14} aria-hidden="true" />Phiên bản {configuration.version}</span></div>
              <label htmlFor="policy-name" className="mt-4 block text-xs font-medium text-slate-700">Tên chính sách</label>
              <input id="policy-name" required maxLength={200} value={configuration.name} onChange={event => { setConfiguration({ ...configuration, name: event.target.value }); edited(); }} className={`${inputClass} mt-2`} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "policy-name-error" : "policy-name-help"} />
              {errors.name ? <p id="policy-name-error" className="mt-1.5 text-xs text-red-700">{errors.name}</p> : <p id="policy-name-help" className="mt-2 text-xs leading-5 text-slate-500">Tên dùng để nhận biết chính sách và các phiên bản cấu hình.</p>}
              <p className="mt-4 flex items-start gap-2 rounded-lg bg-lime-50 px-3 py-3 text-xs leading-5 text-lime-900"><Info size={16} aria-hidden="true" className="mt-0.5 shrink-0" /><span>“Cần chú ý” và “Nguy cơ cao” là mức ưu tiên hỗ trợ của hệ thống. Thay đổi cấu hình không tự ban hành quyết định cảnh báo học vụ.</span></p>
            </section>
            <section className={sectionClass} aria-labelledby="primary-thresholds-title">
              <div className="px-5 py-5 sm:px-6"><h2 id="primary-thresholds-title" className="font-semibold text-slate-900">Ngưỡng hỗ trợ sớm</h2><p className="mt-2 text-xs leading-5 text-slate-600">Xem cách phân mức ngay dưới mỗi tiêu chí. Thống nhất các ngưỡng với khoa và cố vấn học tập trước khi áp dụng.</p></div>
              {creditPair("Tín chỉ nợ tích lũy", "Tín chỉ học phần chưa đạt còn nợ đến hết kỳ xét, sau khi đối chiếu học lại và học phần thay thế hợp lệ.", "debtMonitoringFrom", "debtHighRiskFrom", 24)}
              {creditPair("Chậm tiến độ học tập", "Số tín chỉ còn thiếu so với lộ trình đến hết kỳ xét của chương trình đào tạo (CTĐT).", "progressMonitoringFrom", "progressHighRiskFrom", 200)}
              <div className="space-y-4 border-t border-slate-100 px-5 py-5 sm:px-6"><div><h3 className="text-sm font-semibold text-slate-900">GPA tích lũy sát ngưỡng học vụ</h3><p className="mt-1.5 text-xs leading-5 text-slate-600">Thêm một khoảng phía trên ngưỡng GPA trong quy chế để phát hiện sinh viên cần hỗ trợ trước khi xuống dưới ngưỡng đó.</p></div>
                <div className="max-w-xs"><WarningNumberField id="marginGpa4" label="Khoảng theo dõi sớm" value={configuration.marginGpa4} min={0} max={4} step={0.01} unit="điểm / 4" onChange={value => { setConfiguration({ ...configuration, marginGpa4: value }); edited(); }} error={errors.marginGpa4} /></div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5"><div className="flex flex-wrap items-center justify-between gap-2"><label htmlFor="gpa-example-year" className="text-xs font-semibold text-slate-700">Ví dụ theo trình độ năm học</label>
                  <select id="gpa-example-year" value={selectedYear?.yearLevel || 1} onChange={event => setExampleYear(Number(event.target.value))} className="min-h-9 rounded-md border border-slate-300 bg-white px-2 text-xs text-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700">{configuration.regulatory.cumulativeGpaByYear.map((year, index, years) => <option key={year.yearLevel} value={year.yearLevel}>Năm {year.yearLevel}{index === years.length - 1 ? " trở lên" : ""}</option>)}</select>
                </div>{selectedYear && <div className="mt-3 space-y-1.5 text-xs leading-5" aria-live="polite"><p className="font-medium text-amber-800">{gpaAdvisoryExample(selectedYear.gpa4Below, configuration.marginGpa4)}</p><p className="text-slate-600">GPA dưới {warningNumber(selectedYear.gpa4Below)}: đối chiếu ngưỡng học vụ trong Điều 18.</p></div>}</div>
                <p className="text-xs leading-5 text-slate-500">Nhập 0 để tắt riêng tín hiệu sát ngưỡng. GPA luôn dùng thang điểm 4.</p>
              </div>
            </section>
            <section className={sectionClass} aria-labelledby="additional-signals-title">
              <div className="border-b border-slate-100 px-5 py-5 sm:px-6"><div className="flex flex-wrap items-center justify-between gap-2"><h2 id="additional-signals-title" className="font-semibold text-slate-900">Tiêu chí theo dõi bổ sung</h2><span className="text-xs tabular-nums text-slate-500">{enabledSignals}/8 đang bật</span></div><p className="mt-2 text-xs leading-5 text-slate-600">Bật những tiêu chí phù hợp với nhu cầu hỗ trợ. Khi đạt ngưỡng, sinh viên được đưa vào mức Cần chú ý; mức Nguy cơ cao từ các tiêu chí khác vẫn được ưu tiên.</p></div>
              <div className="space-y-6 px-5 py-5 sm:px-6">{signalGroups.map(group => <section key={group.title} aria-label={group.title}>
                <h3 className="mb-3 text-xs font-semibold text-slate-500">{group.title}</h3>
                {group.fields.some(key => key === "conductScoreBelow") && <ConductSourceNotice available={conductAvailable} />}
                <div className="grid gap-3 sm:grid-cols-2">{group.fields.map(key => {
                  const field = signalFields[key]; const value = configuration.settings[key]; const enabled = value !== null; const scale = field.scale || 1;
                  const unavailable = (key === "conductScoreBelow" || key === "conductScoreDrop") && !conductAvailable;
                  return <div key={key} className={`rounded-lg border p-4 transition-colors ${enabled ? "border-lime-200 bg-lime-50/30" : "border-slate-200 bg-white"}`}>
                    <label className={`flex min-h-10 items-start gap-2.5 text-sm font-medium ${unavailable && !enabled ? "cursor-not-allowed text-slate-400" : "cursor-pointer text-slate-900"}`}><input type="checkbox" checked={enabled} disabled={unavailable && !enabled} aria-describedby={unavailable ? "conduct-source-notice" : undefined} onChange={event => setting(key, event.target.checked ? field.suggested : null)} className="mt-0.5 size-4 shrink-0 accent-lime-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700" /><span>{field.label}</span></label>
                    <p className="mt-2 min-h-10 text-xs leading-5 text-slate-600">{field.description}</p>
                    {enabled ? <div className="mt-3"><WarningNumberField id={`signal-${key}`} label={field.inputLabel} value={signalDisplayValue(key, value)} unit={field.unit} min={field.min * scale} max={field.max * scale} step={field.step * scale} onChange={next => setting(key, signalStoredValue(key, next))} error={errors[key]} /></div> : <p className="mt-3 text-xs text-slate-500">{unavailable ? "Chờ xác nhận nguồn điểm" : "Đang tắt"}</p>}
                  </div>;
                })}</div>
              </section>)}
                {errors.recognizedConductStatusIds && <p role="alert" className="text-xs leading-5 text-red-700">{errors.recognizedConductStatusIds}</p>}
              </div>
            </section>
          </div>
          <WarningPolicyReference regulatory={configuration.regulatory} />
        </div>
      </fieldset>
      <div className="sticky bottom-0 z-10 mt-6">
        {notice && <div role="status" className={`mb-2 flex items-start gap-2 rounded-xl border p-4 text-sm leading-6 ${notice.problem ? "border-amber-200 bg-amber-50 text-amber-900" : "border-emerald-200 bg-emerald-50 text-emerald-800"}`}>
          {notice.problem ? <Info size={18} aria-hidden="true" className="mt-0.5 shrink-0" /> : <Check size={18} aria-hidden="true" className="mt-0.5 shrink-0" />}
          <div>{notice.message}<Link href="/reports" className="ml-1 font-semibold underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700">Mở Cảnh báo học tập</Link>
            {notice.retryTermId && can("academic_warning.calculate") && <div className="mt-2"><button type="button" disabled={retrying} onClick={() => void retryRecalculation()} className="min-h-11 rounded-lg border border-amber-300 bg-white px-4 text-sm font-semibold text-amber-900 hover:bg-amber-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700 disabled:cursor-wait disabled:opacity-60">{retrying ? "Đang tính lại…" : "Thử lại"}</button></div>}
          </div>
        </div>}
        <div className="flex flex-col gap-3 border-t border-slate-200 bg-white px-4 py-4 shadow-[0_-4px_16px_rgba(15,23,42,0.04)] sm:flex-row sm:items-center sm:justify-between sm:rounded-t-xl">
          <div><p className={`text-xs font-medium ${invalid || error ? "text-red-700" : "text-slate-800"}`} aria-live="polite">{saving ? "Đang lưu và tính lại cảnh báo…" : error ? "Cấu hình chưa được lưu" : invalid ? "Cần kiểm tra các ô được đánh dấu" : dirty ? "Có thay đổi chưa lưu · lưu hoặc hủy để dùng phần còn lại" : `Đang sử dụng phiên bản ${configuration.version}`}{error && <a href="#configuration-error" className="ml-2 inline-flex min-h-8 items-center underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2">Xem lỗi</a>}</p><p className="mt-1 text-xs leading-5 text-slate-500">Lưu tạo phiên bản mới và tính lại cảnh báo của học kỳ chính đã chốt điểm gần nhất.</p></div>
          <div className="flex shrink-0 gap-2"><button type="button" onClick={discard} disabled={!dirty || saving} className="min-h-11 rounded-lg px-3 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700 disabled:cursor-default disabled:opacity-40">Hủy thay đổi</button><button type="submit" disabled={!dirty || invalid || saving} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg bg-lime-700 px-4 text-sm font-semibold text-white transition-colors hover:bg-lime-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lime-700 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"><Save size={16} aria-hidden="true" />{saving ? "Đang lưu…" : "Lưu cấu hình"}</button></div>
        </div>
      </div>
    </form>}
  </div>;
}
