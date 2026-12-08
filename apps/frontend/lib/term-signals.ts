/** Wording for the support signals of the term in progress. */
import { formatSyncTime, freshnessLabel } from "./data-sync";

export type SignalLevel = "URGENT" | "ATTENTION" | "NOTE";

export type TermSignal = { code: string; level: SignalLevel; text: string; courses?: Array<{ code: string; name: string }> };

export type TermForecast = {
  registeredCredits: number; failHalfFrom: number | null; debtCredits: number | null; debtOver24From: number | null;
};

type SignalHeader = { term: { id: string; label: string; isSummer: boolean } | null; dataUpdatedAt: string | null };

export type StudentSignalsResponse = SignalHeader & {
  watched: boolean; level: SignalLevel | null; signals: TermSignal[]; forecast: TermForecast | null; phone?: string;
};

/** A debt line that only repeats the figure of a listed reason says nothing more. */
export function unsaidSignals(signals: TermSignal[] | undefined, reasons: Array<{ reasonCode: string; details: Record<string, unknown> }>) {
  const listed = new Set(reasons.filter(reason => String(reason.details.ruleCode || reason.reasonCode).includes("ACCUMULATED_DEBT"))
    .map(reason => Number(reason.details.observedValue)));
  return signals?.filter(signal => signal.code !== "DEBT_NEAR_LIMIT" || signal.text.includes(";")
    || !listed.has(Number(/nợ (\d+)/.exec(signal.text)?.[1])));
}

/** One short line for the list; the student panel shows the whole sentence. */
export function shortSignal({ code, text }: TermSignal) {
  if (["DEBT_NOT_REGISTERED", "CONDUCT_WEAK", "NO_REGISTRATION_TWO_TERMS"].includes(code)) return text.split(": ")[0];
  if (code === "DEBT_NEAR_LIMIT") return text.split(";")[0];
  const conclusion = code === "CHAIN_DISMISSAL" ? text.split(" — ")[1]?.replace(/ theo [^(]+(?=\()/, " ") : "";
  return conclusion ? conclusion[0].toUpperCase() + conclusion.slice(1) : text;
}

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

const codesOf = (value: string) => value === "CHAIN" ? ["CHAIN_DISMISSAL", "CHAIN_ATTENTION"] : [value];

export function signalCount(codeCounts: Record<string, number | undefined>, value: string) {
  return codesOf(value).reduce((sum, code) => sum + (codeCounts[code] || 0), 0);
}

/** What makes a student urgent whatever the level says, most urgent first. */
const URGENT_CODES = ["CHAIN_DISMISSAL", "NO_REGISTRATION_TWO_TERMS", "LEAVE_EXPIRED", "NO_REGISTRATION"];

/** The line under a row's level. A student listed for this term alone always gets one. */
export function termNote(signals: TermSignal[] | undefined, { caseless, filter }: { caseless: boolean; filter: string }) {
  const urgent = URGENT_CODES.map(code => signals?.find(signal => signal.code === code)).find(Boolean);
  if (urgent) {
    return SIGNAL_FILTERS.find(item => item.value === urgent.code)?.label
      // The dismissal chain has its own wording; the panel keeps the "not yet a decision" remark.
      ?? shortSignal(urgent).replace(/ \([^)]*\)$/, "");
  }
  if (!caseless) return null;
  const asked = signals?.find(signal => !filter || codesOf(filter).includes(signal.code));
  return asked ? shortSignal(asked) : null;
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
