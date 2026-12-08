/** Rules for the support signals of the term in progress. Pure: no database access. */
import { normalizeDecisionText } from "../academic-decision-classifier.cjs";
import type { WarningSequence } from "./warning-sequence";

export type TermPoint = { academicYearCode: string; termOrder: number };

const startYear = (yearCode: string) => Number(yearCode.slice(0, 4));

/** Main terms numbered continuously; a summer term takes the number of the next first term. */
export function mainTermOrdinal(term: TermPoint) {
  return startYear(term.academicYearCode) * 2 + term.termOrder - 1;
}

export function mainTermLabel(ordinal: number) {
  const year = Math.floor(ordinal / 2);
  return `HK0${ordinal % 2 + 1} ${year}-${year + 1}`;
}

/** The progress cohort, when configured, replaces the administrative cohort's years. */
export function admissionYear(input: { cohortName: string | null; progressCohortCode: string | null }) {
  const progress = input.progressCohortCode?.trim().match(/^K(\d+)$/i)?.[1];
  if (progress) return 1976 + Number(progress);
  const named = input.cohortName?.match(/\((\d{4})\s*[-–]\s*\d{4}\)/)?.[1];
  return named ? Number(named) : null;
}

export function programTermNumber(year: number, term: TermPoint) {
  return (startYear(term.academicYearCode) - year) * 2 + term.termOrder;
}

/** A summer end closes with the second term of the same year. */
const leaveTermOrdinal = (year: string, termOrder: number) => mainTermOrdinal({ academicYearCode: year, termOrder: Math.min(termOrder, 2) });

/** The last main term covered by an approved leave, or null when the text does not say. */
export function leaveEndOrdinal(input: { fullText: string; fromYear: string; fromTerm: number }): number | null {
  const text = normalizeDecisionText(input.fullText).replace(/[–—]/g, "-");
  const count = Number(text.match(/\bnghi\s*(\d+)\s*hoc ky/)?.[1]);
  if (count > 0) return leaveTermOrdinal(input.fromYear, input.fromTerm) + count - 1;

  const mentions = [...text.matchAll(/\bhk\s*(iii|ii|i|[1-3])\s*,?\s*(?:nh\s*|nam hoc\s*)?(\d{4})\s*-\s*(\d{4})/g)].map(match => ({
    index: match.index,
    ordinal: leaveTermOrdinal(`${match[2]}-${match[3]}`, { i: 1, ii: 2, iii: 3 }[match[1] as "i" | "ii" | "iii"] || Number(match[1])),
  }));
  const throughEnd = text.indexOf("den het");
  const searchFrom = throughEnd >= 0 ? throughEnd : 0;
  // A range without "đến hết" may name the return term, so its end is unknown.
  if (throughEnd < 0 && /\bden\b|=>|->/.test(text)) return null;
  const named = mentions.filter(mention => mention.index >= searchFrom);
  if (named.length) return Math.max(...named.map(mention => mention.ordinal));
  const year = text.slice(searchFrom).match(/\b(?:nh|nam hoc)\s*(\d{4})\s*-\s*(\d{4})/);
  return year ? leaveTermOrdinal(`${year[1]}-${year[2]}`, 2) : null;
}

/** `terms` are main terms, oldest first, ending at the latest term with recognised scores. */
export function weakConductStreak(terms: Array<{ id: string; label: string }>, scores: ReadonlyMap<string, number>) {
  const streak: Array<{ label: string; score: number }> = [];
  for (let index = terms.length - 1; index >= 0; index--) {
    const score = scores.get(terms[index].id);
    if (score === undefined || score >= 50) break;
    streak.unshift({ label: terms[index].label, score });
  }
  return streak.length >= 2 ? streak : [];
}

export type SignalLevel = "URGENT" | "ATTENTION" | "NOTE";
export const SIGNAL_LEVELS: SignalLevel[] = ["URGENT", "ATTENTION", "NOTE"];
/** Listed in display order, most urgent first. */
export const SIGNAL_CODES = ["CHAIN_DISMISSAL", "NO_REGISTRATION_TWO_TERMS", "LEAVE_EXPIRED",
  "CHAIN_ATTENTION", "NO_REGISTRATION", "LEAVE_CHECK", "CONDUCT_WEAK",
  "UNDER_MIN", "OVER_MAX", "DEBT_NOT_REGISTERED", "DEBT_NEAR_LIMIT"] as const;
export type SignalCode = typeof SIGNAL_CODES[number];
/** `courses` travels with a sentence that names only some of them. */
export type TermSignal = { code: SignalCode; level: SignalLevel; text: string; courses?: Array<{ code: string; name: string }> };

const LEVEL_OF: Record<SignalCode, SignalLevel> = {
  CHAIN_DISMISSAL: "URGENT", NO_REGISTRATION_TWO_TERMS: "URGENT", LEAVE_EXPIRED: "URGENT",
  CHAIN_ATTENTION: "ATTENTION", NO_REGISTRATION: "ATTENTION", LEAVE_CHECK: "ATTENTION", CONDUCT_WEAK: "ATTENTION",
  UNDER_MIN: "NOTE", OVER_MAX: "NOTE", DEBT_NOT_REGISTERED: "NOTE", DEBT_NEAR_LIMIT: "NOTE",
};

export type TermSignalInput = {
  termLabel: string; isSummer: boolean; previousMainTermLabel: string | null;
  suspended: boolean; leave: { state: "EXPIRED"; lastTermLabel: string } | { state: "CHECK" } | null;
  onLeaveThisTerm: boolean;
  /** The previous main term was approved leave, or came before admission or a transfer into the School. */
  previousTermExcused: boolean;
  /** At least one student has a registration recorded for the term in progress. */
  registrationsOpen: boolean;
  courses: Array<{ code: string; credits: number; takenBefore: boolean }>;
  previousCourseCount: number;
  /** Null when the programme position is unknown. */
  finalTerm: boolean | null;
  sequence: WarningSequence | null;
  conductStreak: Array<{ label: string; score: number }>;
  /** Null while the debt calculation is incomplete. `newCredits` are this term's credits whose failure would add debt. */
  debt: { credits: number; unregistered: Array<{ code: string; name: string }>; newCredits?: number } | null;
  debtWatchFrom: number;
};

/** What the streak means at its line: only decisions place a student in the group. */
function dismissalText(sequence: WarningSequence) {
  const basis = sequence.threshold === 2 ? "Thông báo 1270" : "Quyết định 600";
  return sequence.official >= sequence.threshold
    ? `cần xét thôi học theo ${basis} (chưa phải quyết định thôi học)` : `có thể bị xét thôi học theo ${basis} (chưa phải quyết định thôi học)`;
}

function chainText(sequence: WarningSequence) {
  const official = sequence.official ? `${sequence.official} lần theo quyết định` : "";
  const provisional = sequence.provisional ? "1 dự kiến" : "";
  // Across a term without evidence the provisional result is shown beside the decided count, not added to it.
  const unlinked = Boolean(sequence.official && sequence.provisional && sequence.level < sequence.official + sequence.provisional);
  const counts = unlinked ? `${official}; ${provisional} chưa cộng dồn` : [official, provisional].filter(Boolean).join(" + ");
  return `Chuỗi cảnh báo: ${counts}${sequence.insufficientTermIds.length ? " (còn kỳ chưa đủ căn cứ)" : ""}`;
}

export function buildTermSignals(input: TermSignalInput): TermSignal[] {
  const found = new Map<SignalCode, string>();
  if (input.leave?.state === "EXPIRED") found.set("LEAVE_EXPIRED", `Hết hạn nghỉ sau ${input.leave.lastTermLabel}, chưa có quyết định tiếp nhận học lại`);
  if (input.leave?.state === "CHECK") found.set("LEAVE_CHECK", "Đang nghỉ tạm thời, không đọc được hạn nghỉ — cần kiểm tra");
  // Support for a suspended student is frozen: only the leave itself is followed.
  if (!input.suspended) {
    const { sequence, conductStreak, debt } = input;
    if (sequence?.status === "DISMISSAL_RISK") found.set("CHAIN_DISMISSAL", `${chainText(sequence)} — ${dismissalText(sequence)}`);
    if (sequence?.status === "ATTENTION") found.set("CHAIN_ATTENTION", chainText(sequence));
    if (conductStreak.length) found.set("CONDUCT_WEAK", `Rèn luyện yếu, kém ${conductStreak.length} học kỳ liền: ${
      conductStreak.map(item => `${item.label} (${item.score})`).join(", ")}`);
    if (!input.onLeaveThisTerm) addRegistrationSignals(input, found);
    if (debt && debt.credits >= input.debtWatchFrom) found.set("DEBT_NEAR_LIMIT", debtText(input, debt));
  }
  return SIGNAL_CODES.filter(code => found.has(code)).map(code => ({ code, level: LEVEL_OF[code], text: found.get(code)!,
    ...(code === "DEBT_NOT_REGISTERED" ? { courses: input.debt!.unregistered.map(({ code, name }) => ({ code, name })) } : {}) }));
}

/** The distance to more than 24 owed credits, stated only when this term's courses can cover it. */
function debtText(input: TermSignalInput, debt: NonNullable<TermSignalInput["debt"]>) {
  if (debt.credits > 24) return `Đang nợ ${debt.credits} tín chỉ, đã trên 24`;
  const registered = input.onLeaveThisTerm ? 0 : input.courses.reduce((sum, course) => sum + course.credits, 0);
  const reachable = input.onLeaveThisTerm ? 0 : debt.newCredits ?? registered;
  const needed = 25 - debt.credits;
  if (reachable < needed) return `Đang nợ ${debt.credits} tín chỉ`;
  return `Đang nợ ${debt.credits} tín chỉ; không đạt thêm ${needed} tín chỉ${reachable < registered ? " ở môn chưa nợ" : ""} thì nợ trên 24`;
}

/** Registration, credit load and retakes, all read from the registrations of the term in progress. */
function addRegistrationSignals(input: TermSignalInput, found: Map<SignalCode, string>) {
  const courses = new Map<string, TermSignalInput["courses"][number]>();
  for (const course of input.courses) {
    const seen = courses.get(course.code);
    courses.set(course.code, seen ? { code: course.code, credits: Math.max(seen.credits, course.credits), takenBefore: seen.takenBefore && course.takenBefore } : course);
  }
  const total = [...courses.values()].reduce((sum, course) => sum + course.credits, 0);

  if (input.isSummer) {
    const limit = [...courses.values()].every(course => course.takenBefore) ? 16 : 12;
    if (total > limit) found.set("OVER_MAX", `Đăng ký ${total} tín chỉ, trên mức tối đa ${limit}`);
  } else if (input.finalTerm === false && total > 0) {
    if (total < 15) found.set("UNDER_MIN", `Đăng ký ${total} tín chỉ, dưới mức tối thiểu 15`);
    if (total > 25) found.set("OVER_MAX", `Đăng ký ${total} tín chỉ, trên mức tối đa 25`);
  }
  // Before anyone has a registration, its absence says nothing about a student.
  if (!input.registrationsOpen) return;
  if (!input.isSummer && !courses.size) {
    if (input.previousMainTermLabel && !input.previousCourseCount && !input.previousTermExcused) {
      found.set("NO_REGISTRATION_TWO_TERMS", `Chưa ghi nhận đăng ký hai học kỳ chính liền: ${input.previousMainTermLabel}, ${input.termLabel} — cần xác minh, có thể thuộc diện buộc thôi học (Thông báo 1270)`);
    } else found.set("NO_REGISTRATION", `Chưa ghi nhận đăng ký học phần ở ${input.termLabel}`);
  }
  const owed = input.debt?.unregistered ?? [];
  if (owed.length) {
    const named = owed.slice(0, 3).map(course => `${course.name} (${course.code})`).join(", ");
    found.set("DEBT_NOT_REGISTERED", `Chưa đăng ký lại ${owed.length} học phần còn nợ: ${named}${owed.length > 3 ? ` và ${owed.length - 3} học phần khác` : ""}`);
  }
}

export function signalLevel(signals: TermSignal[]): SignalLevel | null {
  return SIGNAL_LEVELS.find(level => signals.some(signal => signal.level === level)) ?? null;
}

/** How many more failed credits cross each Article 18 line. */
export function termForecast(input: { registeredCredits: number; debtCredits: number | null; newCredits?: number }) {
  const needed = input.debtCredits !== null && input.debtCredits <= 24 ? 25 - input.debtCredits : null;
  return {
    registeredCredits: input.registeredCredits,
    failHalfFrom: input.registeredCredits > 0 ? Math.floor(input.registeredCredits / 2) + 1 : null,
    debtCredits: input.debtCredits,
    debtOver24From: needed !== null && needed <= (input.newCredits ?? input.registeredCredits) ? needed : null,
  };
}
