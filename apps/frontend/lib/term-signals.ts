/** Wording and request paths for the support signals of the term in progress. */
import { formatSyncTime, freshnessLabel } from "./data-sync";

export type SignalLevel = "URGENT" | "ATTENTION" | "NOTE";

export type TermSignal = { code: string; level: SignalLevel; text: string };

export type TermForecast = {
  registeredCredits: number; failHalfFrom: number | null; debtCredits: number | null; debtOver24From: number | null;
};

type SignalHeader = { term: { id: string; label: string; isSummer: boolean } | null; dataUpdatedAt: string | null };

export type SignalRow = {
  studentId: string; studentCode: string; fullName: string; classId: string | null; classCode: string | null;
  level: SignalLevel; signals: TermSignal[]; advisorName?: string | null; phone?: string;
};

export type SignalListResponse = SignalHeader & {
  canViewPhone: boolean; items: SignalRow[]; total: number; page: number; pageSize: number;
  codeCounts: Record<string, number | undefined>;
};

export type StudentSignalsResponse = SignalHeader & {
  watched: boolean; level: SignalLevel | null; signals: TermSignal[]; forecast: TermForecast | null; phone?: string;
};

export const SIGNAL_LEVEL_LABELS: Record<SignalLevel, string> = { URGENT: "Khẩn", ATTENTION: "Cần chú ý", NOTE: "Lưu ý" };

export const SIGNAL_LEVEL_STYLES: Record<SignalLevel, string> = {
  URGENT: "bg-red-100 text-red-800", ATTENTION: "bg-amber-100 text-amber-800", NOTE: "bg-slate-100 text-slate-700",
};

/** The kinds a list can be narrowed to, most urgent first. "CHAIN" covers both warning-chain signals. */
export const SIGNAL_FILTERS: Array<{ value: string; label: string }> = [
  { value: "CHAIN", label: "Chuỗi cảnh báo" },
  { value: "NO_REGISTRATION_TWO_TERMS", label: "Chưa đăng ký hai học kỳ liền" },
  { value: "LEAVE_EXPIRED", label: "Hết hạn nghỉ" },
  { value: "NO_REGISTRATION", label: "Chưa đăng ký học phần" },
  { value: "LEAVE_CHECK", label: "Nghỉ chưa rõ hạn" },
  { value: "CONDUCT_WEAK", label: "Rèn luyện yếu, kém" },
  { value: "UNDER_MIN", label: "Đăng ký dưới mức tối thiểu" },
  { value: "OVER_MAX", label: "Đăng ký trên mức tối đa" },
  { value: "DEBT_NOT_REGISTERED", label: "Chưa đăng ký lại học phần nợ" },
  { value: "DEBT_NEAR_LIMIT", label: "Nợ nhiều tín chỉ" },
];

export function signalCount(codeCounts: Record<string, number | undefined>, value: string) {
  const codes = value === "CHAIN" ? ["CHAIN_DISMISSAL", "CHAIN_ATTENTION"] : [value];
  return codes.reduce((sum, code) => sum + (codeCounts[code] || 0), 0);
}

type SignalQuery = { level?: string; code?: string; classId?: string; search?: string; page?: number };

/** The level a link asked for, so another screen can open this list already narrowed. */
export function readSignalLevel(query: string): "" | SignalLevel {
  const level = new URLSearchParams(query).get("level");
  return level && level in SIGNAL_LEVEL_LABELS ? level as SignalLevel : "";
}

/** An advisor with one class would read their own name and class on every row. */
export function signalColumnKeys({ isAdvisor, classCount, canViewPhone }: { isAdvisor: boolean; classCount: number; canViewPhone: boolean }) {
  return ["student", ...(classCount === 1 ? [] : ["class"]), ...(isAdvisor ? [] : ["advisor"]), "level", "signals",
    ...(canViewPhone ? ["phone"] : []), "actions"];
}

/** The file holds every row of the filters, so the page number is left out. */
export function signalsExportPath(query: SignalQuery, format: "xlsx" | "pdf") {
  const [path, params] = signalsPath({ ...query, page: undefined }).split("?");
  const search = new URLSearchParams(params);
  search.set("format", format);
  return `${path}/export?${search}`;
}

export function signalsPath(filters: SignalQuery) {
  const params = new URLSearchParams();
  for (const key of ["level", "code", "classId", "search", "page"] as const) {
    const value = String(filters[key] ?? "").trim();
    if (value) params.set(key, value);
  }
  return `/api/v1/academic-warnings/signals${params.size ? `?${params.toString()}` : ""}`;
}

export function signalFreshness(dataUpdatedAt: string | null) {
  return dataUpdatedAt ? `Theo dữ liệu cập nhật lúc ${formatSyncTime(dataUpdatedAt)}` : freshnessLabel(null);
}

/** What further failed credits would cross each Article 18 line. Not a conclusion. */
export function forecastLines(forecast: TermForecast | null, signals: TermSignal[] = []) {
  if (!forecast) return [];
  const lines: string[] = [];
  if (forecast.failHalfFrom !== null) {
    lines.push(`Không đạt từ ${forecast.failHalfFrom} tín chỉ trong kỳ này thì quá 50% khối lượng đăng ký (${forecast.registeredCredits} tín chỉ).`);
  }
  // The debt signal states the same distance to 24 credits.
  const debtSaid = signals.some(signal => signal.code === "DEBT_NEAR_LIMIT");
  // More credits than are registered cannot be failed this term.
  if (forecast.debtOver24From !== null && forecast.debtOver24From <= forecast.registeredCredits && !debtSaid) lines.push(`Không đạt thêm ${forecast.debtOver24From} tín chỉ thì nợ trên 24 tín chỉ.`);
  return lines;
}
