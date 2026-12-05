export type ProfileTab = "overview" | "conduct" | "grades" | "decisions" | "fee_policies" | "warnings";

export const PROFILE_TAB_PERMISSION: Record<ProfileTab, string> = {
  overview: "student.read", conduct: "student.read", grades: "grade.read", decisions: "decision.read",
  fee_policies: "fee_policy.read", warnings: "academic_warning.read",
};
const PROFILE_TAB_NAMES: Array<[ProfileTab, string]> = [
  ["overview", "Tổng quan"], ["conduct", "Rèn luyện"], ["grades", "Bảng điểm"], ["decisions", "Quyết định"],
  ["warnings", "Cảnh báo học tập"], ["fee_policies", "Chính sách học phí"],
];

export function parseProfileTab(value: string | null): ProfileTab {
  return PROFILE_TAB_NAMES.find(([id]) => id === value)?.[0] ?? "overview";
}

/** The tab an arrow, Home or End key moves to; null for any other key. */
export function nextTab<T extends string>(ids: T[], current: T, key: string): T | null {
  const index = ids.indexOf(current);
  const target = key === "ArrowRight" ? index + 1 : key === "ArrowLeft" ? index - 1 : key === "Home" ? 0 : key === "End" ? ids.length - 1 : null;
  return target === null ? null : ids[(target + ids.length) % ids.length];
}

/** The fee tab is listed only when there is a policy to read, the list failed to load, or it is open. */
export function profileTabs({ can, feeCount, feeFailed, activeTab, warningFlag }: {
  can: (permission: string) => boolean; feeCount: number; feeFailed: boolean; activeTab: ProfileTab; warningFlag: boolean;
}) {
  return PROFILE_TAB_NAMES
    .filter(([id]) => can(PROFILE_TAB_PERMISSION[id]))
    .filter(([id]) => id !== "fee_policies" || feeCount > 0 || feeFailed || activeTab === "fee_policies")
    .map(([id, label]) => ({ id, label, badge: id === "warnings" && warningFlag ? "!" : undefined }));
}

/** Read on every tab: the figures above them, the fee tab's presence and the warnings mark. */
export function headerResources(canReadWarnings: boolean) {
  return ["dashboard", "conduct", "fee-policies", ...(canReadWarnings ? ["warnings", "interventions"] : [])];
}

/** What a tab reads. The support case is its own resource: failing to fetch it is not having none. */
export function profileResources(tab: ProfileTab, canReadWarnings: boolean) {
  const warnings = canReadWarnings ? ["warnings", "interventions"] : [];
  if (tab === "overview") return ["dashboard", "grades/summary", "conduct", "fee-policies", ...warnings];
  if (tab === "grades") return ["grades/summary"];
  if (tab === "warnings") return canReadWarnings ? [...warnings, "decisions", "grades/summary", "conduct"] : [];
  return [tab === "fee_policies" ? "fee-policies" : tab];
}

/** What is still missing, plus anything the reader asked to fetch again. */
export function resourcesToLoad({ needed, retry, loaded, allowed }: {
  needed: string[]; retry: string[]; loaded: ReadonlySet<string>; allowed: (resource: string) => boolean;
}) {
  return [...new Set([...needed, ...retry])].filter(resource => allowed(resource) && !loaded.has(resource));
}

type Attendance = { isInClass?: boolean | null; isSuspended?: boolean | null };

/** A departed or paused student's record is kept for reading; nothing new is followed. */
export function frozenProfile(student?: Attendance | null): "LEFT" | "SUSPENDED" | null {
  return student?.isInClass === false ? "LEFT" : student?.isSuspended ? "SUSPENDED" : null;
}

/** Colours of a conduct result by the School's classification; without one it stays neutral. */
export function conductTone(classification?: string | null) {
  if (classification === "Xuất sắc" || classification === "Tốt") return { box: "border-emerald-200 bg-emerald-50", text: "text-emerald-900" };
  if (classification === "Khá") return { box: "border-lime-200 bg-lime-50", text: "text-lime-900" };
  if (classification === "Trung bình") return { box: "border-amber-200 bg-amber-50", text: "text-amber-900" };
  if (classification === "Yếu" || classification === "Kém") return { box: "border-red-200 bg-red-50", text: "text-red-800" };
  return { box: "border-slate-200 bg-slate-50", text: "text-slate-800" };
}

/** Whether a term closed before the approved leave began. */
export function beforeLeave(row: { academicYear?: string | null; termCode?: string | null }, leave?: { fromYear?: string | null; fromTerm?: number | null } | null) {
  if (!leave?.fromYear || !leave.fromTerm) return true;
  return `${row.academicYear}|${Number(row.termCode?.slice(2))}` < `${leave.fromYear}|${leave.fromTerm}`;
}

type ConductScores = { self?: number | null; class?: number | null; department?: number | null; recognized?: number | null; sourceTemporary?: number | null };

/** A term the School sent without any score has nothing to show. */
export function hasConductScore({ scores }: { scores: ConductScores }) {
  return [scores.self, scores.class, scores.department, scores.recognized, scores.sourceTemporary].some(score => score != null);
}
