import type { AcademicTermLinkInput } from "../academic-terms";
import { compareAcademicTerms } from "../academic-terms";
import { buildWarningSequence, dismissalThreshold, type RegulatoryOutcome, type WarningSequence } from "../academic-timeline/warning-sequence";
import { classifyDecision, isRevokedDecision, normalizeDecisionText as normalized } from "../academic-decision-classifier.cjs";
import type { Qd600RuleEvaluation } from "./academic-warning-qd600-rules";
import type { StudentSourceQuality } from "./academic-source-quality";

export const STANDING_EFFECTS = ["APPROVED_LEAVE", "LEFT_PROGRAM", "RETURNED", "ACADEMIC_WARNING", "REPRIEVE", "STUDY_DEADLINE"] as const;
export type StandingEffect = typeof STANDING_EFFECTS[number];
export type StandingDecision = {
  id: string; termId: string; number: string; signedAt: string | null;
  name: string; typeName: string; fullText?: string; review?: {
    effect: StandingEffect; fromTermId: string; toTermId: string | null;
    reason: string; verifiedAt: string; verifiedBy: string; studyDeadline?: string | null;
  } | null;
};
export type StandingTerm = AcademicTermLinkInput & { label: string; beforeAdmission?: boolean };
export type StandingSources = {
  assessmentTermId: string; previousTermId: string | null;
  summaryPresent: boolean; registeredOfferings: number; summaryRegisteredCredits: number | null;
  previousSummaryPresent: boolean; previousRegisteredOfferings: number; previousRegisteredCredits: number | null;
  cohortCode: string; studyType: string; assessmentDate: string | null;
  beforeAdmission?: boolean;
  termResultsExpected?: boolean;
  terms: StandingTerm[]; decisions: StandingDecision[];
  sourceQuality?: StudentSourceQuality | null;
  /** Main terms for which the School has issued warnings to anyone. */
  issuedWarningTermIds?: string[];
};
export type StandingAssessment = {
  excluded: boolean; exemption: { decisionId: string; number: string; effect: StandingEffect; reason: string } | null;
  notice1270Applicable: boolean; consecutiveOfficialWarnings: number; officialWarningCount: number;
  absenceEvidence: "REGISTERED" | "CONFIRMED_ZERO" | "UNVERIFIED";
  appealStatus: "NOT_ASSESSED" | "NEEDS_REVIEW" | "NO_REGISTRATION" | "REPEATED_REPRIEVE";
  warningSequence: WarningSequence | null;
  rules: Qd600RuleEvaluation[];
};

export function isRevokedStandingDecision(decision: Pick<StandingDecision, "fullText"> & Partial<Pick<StandingDecision, "name" | "typeName">>) {
  return isRevokedDecision(decision);
}
/** Accept a canonical label or the source's anchored decision title, never incidental mentions. */
export function standingDecisionEffect(decision: StandingDecision): StandingEffect | null {
  if (isRevokedStandingDecision(decision) || !decision.number.trim() || !decision.signedAt || !Number.isFinite(Date.parse(decision.signedAt))) return null;
  if (decision.review) return decision.review.effect;
  const category: string = classifyDecision(decision);
  return (STANDING_EFFECTS as readonly string[]).includes(category) ? category as StandingEffect : null;
}

/** Source TermID is the recording bucket; explicit periods in the decision take precedence. */
export function standingDecisionPeriod(decision: StandingDecision, terms: StandingTerm[], effect = standingDecisionEffect(decision)) {
  const text = normalized(decision.fullText || "").replace(/[–—]/g, "-");
  const mentions = [...text.matchAll(/\bhk\s*(iii|ii|i|[1-3])\s*,?\s*(?:nh\s*|nam hoc\s*)?(\d{4})\s*-\s*(\d{4})/g)].map(match => ({
    index: match.index!, term: terms.find(term => term.academicYearCode === `${match[2]}-${match[3]}`
      && term.termOrder === ({ i: 1, ii: 2, iii: 3 }[match[1] as "i" | "ii" | "iii"] || Number(match[1]))),
  }));
  const from = terms.find(term => term.id === (decision.review?.fromTermId || decision.termId));
  const to = decision.review?.toTermId ? terms.find(term => term.id === decision.review!.toTermId) : null;
  if (decision.review) return { from, to, explicit: true, appliesToTermIds: null, basis: "VERIFIED" as const, reprieveTermIds: [] as string[] };
  if (mentions.length && mentions.some(item => !item.term)) return { from: undefined, to: null, explicit: true, appliesToTermIds: null, basis: "UNRESOLVED" as const, reprieveTermIds: [] as string[] };
  const known = mentions.map(item => item.term!);
  const incoming = [decision.name, decision.typeName].map(normalized).includes("tiep nhan chuyen truong")
    || /^tiep nhan chuyen truong\b/.test(normalized(decision.fullText || ""));
  if (known.length && (incoming || effect === "REPRIEVE")) {
    return { from: known[0], to: null, explicit: true, appliesToTermIds: null, basis: "EXPLICIT" as const, reprieveTermIds: [] as string[] };
  }
  if (["LEFT_PROGRAM", "RETURNED"].includes(effect || "") && known.length) {
    return { from: known[0], to: null, explicit: true, appliesToTermIds: null, basis: "EXPLICIT" as const, reprieveTermIds: [] as string[] };
  }
  if (effect === "ACADEMIC_WARNING" && known.length) {
    const rescueIndex = text.indexOf("cuu xet");
    const warningTerm = mentions.find(item => rescueIndex < 0 || item.index < rescueIndex)?.term || known[0];
    return { from: warningTerm, to: null, explicit: true, appliesToTermIds: null, basis: "EXPLICIT" as const,
      reprieveTermIds: rescueIndex >= 0 ? mentions.filter(item => item.index > rescueIndex).map(item => item.term!.id) : [] };
  }
  if (effect === "APPROVED_LEAVE") {
    if (known.length) {
      const range = known.length === 2 && /den(?: het)?\b|=>|->/.test(text);
      // An arrow may denote the return semester. Only periods strictly before that boundary are unambiguous.
      const inclusive = /den het\b/.test(text);
      const covered = range ? terms.filter(term => compareAcademicTerms(term, known[0]) >= 0
        && (inclusive ? compareAcademicTerms(term, known[1]) <= 0 : compareAcademicTerms(term, known[1]) < 0)) : known;
      return { from: [...known].sort(compareAcademicTerms)[0], to: null, explicit: true,
        appliesToTermIds: covered.map(term => term.id), basis: range && !inclusive ? "BOUNDARY_REVIEW" as const : "EXPLICIT" as const, reprieveTermIds: [] as string[] };
    }
    const year = text.match(/\b(?:nh|nam hoc)\s*(\d{4})\s*-\s*(\d{4})/);
    if (year) {
      const covered = terms.filter(term => !term.isSummer && term.academicYearCode === `${year[1]}-${year[2]}`).sort(compareAcademicTerms);
      return { from: covered[0], to: null, explicit: true, appliesToTermIds: covered.map(term => term.id), basis: "EXPLICIT" as const, reprieveTermIds: [] as string[] };
    }
  }
  return { from, to, explicit: false, appliesToTermIds: null, basis: "RECORDED_TERM_ONLY" as const, reprieveTermIds: [] as string[] };
}

/** Signed transfers into the School that still stand, earliest effect first: the student's own admission. */
export function incomingTransfers(decisions: StandingDecision[], terms: StandingTerm[], now = new Date()) {
  return decisions.flatMap(decision => {
    const title = normalized(`${decision.typeName} ${decision.name} ${decision.fullText || ""}`);
    if (!/tiep nhan chuyen truong|chuyen truong den/.test(title) || isRevokedStandingDecision(decision)
      || !decision.number.trim() || !decision.signedAt || !Number.isFinite(Date.parse(decision.signedAt)) || Date.parse(decision.signedAt) > now.getTime()) return [];
    const term = standingDecisionPeriod(decision, terms).from;
    return term ? [{ decision, term }] : [];
  }).sort((a, b) => compareAcademicTerms(a.term, b.term));
}

/** A term before the student's own transfer into the School is not theirs to answer for. */
export function isBeforeTransferArrival(term: StandingTerm, decisions: StandingDecision[], terms: StandingTerm[], now = new Date()) {
  const arrival = incomingTransfers(decisions, terms, now)[0]?.term;
  return Boolean(arrival && compareAcademicTerms(term, arrival) < 0);
}

/** An individual signed admission can establish the first main semester even
 * when the administrative cohort predates that student's arrival. */
export function resolveFirstMainSemester(source: StandingSources | undefined, firstRecordedTermId?: string): boolean | null {
  if (!source) return null;
  if (firstRecordedTermId) return firstRecordedTermId === source.assessmentTermId;
  if (!source.summaryPresent || source.registeredOfferings <= 0 && !(source.summaryRegisteredCredits! > 0)) return null;
  const assessment = source.terms.find(term => term.id === source.assessmentTermId);
  if (!assessment || assessment.isSummer) return null;
  const admissions = source.decisions.flatMap(decision => {
    const title = normalized(`${decision.typeName} ${decision.name} ${decision.fullText || ""}`);
    if (!/tiep nhan chuyen truong|chuyen truong den/.test(title) || isRevokedStandingDecision(decision)
      || !decision.number.trim() || !decision.signedAt || !Number.isFinite(Date.parse(decision.signedAt)) || Date.parse(decision.signedAt) > Date.now()) return [];
    const from = standingDecisionPeriod(decision, source.terms).from;
    return from && !from.isSummer && compareAcademicTerms(from, assessment) <= 0 ? [from] : [];
  }).sort(compareAcademicTerms);
  return admissions.length ? admissions[0].id === assessment.id : null;
}

/** Approved leave stays paused until a signed return decision takes effect.
 * The stated end of leave prompts verification; it never substitutes for return. */
export function resolveStudySuspensions(decisions: StandingDecision[], terms: StandingTerm[], now = new Date()) {
  const events = decisions.flatMap(decision => {
    const effect = standingDecisionEffect(decision);
    if (!["APPROVED_LEAVE", "RETURNED"].includes(effect || "") || !decision.signedAt || Date.parse(decision.signedAt) > now.getTime()) return [];
    const { from } = standingDecisionPeriod(decision, terms, effect);
    return from ? [{ decision, effect, from }] : [];
  }).sort((a, b) => compareAcademicTerms(a.from, b.from) || String(a.decision.signedAt).localeCompare(String(b.decision.signedAt)) || a.decision.id.localeCompare(b.decision.id));
  const intervals: Array<{ decisionId: string; decisionNumber: string; fromYear: string; fromTerm: number; effectiveAt: Date;
    returnDecisionId: string | null; returnYear: string | null; returnTerm: number | null; returnEffectiveAt: Date | null }> = [];
  for (const event of events) {
    const signed = new Date(event.decision.signedAt!);
    const effectiveAt = event.from.startDate && new Date(event.from.startDate) > signed ? new Date(event.from.startDate) : signed;
    if (event.effect === "APPROVED_LEAVE") intervals.push({ decisionId: event.decision.id, decisionNumber: event.decision.number,
      fromYear: event.from.academicYearCode, fromTerm: event.from.termOrder, effectiveAt,
      returnDecisionId: null, returnYear: null, returnTerm: null, returnEffectiveAt: null });
    else for (const interval of intervals.filter(item => !item.returnDecisionId)) {
      interval.returnDecisionId = event.decision.id; interval.returnYear = event.from.academicYearCode;
      interval.returnTerm = event.from.termOrder; interval.returnEffectiveAt = effectiveAt;
    }
  }
  return intervals;
}

/** Main terms a set of decisions marks as warned, appealed or on approved leave. */
export function studentWarningTermSets(decisions: StandingDecision[], terms: StandingTerm[], now = new Date()) {
  const official = new Set<string>(), appealed = new Set<string>(), leave = new Set<string>();
  const mainIds = new Set(terms.filter(term => !term.isSummer).map(term => term.id));
  const add = (target: Set<string>, id: string) => { if (mainIds.has(id)) target.add(id); };
  for (const decision of decisions) {
    const effect = standingDecisionEffect(decision);
    if (!effect || Date.parse(decision.signedAt!) > now.getTime()) continue;
    const period = standingDecisionPeriod(decision, terms, effect);
    if (effect === "ACADEMIC_WARNING" && period.from) add(official, period.from.id);
    if (effect === "REPRIEVE" && period.from) add(appealed, period.from.id);
    for (const id of period.reprieveTermIds) add(appealed, id);
    if (effect === "APPROVED_LEAVE") for (const id of period.appliesToTermIds || []) add(leave, id);
  }
  for (const interval of resolveStudySuspensions(decisions, terms, now)) {
    for (const term of terms) {
      const started = term.academicYearCode > interval.fromYear || term.academicYearCode === interval.fromYear && term.termOrder >= interval.fromTerm;
      const returned = interval.returnYear !== null && (term.academicYearCode > interval.returnYear
        || term.academicYearCode === interval.returnYear && term.termOrder >= interval.returnTerm!);
      if (started && !returned) add(leave, term.id);
    }
  }
  return { official, appealed, leave };
}

/** TB 1270 moved full-time programmes to two consecutive warnings; others keep QĐ600's third. */
export function sequenceThreshold(studyType: string, term: { academicYearCode: string; termOrder: number }): 2 | 3 {
  return normalized(studyType) === "chinh quy" ? dismissalThreshold(term) : 3;
}

/** `current` is the finalized Article 18 result of the assessment term, when one exists. */
export function assessAcademicStanding(source: StandingSources, current?: { outcome: RegulatoryOutcome }): StandingAssessment {
  const termById = new Map(source.terms.map(term => [term.id, term]));
  const assessment = termById.get(source.assessmentTermId);
  const applicable = Boolean(assessment && assessment.academicYearCode === "2024-2025" && assessment.termOrder === 2 && !assessment.isSummer
    && ["K45", "K46", "K47", "K48"].includes(source.cohortCode.toUpperCase()) && normalized(source.studyType) === "chinh quy");
  const result: StandingAssessment = { excluded: false, exemption: null, notice1270Applicable: applicable,
    consecutiveOfficialWarnings: 0, officialWarningCount: 0, absenceEvidence: source.registeredOfferings > 0 || (source.summaryRegisteredCredits ?? 0) > 0
      ? "REGISTERED" : source.summaryPresent && source.summaryRegisteredCredits === 0 ? "CONFIRMED_ZERO" : "UNVERIFIED",
    appealStatus: "NOT_ASSESSED", warningSequence: null, rules: [] };
  if (!assessment || assessment.isSummer) return result;
  if (source.beforeAdmission || assessment.beforeAdmission) { result.excluded = true; return result; }
  // Incoming transfer is an individual admission boundary, not an exemption
  // from later study. A cohort's earlier semesters are not this student's
  // missing registrations before their signed admission to the School.
  const arrival = incomingTransfers(source.decisions, source.terms)[0]?.term;
  if (arrival && compareAcademicTerms(assessment, arrival) < 0) { result.excluded = true; return result; }
  const decisions = source.decisions.flatMap(decision => {
    const effect = standingDecisionEffect(decision);
    const period = standingDecisionPeriod(decision, source.terms, effect);
    const from = period.from;
    const recorded = termById.get(decision.termId);
    const to = period.to;
    if (!effect || !from || !recorded || (!period.explicit && compareAcademicTerms(recorded, assessment) > 0) || compareAcademicTerms(from, assessment) > 0
      || Date.parse(decision.signedAt!) > Date.now()
      || (decision.review?.toTermId && !to)) return [];
    return [{ decision, effect, from, to, period }];
  }).sort((a, b) => compareAcademicTerms(a.from, b.from) || String(a.decision.signedAt).localeCompare(String(b.decision.signedAt)) || a.decision.id.localeCompare(b.decision.id));
  let exemption: typeof decisions[number] | null = null;
  for (const item of decisions) {
    if (item.effect === "RETURNED") { exemption = null; continue; }
    if (item.effect === "LEFT_PROGRAM") exemption = item;
    if (item.effect === "APPROVED_LEAVE" && (item.period.appliesToTermIds ? item.period.appliesToTermIds.includes(assessment.id)
      : !item.to ? item.from.id === assessment.id : compareAcademicTerms(assessment, item.to) <= 0)
      && exemption?.effect !== "LEFT_PROGRAM") exemption = item;
  }
  const suspension = resolveStudySuspensions(source.decisions, source.terms).filter(item =>
    (item.fromYear < assessment.academicYearCode || item.fromYear === assessment.academicYearCode && item.fromTerm <= assessment.termOrder)
    && (!item.returnYear || item.returnYear > assessment.academicYearCode || item.returnYear === assessment.academicYearCode && item.returnTerm! > assessment.termOrder)).at(-1);
  if (suspension && exemption?.effect !== "LEFT_PROGRAM") {
    result.excluded = true;
    result.exemption = { decisionId: suspension.decisionId, number: suspension.decisionNumber, effect: "APPROVED_LEAVE", reason: "Đang nghỉ học tạm thời; chờ quyết định tiếp nhận học lại có hiệu lực." };
    return result;
  }
  if (exemption?.effect === "APPROVED_LEAVE") exemption = null;
  if (exemption) {
    result.exemption = { decisionId: exemption.decision.id, number: exemption.decision.number, effect: exemption.effect,
      reason: exemption.decision.review?.reason || exemption.decision.name };
    // Leave excuses absence, not real failing grades earned while registered.
    result.excluded = exemption.effect === "LEFT_PROGRAM" || result.absenceEvidence !== "REGISTERED";
  }
  if (result.excluded) return result;
  // The dismissal line is the current rule for full-time study; TB1270's appeal review stays on its own batch.
  const sequenceLimit = sequenceThreshold(source.studyType, assessment);
  const noticeReference = sequenceLimit === 2 ? "TB1270-DHDL-2024-2025-HKII" : null;
  const add = (ruleCode: Qd600RuleEvaluation["ruleCode"], explanation: string, observedValue: number | null, thresholdValue: number | null,
    triggered: boolean, dataStatus: Qd600RuleEvaluation["dataStatus"], reference: string | null = null) => {
    result.rules.push({ ruleCode, sourceType: "OPERATIONAL", evaluationStatus: dataStatus === "INSUFFICIENT" && !triggered ? "NOT_EVALUATED" : "EVALUATED",
      dataStatus, observedValue, thresholdValue, margin: null, isNearThreshold: false, isThresholdBreached: triggered, capabilityStatus: null,
      reasonCode: triggered || dataStatus === "INSUFFICIENT" ? ruleCode : null, explanation, riskLevel: triggered ? "RED" : "GREEN",
      regulatorySource: reference, articleRef: reference?.startsWith("TB1270") ? "Mục 2–3" : reference ? "Điều 18 khoản 2; Điều 19" : null });
  };
  if (!source.summaryPresent && source.termResultsExpected !== false) add("EARLY_MISSING_TERM_DATA", "Chưa có bảng tổng hợp học tập đúng chương trình trong kỳ xét và chưa có quyết định hợp lệ giải thích việc vắng dữ liệu. GVCN/CVHT cần ưu tiên xác minh đăng ký, tình trạng học hoặc lỗi dữ liệu nguồn. Không gán GPA bằng 0 và không kết luận sinh viên vi phạm học vụ.", null, null, true, "INSUFFICIENT");
  if (result.absenceEvidence !== "REGISTERED" && !result.exemption) {
    add("EARLY_NO_REGISTRATION", result.absenceEvidence === "CONFIRMED_ZERO"
      ? "Bảng tổng hợp ghi nhận 0 tín chỉ và chưa có học phần đăng ký hoặc quyết định giải thích hợp lệ. Ưu tiên liên hệ sinh viên, xác minh lý do chính đáng và thủ tục nghỉ học; chưa tự ban hành cảnh báo học vụ."
      : "Chưa ghi nhận đăng ký học phần. Cần xác minh dữ liệu nguồn và lý do với sinh viên; thiếu bản ghi chưa chứng minh sinh viên không đăng ký.", 0, 1, true,
      result.absenceEvidence === "CONFIRMED_ZERO" ? "COMPLETE" : "UNVERIFIED", noticeReference);
    const previous = termById.get(source.previousTermId || "");
    if (previous && !previous.beforeAdmission && source.previousRegisteredOfferings === 0 && !(source.previousRegisteredCredits! > 0)) {
      const previousAssessment = assessAcademicStanding({ ...source, assessmentTermId: previous.id, previousTermId: null,
        summaryPresent: source.previousSummaryPresent, registeredOfferings: source.previousRegisteredOfferings,
        summaryRegisteredCredits: source.previousRegisteredCredits });
      const confirmed = result.absenceEvidence === "CONFIRMED_ZERO" && source.previousSummaryPresent && source.previousRegisteredCredits === 0;
      if (!previousAssessment.excluded && !previousAssessment.exemption) add("EARLY_NO_REGISTRATION_CONSECUTIVE", confirmed && sequenceLimit === 2
        ? "Hai kỳ chính liền nhau không đăng ký học phần và chưa có quyết định nghỉ hợp lệ: thuộc diện buộc thôi học theo TB 1270, cần xét."
        : "Hai kỳ chính liền nhau chưa ghi nhận đăng ký học phần và chưa có quyết định nghỉ hợp lệ cho từng kỳ. Ưu tiên xử lý nguy cơ gián đoạn học; cần xác minh trước khi đối chiếu diện buộc thôi học.", 2, 2, true,
        confirmed ? "COMPLETE" : "UNVERIFIED", noticeReference);
    }
  }
  const mainTerms = source.terms.filter(term => !term.isSummer && compareAcademicTerms(term, assessment) <= 0).sort(compareAcademicTerms);
  const warnedTerms = new Set(decisions.filter(item => item.effect === "ACADEMIC_WARNING" && !item.from.isSummer).map(item => item.from.id));
  result.officialWarningCount = warnedTerms.size;
  const reprieved = new Set(decisions.flatMap(item => item.effect === "REPRIEVE" && !item.from.isSummer ? [item.from.id] : item.period.reprieveTermIds)
    .filter(id => { const term = termById.get(id); return term && !term.isSummer && compareAcademicTerms(term, assessment) <= 0; }));
  const termSets = studentWarningTermSets(source.decisions, source.terms);
  const issuedTermIds = new Set([...(source.issuedWarningTermIds || []), ...termSets.official]);
  // Without a finalized result an undecided term cannot extend the streak; report it as of the latest decisions.
  const lastIssued = mainTerms.filter(term => issuedTermIds.has(term.id)).at(-1);
  // TB 1270: a term with confirmed zero registration and no explaining decision is itself a warning, so it is the term's expected one.
  const unregistered = Boolean(current) && sequenceLimit === 2 && result.absenceEvidence === "CONFIRMED_ZERO" && !result.exemption;
  const sequence = buildWarningSequence({ terms: source.terms,
    endTermId: current || issuedTermIds.has(assessment.id) ? assessment.id : lastIssued?.id || assessment.id,
    officialTermIds: termSets.official, issuedTermIds, leaveTermIds: termSets.leave, appealedTermIds: reprieved,
    endTermOutcome: unregistered ? "BREACHED" : current?.outcome, threshold: sequenceLimit });
  result.warningSequence = sequence;
  result.consecutiveOfficialWarnings = sequence.official;
  const unknown = sequence.level === 0 && sequence.insufficientTermIds.length > 0;
  // Across a term without evidence the provisional result is shown beside the decided count, not added to it.
  const unlinked = sequence.official > 0 && sequence.level < sequence.official + sequence.provisional;
  const provisionalText = !sequence.provisional ? "" : unlinked
    ? "; 1 dự kiến (hệ thống tính, chưa phải quyết định) chưa cộng dồn vì còn kỳ chưa đủ căn cứ ở giữa"
    : " + 1 dự kiến (hệ thống tính, chưa phải quyết định)";
  const counted = unknown && !sequence.official ? "chưa đủ căn cứ" : `${sequence.official} lần theo quyết định${provisionalText}`;
  // Only the School's decisions may place a student in the group; a system result is said to be expected.
  const decided = sequence.official >= sequenceLimit;
  const standingText = sequence.level < sequenceLimit ? "" : decided ? " Thuộc diện buộc thôi học, cần xét."
    : " Dự kiến thuộc diện buộc thôi học nếu tính cả kỳ chưa có quyết định.";
  add("ACADEMIC_WARNING_SEQUENCE_REVIEW", `Chuỗi cảnh báo: ${counted}. ${sequenceLimit === 2 ? "TB 1270/TB-ĐHĐL (06/08/2025) nêu từ 2 học kỳ liên tiếp." : "QĐ600 Điều 18 khoản 2(a) nêu quá 2 lần liên tiếp (từ 3)."} Từ 2 kỳ cần ưu tiên hỗ trợ; không đếm màu cảnh báo nội bộ hoặc các lần chạy lại cùng kỳ.${standingText}`, unknown ? null : sequence.level, sequenceLimit, sequence.level >= 2, "PARTIAL", noticeReference || "QD600-DHDL-2021");
  const afterReprieve = reprieved.has(source.previousTermId || "") && sequence.level >= sequenceLimit;
  if (afterReprieve) add("ACADEMIC_REPRIEVE_FOLLOWUP", sequenceLimit === 2
    ? `Đã được cứu xét kỳ chính liền trước và ${decided ? "" : "dự kiến "}tiếp tục thuộc diện buộc thôi học, cần đối chiếu hồ sơ với Phòng CTSV; cứu xét không được coi là miễn mọi nguy cơ ở kỳ sau.`
    : "Đã có quyết định cứu xét ở kỳ chính liền trước và tiếp tục đạt mốc cần rà soát diện buộc thôi học. Cần đối chiếu hồ sơ với Phòng CTSV; cứu xét không được coi là miễn mọi nguy cơ ở kỳ sau.", 1, 1, true, "PARTIAL", noticeReference);
  if (applicable) {
    result.appealStatus = result.absenceEvidence === "CONFIRMED_ZERO" && !result.exemption ? "NO_REGISTRATION"
      : reprieved.has(source.previousTermId || "") && [...reprieved].some(id => mainTerms.findIndex(term => term.id === id) === mainTerms.length - 3)
        ? "REPEATED_REPRIEVE" : "NEEDS_REVIEW";
    add("ACADEMIC_APPEAL_ELIGIBILITY_REVIEW", result.appealStatus === "NO_REGISTRATION"
      ? "TB1270 lưu ý không giải quyết đơn cứu xét cho sinh viên không đăng ký học phần. Cần xác minh lý do và quyết định nghỉ hợp lệ; không tự bảo đảm được cứu xét."
      : "TB1270 yêu cầu đối chiếu lần thuộc diện buộc thôi học, lịch sử cứu xét và việc cải thiện kết quả. Đơn cứu xét lần đầu hoặc cam kết phải được đơn vị có thẩm quyền xem xét; không tự phê duyệt từ mức cảnh báo.", null, null, false, "INSUFFICIENT", "TB1270-DHDL-2024-2025-HKII");
  }
  return result;
}
