import assert from "node:assert/strict";
import test from "node:test";
import { assessAcademicStanding, standingDecisionEffect, standingDecisionPeriod, resolveFirstMainSemester, type StandingSources, type StandingDecision } from "../lib/services/academic-standing-rules";
import { buildStudentWarningSequence } from "../lib/services/student-warning-sequence";
import { readStandingReview, isBeforeCohortAdmission, verifyAcademicStandingDecision, loadAcademicStandingSources } from "../lib/services/academic-standing";
import { evaluateQd600Article18 } from "../lib/services/academic-warning-qd600-rules";
import { createQd600PolicyDefinition } from "../lib/services/academic-warning-policy";
import { createAcademicWarningCapabilitySnapshot, createQd600StudentCapabilityData } from "../lib/services/academic-warning-capabilities";
import { regulatoryAssessment } from "../lib/services/warning-regulatory-assessment";
import { prisma } from "../lib/prisma";
import { comparableStandingSources, sameStandingSources } from "../lib/services/academic-warning-evidence";

const terms = ["2023-2024", "2024-2025", "2025-2026"].flatMap(year => [1, 2].map(order => ({
  id: `${year}:${order}`, academicYearId: year, academicYearCode: year, termOrder: order, isSummer: false, label: `${year}:${order}`,
})));
function source(overrides: Partial<StandingSources> = {}): StandingSources {
  return { assessmentTermId: "2024-2025:2", previousTermId: "2024-2025:1", summaryPresent: false,
    registeredOfferings: 0, summaryRegisteredCredits: null, previousSummaryPresent: true, previousRegisteredCredits: 18,
    previousRegisteredOfferings: 6, cohortCode: "K48", studyType: "Chính quy", assessmentDate: "2025-06-30",
    terms, decisions: [], ...overrides };
}
function decision(effect: string, overrides: Partial<StandingDecision> = {}): StandingDecision {
  return { id: "decision", termId: "2024-2025:2", number: "100/QĐ-ĐHDL", signedAt: "2025-08-06", name: effect, typeName: effect, ...overrides };
}
const codes = (s: StandingSources) => assessAcademicStanding(s).rules.filter(rule => rule.isThresholdBreached).map(rule => rule.ruleCode);

test("a separate signed cancellation accepts verified return without erasing prior departure", () => {
  const left=decision("Thôi học", {id:"left",termId:"2024-2025:1",signedAt:"2024-09-01"});
  const cancellation=decision("Thu hồi quyết định", {id:"cancel",fullText:"Thu hồi quyết định 100/QĐ từ HK II, NH 2024-2025"});
  assert.equal(standingDecisionEffect(cancellation),null,"unverified cancellation must not guess a return effect");
  const verified={...cancellation,review:{effect:"RETURNED" as const,fromTermId:"2024-2025:2",toTermId:null,reason:"TEST explicit effective term",verifiedAt:"2025-08-06",verifiedBy:"TEST-reviewer"}};
  assert.equal(standingDecisionEffect(verified),"RETURNED");
  assert.equal(assessAcademicStanding(source({assessmentTermId:"2024-2025:1",decisions:[left,verified]})).excluded,true);
  assert.equal(assessAcademicStanding(source({decisions:[left,verified]})).excluded,false);
  assert.equal(standingDecisionEffect({...verified,fullText:"[Xóa quyết định 101/QĐ]"}),null,"a withdrawn cancellation remains unusable");
  assert.equal(standingDecisionEffect({...left,fullText:"Thu hồi quyết định 100/QĐ"}),null,"source withdrawal marker remains unusable");
});

test("explicit incoming and reprieve periods override a later recording bucket", () => {
  const incoming = decision("Tiếp nhận chuyển trường", { termId: "2025-2026:1", fullText: "Tiếp nhận chuyển trường HK II, NH 2024-2025" });
  assert.equal(standingDecisionPeriod(incoming, terms).from?.id, "2024-2025:2");
  assert.equal(assessAcademicStanding(source({ decisions: [incoming], registeredOfferings: 1 })).excluded, false);
  assert.equal(assessAcademicStanding(source({ assessmentTermId: "2024-2025:1", decisions: [incoming] })).excluded, true);
  const reprieve = decision("Cứu xét học vụ", { termId: "2025-2026:1", fullText: "Cứu xét học vụ HK I, NH 2024-2025" });
  assert.equal(standingDecisionPeriod(reprieve, terms).from?.id, "2024-2025:1");
});

test("individual signed transfer establishes first semester without guessing from old cohort", () => {
  const incoming = decision("Tiếp nhận chuyển trường", { termId: "2025-2026:1", fullText: "Tiếp nhận chuyển trường HK II, NH 2024-2025" });
  const s = source({ decisions: [incoming], summaryPresent: true, registeredOfferings: 1, cohortCode: "K44" });
  assert.equal(resolveFirstMainSemester(s), true);
  assert.equal(resolveFirstMainSemester({ ...s, assessmentTermId: "2025-2026:1" }), false);
  assert.equal(resolveFirstMainSemester(s, "2024-2025:1"), false, "prior study evidence is retained");
  for (const d of [{ ...incoming, signedAt: null }, { ...incoming, signedAt: "2099-01-01" }, { ...incoming, fullText: "Thu hồi quyết định 100/QĐ" }]) {
    assert.equal(resolveFirstMainSemester({ ...s, decisions: [d] }), null);
  }
  assert.equal(resolveFirstMainSemester({ ...s, decisions: [] }), null, "absence of prior data alone does not prove first term");
});

test("missing summaries become persisted high-priority risk without fabricating GPA or an academic sanction", () => {
  const standing = source();
  assert.ok(codes(standing).includes("EARLY_MISSING_TERM_DATA"));
  assert.equal(assessAcademicStanding(standing).absenceEvidence, "UNVERIFIED");
  const result = evaluateQd600Article18({ policyDefinition: createQd600PolicyDefinition(),
    capabilities: createAcademicWarningCapabilitySnapshot({ debtVerified: true }),
    capabilityData: createQd600StudentCapabilityData({ assessmentTermId: standing.assessmentTermId, attempts: [], cumulativeCredits: null, isFirstMainSemester: null }),
    termGpa4: null, cumulativeGpa4: null, termKind: "MAIN", academicStandingSources: standing });
  assert.equal(result.businessStatus, "HIGH_RISK");
  assert.equal(regulatoryAssessment(result.rules), "UNRESOLVED");
  assert.equal(result.rules.find(rule => rule.ruleCode === "QD600_TERM_GPA")?.observedValue, null);
  assert.equal(result.rules.find(rule => rule.ruleCode === "EARLY_MISSING_TERM_DATA")?.sourceType, "OPERATIONAL");
});

test("no summary, confirmed zero registration and actual registration are separate facts", () => {
  assert.equal(assessAcademicStanding(source({ summaryPresent: true, summaryRegisteredCredits: 0 })).absenceEvidence, "CONFIRMED_ZERO");
  assert.equal(assessAcademicStanding(source({ registeredOfferings: 1 })).absenceEvidence, "REGISTERED");
  assert.equal(codes(source({ registeredOfferings: 1 })).includes("EARLY_NO_REGISTRATION"), false);
  assert.equal(codes(source({ registeredOfferings: 1 })).includes("EARLY_MISSING_TERM_DATA"), true);
  assert.equal(codes(source({ registeredOfferings: 1, termResultsExpected: false })).includes("EARLY_MISSING_TERM_DATA"), false);
});

test("a signed leave freezes assessment from its effective term until a return decision, including late-issued decisions", () => {
  const leave = decision("Nghỉ học tạm thời");
  assert.equal(assessAcademicStanding(source({ decisions: [leave] })).excluded, true);
  assert.equal(assessAcademicStanding(source({ decisions: [leave], summaryPresent: true, summaryRegisteredCredits: 0 })).excluded, true);
  assert.equal(assessAcademicStanding(source({ decisions: [leave], registeredOfferings: 1 })).excluded, true);
  assert.equal(assessAcademicStanding(source({ decisions: [leave], assessmentTermId: "2025-2026:1" })).excluded, true);
  const review = { effect: "APPROVED_LEAVE" as const, fromTermId: "2024-2025:1", toTermId: "2025-2026:1", reason: "Đối chiếu kỳ nghỉ theo quyết định đã ký", verifiedBy: "advisor", verifiedAt: "2025-08-07" };
  assert.equal(assessAcademicStanding(source({ decisions: [{ ...leave, review }], assessmentTermId: "2025-2026:1" })).excluded, true);
  assert.equal(assessAcademicStanding(source({ decisions: [{ ...leave, review }], assessmentTermId: "2025-2026:2" })).excluded, true);
});

test("unsigned, future, irrelevant and incoming-transfer decisions cannot excuse absence", () => {
  for (const invalid of [decision("Nghỉ học tạm thời", { number: "" }), decision("Nghỉ học tạm thời", { signedAt: null }),
    decision("Nghỉ học tạm thời", { signedAt: "2099-01-01" }), decision("Nghỉ học tạm thời", { termId: "2025-2026:1" }),
    decision("Tiếp nhận Chuyển trường"), decision("Quyết định khác"), decision("Khen thưởng", { name: "Khen thưởng sinh viên tránh bị thôi học" })]) {
    assert.equal(assessAcademicStanding(source({ decisions: [invalid] })).excluded, false);
  }
  assert.equal(standingDecisionEffect(decision("Quyết định khác")), null);
});

test("return-to-study restores monitoring; withdrawal remains effective in subsequent terms", () => {
  const leave = decision("Nghỉ học tạm thời", { termId: "2024-2025:1", signedAt: "2024-09-01" });
  const returned = decision("Tiếp nhận Nghỉ học tạm thời", { id: "return", signedAt: "2025-02-01" });
  assert.equal(assessAcademicStanding(source({ decisions: [leave, returned] })).excluded, false);
  assert.equal(assessAcademicStanding(source({ decisions: [decision("Thôi học")], assessmentTermId: "2025-2026:1" })).excluded, true);
});

test("explicit leave semesters override the source recording bucket; summer leave does not excuse HK2", () => {
  const timeline = [...terms, { id: "2024-2025:3", academicYearId: "2024-2025", academicYearCode: "2024-2025", termOrder: 3, isSummer: true, label: "HK3" }];
  const leave = decision("Nghỉ học tạm thời", { fullText: "Nghỉ học tạm thời(HK3, 2024-2025; HK1, 2025-2026) (Nghỉ 1 học kỳ)" });
  assert.equal(assessAcademicStanding(source({ terms: timeline, decisions: [leave] })).excluded, false);
  assert.equal(assessAcademicStanding(source({ terms: timeline, decisions: [leave], assessmentTermId: "2025-2026:1" })).excluded, true);
  assert.equal(assessAcademicStanding(source({ terms: timeline, decisions: [leave, decision("Tiếp nhận Nghỉ học tạm thời", { id: "returned", termId: "2025-2026:1", signedAt: "2025-08-07" })], assessmentTermId: "2025-2026:1" })).excluded, false);
});

test("the stated leave end or arrow boundary never automatically resumes monitoring", () => {
  const leave = decision("Nghỉ học tạm thời", { termId: "2024-2025:1", fullText: "Nghỉ học tạm thời(NH 2024-2025) (Nghỉ 2 học kỳ)" });
  assert.equal(assessAcademicStanding(source({ decisions: [leave] })).excluded, true);
  assert.equal(assessAcademicStanding(source({ decisions: [leave], assessmentTermId: "2025-2026:1" })).excluded, true);
  const ranged = { ...leave, fullText: "Nghỉ học tạm thời(HK1, 2024-2025 đến hết HK1, 2025-2026)" };
  assert.equal(assessAcademicStanding(source({ decisions: [ranged], assessmentTermId: "2025-2026:1" })).excluded, true);
  const arrow = { ...leave, fullText: "Nghỉ học tạm thời(HK1, 2024-2025 => HK1, 2025-2026)" };
  assert.equal(assessAcademicStanding(source({ decisions: [arrow] })).excluded, true);
  assert.equal(assessAcademicStanding(source({ decisions: [arrow], assessmentTermId: "2025-2026:1" })).excluded, true);
  assert.equal(standingDecisionPeriod(arrow, terms).basis, "BOUNDARY_REVIEW");
});

test("source-deleted decisions never excuse absence, even with stale verified metadata", () => {
  const revoked = decision("Nghỉ học tạm thời", { fullText: "[Xóa quyết định 931/QĐ-ĐHDL]" });
  assert.equal(standingDecisionEffect(revoked), null);
  assert.equal(assessAcademicStanding(source({ decisions: [revoked] })).excluded, false);
  assert.equal(standingDecisionEffect({ ...revoked, review: { effect: "APPROVED_LEAVE", fromTermId: revoked.termId, toTermId: revoked.termId, reason: "Old review", verifiedAt: "2025-08-06", verifiedBy: "advisor" } }), null);
});

test("generic decision types recognize anchored academic warnings and correctly separate reprieve terms", () => {
  const previous = decision("Quyết định khác", { id: "older", termId: "2024-2025:2", fullText: "Cảnh báo học vụ(HK1, NH 2024-2025)" });
  const now = decision("Quyết định khác", { termId: "2025-2026:1", fullText: "Cảnh báo học vụ(HK 2, 2024-2025 - Cứu xét HKI, 2025-2026)" });
  assert.equal(standingDecisionEffect(now), "ACADEMIC_WARNING");
  const assessed = assessAcademicStanding(source({ registeredOfferings: 1, decisions: [previous, now] }));
  assert.equal(assessed.consecutiveOfficialWarnings, 2);
  assert.equal(assessed.officialWarningCount, 2);
  assert.deepEqual(standingDecisionPeriod(now, terms).reprieveTermIds, ["2025-2026:1"]);
  assert.equal(standingDecisionEffect(decision("Quyết định khác", { fullText: "Khen thưởng (không thuộc diện cảnh báo học vụ)" })), null);
});

test("two absent terms are not inferred before admission and an approved preceding leave breaks the absence sequence", () => {
  const absent = source({ previousSummaryPresent: false, previousRegisteredCredits: null, previousRegisteredOfferings: 0 });
  assert.ok(codes(absent).includes("EARLY_NO_REGISTRATION_CONSECUTIVE"));
  assert.equal(assessAcademicStanding(absent).rules.find(rule => rule.ruleCode === "EARLY_NO_REGISTRATION_CONSECUTIVE")?.dataStatus, "UNVERIFIED");
  assert.equal(codes({ ...absent, terms: terms.map(term => ({ ...term, beforeAdmission: term.id === absent.previousTermId })) }).includes("EARLY_NO_REGISTRATION_CONSECUTIVE"), false);
  assert.equal(codes({ ...absent, decisions: [decision("Nghỉ học tạm thời", { termId: absent.previousTermId! })] }).includes("EARLY_NO_REGISTRATION_CONSECUTIVE"), false);
  assert.equal(assessAcademicStanding({ ...absent, beforeAdmission: true }).excluded, true);
  assert.equal(isBeforeCohortAdmission("2024-2025", "Khóa 49 (2025-2029)"), true);
  assert.equal(isBeforeCohortAdmission("2025-2026", "Khóa 49 (2025-2029)"), false);
});

test("dismissal follows TB1270 from HK2 2024-2025 while its appeal review stays on that batch", () => {
  const warnings = [decision("Cảnh báo học tập", { id: "prior", termId: "2024-2025:1" }), decision("Cảnh báo học tập"), decision("Cảnh báo học tập", { id: "duplicate" })];
  assert.equal(assessAcademicStanding(source({ summaryPresent: true, registeredOfferings: 1, decisions: warnings })).consecutiveOfficialWarnings, 2);
  for (const [over, threshold, batch] of [
    [{}, 2, true], [{ cohortCode: "K49" }, 2, false], [{ assessmentTermId: "2025-2026:2" }, 2, false],
    [{ studyType: "Vừa làm vừa học" }, 3, false], [{ assessmentTermId: "2024-2025:1" }, 3, false],
  ] as const) {
    const assessed = assessAcademicStanding(source({ summaryPresent: true, registeredOfferings: 1, decisions: warnings, ...over }));
    assert.equal(assessed.rules.find(rule => rule.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")?.thresholdValue, threshold);
    assert.equal(assessed.notice1270Applicable, batch);
    assert.equal(assessed.rules.some(rule => rule.ruleCode === "ACADEMIC_APPEAL_ELIGIBILITY_REVIEW"), batch);
  }
  assert.equal(assessAcademicStanding(source({ decisions: [decision("Buộc thôi học")] })).consecutiveOfficialWarnings, 0);
});

test("maximum training duration is excluded from warning criteria even with a verified expired deadline", () => {
  const result = assessAcademicStanding(source({ summaryPresent: true, summaryRegisteredCredits: 0 }));
  assert.equal(result.appealStatus, "NO_REGISTRATION");
  assert.equal(result.rules.some(rule => String(rule.ruleCode) === "ACADEMIC_STUDY_DURATION_REVIEW"), false);
  const reviewed = decision("Quyết định khác", { review: { effect: "STUDY_DEADLINE", fromTermId: "2024-2025:2", toTermId: null, reason: "Hạn theo hồ sơ", verifiedAt: "2025-08-07", verifiedBy: "advisor", studyDeadline: "2025-06-29" } });
  assert.equal(codes(source({ registeredOfferings: 1, summaryPresent: true, decisions: [reviewed] })).map(String).includes("ACADEMIC_STUDY_DURATION_REVIEW"), false);
  assert.equal(codes(source({ registeredOfferings: 1, summaryPresent: true, decisions: [reviewed], assessmentDate: null })).map(String).includes("ACADEMIC_STUDY_DURATION_REVIEW"), false);
  assert.equal(readStandingReview({ academicStandingReview: { effect: "APPROVED_LEAVE" } }), null);
});

test("verification requires a signed existing decision, an inclusive valid leave period and audited source metadata", async () => {
  const cleanups: Array<() => void> = [];
  const mock = (target: object, key: string, replacement: unknown) => { const record = target as Record<string, unknown>; const old = record[key]; record[key] = replacement; cleanups.push(() => { record[key] = old; }); };
  let updates = 0, audits = 0, revoked = false;
  mock(prisma.studentDecision, "findFirst", async (query: { where: { studentId: string } }) => { assert.equal(query.where.studentId, "student"); return { id: "decision", sDecisionNumber: "100/QĐ", sFullText: revoked ? "[Xóa quyết định 100/QĐ]" : "", sSignDate: new Date("2025-01-01"), updatedAt: new Date(), sourcePayload: { original: "preserved" } }; });
  mock(prisma.academicTerm, "findMany", async () => terms.map(term => ({ id: term.id, academicYearId: term.academicYearId, sTermOrder: term.termOrder, sIsSummer: false })));
  mock(prisma.academicYear, "findMany", async () => terms.map(term => ({ id: term.academicYearId, sYearCode: term.academicYearCode })));
  mock(prisma, "$transaction", async (callback: (tx: unknown) => Promise<unknown>) => callback({
    $executeRaw: async () => 0,
    student: { findMany: async () => [] },
    studentStudySuspension: { findMany: async () => [] },
    decisionType: { findMany: async () => [] },
    academicTerm: prisma.academicTerm,
    academicYear: prisma.academicYear,
    studentDecision: { findMany: async () => [], updateMany: async (query: { data: { sourcePayload: Record<string, unknown> } }) => { updates++; assert.equal(query.data.sourcePayload.original, "preserved"); assert.equal(readStandingReview(query.data.sourcePayload)?.verifiedBy, "advisor"); return { count: 1 }; } },
    auditLog: { create: async () => { audits++; } },
  }));
  const body = { decisionId: "decision", effect: "APPROVED_LEAVE", fromTermId: "2024-2025:2", toTermId: "2025-2026:1", reason: "Đã đối chiếu quyết định", verifiedBy: "forged-user" };
  try {
    for (const invalid of [{ ...body, reason: "" }, { ...body, toTermId: null }, { ...body, toTermId: "2024-2025:1" }, { ...body, effect: "STUDY_DEADLINE", studyDeadline: "2025-02-30" }]) await assert.rejects(verifyAcademicStandingDecision("student", invalid, "advisor"));
    assert.equal(updates, 0);
    revoked = true;
    await assert.rejects(verifyAcademicStandingDecision("student", body, "advisor"), (error: unknown) => (error as { code?: string }).code === "REVOKED_DECISION");
    assert.equal(updates, 0); assert.equal(audits, 0);
    revoked = false;
    await verifyAcademicStandingDecision("student", body, "advisor");
    assert.equal(updates, 1); assert.equal(audits, 1);
  } finally { cleanups.reverse().forEach(cleanup => cleanup()); }
});

test("a confirmed zero registration with no explaining decision is the term's own expected warning (TB 1270)", () => {
  const warned = decision("Cảnh báo học tập", { id: "w", termId: "2024-2025:1" });
  const absent = source({ summaryPresent: true, summaryRegisteredCredits: 0, registeredOfferings: 0, issuedWarningTermIds: ["2024-2025:1"], decisions: [warned] });
  const unresolved = { outcome: "UNRESOLVED" as const };
  const counted = assessAcademicStanding(absent, unresolved).warningSequence!;
  assert.deepEqual([counted.official, counted.provisional, counted.level, counted.status], [1, 1, 2, "DISMISSAL_RISK"]);
  const rule = assessAcademicStanding(absent, unresolved).rules.find(item => item.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")!;
  assert.match(rule.explanation, /1 lần theo quyết định \+ 1 dự kiến/);
  assert.match(rule.explanation, /Dự kiến thuộc diện buộc thôi học/, "the School's decision is still what makes it final");
  // No finalized result yet, so the term cannot be counted.
  assert.equal(assessAcademicStanding(absent).warningSequence!.provisional, 0);
  // A missing summary is not proof of absence.
  assert.equal(assessAcademicStanding({ ...absent, summaryPresent: false, summaryRegisteredCredits: null }, unresolved).warningSequence!.provisional, 0);
  // Real registrations, or a leave decision, are not an absence.
  assert.equal(assessAcademicStanding({ ...absent, registeredOfferings: 2 }, unresolved).warningSequence!.provisional, 0);
  const leave = decision("Nghỉ học tạm thời", { id: "leave", termId: "2024-2025:2" });
  assert.equal(assessAcademicStanding({ ...absent, decisions: [warned, leave] }, unresolved).warningSequence?.provisional ?? 0, 0);
  // Before TB 1270 the dismissal line was three warnings and absence was only a support signal.
  const before = source({ assessmentTermId: "2023-2024:2", previousTermId: "2023-2024:1", summaryPresent: true, summaryRegisteredCredits: 0,
    issuedWarningTermIds: ["2023-2024:1"], decisions: [decision("Cảnh báo học tập", { id: "old", termId: "2023-2024:1" })] });
  assert.equal(assessAcademicStanding(before, unresolved).warningSequence!.provisional, 0);
});

const streakSource = () => source({ assessmentTermId: "2025-2026:2", previousTermId: "2025-2026:1", registeredOfferings: 1, summaryPresent: true,
  issuedWarningTermIds: ["2024-2025:2", "2025-2026:1"],
  decisions: [decision("Cảnh báo học tập", { id: "a", termId: "2024-2025:2" }), decision("Cảnh báo học tập", { id: "b", termId: "2025-2026:1" })] });
const streakRule = (current?: { outcome: "BREACHED" | "NOT_BREACHED" | "UNRESOLVED" }) =>
  assessAcademicStanding(streakSource(), current).rules.find(rule => rule.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")!;

test("a run on an unissued term adds one provisional warning to the official streak", () => {
  assert.deepEqual([streakRule({ outcome: "BREACHED" }).observedValue, streakRule({ outcome: "BREACHED" }).thresholdValue], [3, 2]);
  assert.match(streakRule({ outcome: "BREACHED" }).explanation, /2 lần theo quyết định \+ 1 dự kiến/);
  assert.equal(streakRule({ outcome: "NOT_BREACHED" }).isThresholdBreached, false);
  assert.equal(assessAcademicStanding(streakSource(), { outcome: "NOT_BREACHED" }).consecutiveOfficialWarnings, 2);
  assert.equal(streakRule().observedValue, 2, "without a finalized result the decided streak stays visible");
});

test("missing evidence leaves the streak value empty instead of zero", () => {
  const rule = assessAcademicStanding(source({ registeredOfferings: 1, summaryPresent: true })).rules
    .find(item => item.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")!;
  assert.equal(rule.observedValue, null);
  assert.equal(rule.isThresholdBreached, false);
  assert.equal(rule.reasonCode, null, "an unknown streak alone is not a warning reason");
});

test("the article 18 evaluation feeds its own result into the streak", () => {
  const result = evaluateQd600Article18({ policyDefinition: createQd600PolicyDefinition(),
    capabilities: createAcademicWarningCapabilitySnapshot({ debtVerified: true }),
    capabilityData: createQd600StudentCapabilityData({ assessmentTermId: "2025-2026:2", attempts: [], cumulativeCredits: null, isFirstMainSemester: false }),
    termGpa4: 0.5, cumulativeGpa4: null, termKind: "MAIN", academicStandingSources: streakSource() });
  assert.equal(result.rules.find(rule => rule.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")?.observedValue, 3);
});

test("a saved run is not reported as changed only because issued terms were added later", () => {
  const live = { assessmentTermId: "t", issuedWarningTermIds: ["a"] };
  assert.deepEqual(comparableStandingSources({ assessmentTermId: "t" }, live), { assessmentTermId: "t" });
  assert.deepEqual(comparableStandingSources({ assessmentTermId: "t", issuedWarningTermIds: [] }, live), live);
});

test("a saved run is not reported as changed because a term is now written differently", () => {
  const term = (label: string) => ({ id: "t", termOrder: 2, label });
  const recorded = { assessmentTermId: "t", registeredOfferings: 3, terms: [term("HK02 (2025-2026)")] };
  assert.equal(sameStandingSources(recorded, { ...recorded, terms: [term("HK02 2025-2026")] }), true);
  // A figure that moved, or a term that appeared, is still a change.
  assert.equal(sameStandingSources(recorded, { ...recorded, registeredOfferings: 4 }), false);
  assert.equal(sameStandingSources(recorded, { ...recorded, terms: [term("HK02 2025-2026"), { id: "u", termOrder: 1, label: "HK01 2026-2027" }] }), false);
});

test("a run records only terms issued up to its assessment term", async context => {
  const cleanup: Array<() => void> = [];
  const mock = (target: object, key: string, value: unknown) => { const record = target as Record<string, unknown>, old = record[key]; record[key] = value; cleanup.push(() => { record[key] = old; }); };
  context.after(() => cleanup.reverse().forEach(restore => restore()));
  const stored = terms.map(term => ({ id: term.id, academicYearId: term.academicYearId, sTermOrder: term.termOrder, sIsSummer: false, sTermCode: `HK0${term.termOrder}`, startDate: null, endDate: null }));
  // Another student's decisions: one for an earlier term, one for a term after the assessment.
  const issued = (id: string, termId: string) => ({ id, studentId: "other", academicTermId: termId, decisionTypeId: 1, sDecisionNumber: id,
    sSignDate: new Date("2025-08-06"), sDecisionName: "Cảnh báo học vụ", sFullText: "", sourcePayload: {} });
  mock(prisma.academicTerm, "findMany", async () => stored);
  mock(prisma.academicYear, "findMany", async () => [...new Set(terms.map(term => term.academicYearId))].map(id => ({ id, sYearCode: id })));
  mock(prisma.cohort, "findUnique", async () => ({ sCohortCode: "K48", sCohortName: "" }));
  mock(prisma.trainingProgram, "findFirst", async () => ({ sStudyType: "Chính quy" }));
  mock(prisma.studentTermSummary, "findMany", async () => []);
  mock(prisma.studentCourseOffering, "findMany", async () => []);
  mock(prisma.studentDecision, "findMany", async (query: { where: { studentId?: unknown } }) =>
    query.where.studentId ? [] : [issued("past", "2024-2025:1"), issued("later", "2025-2026:2")]);
  mock(prisma.decisionType, "findMany", async () => [{ decisionTypeId: 1, decisionName: "Cảnh báo học vụ" }]);
  mock(prisma.auditLog, "findFirst", async () => null);
  const loaded = await loadAcademicStandingSources(["s"], "P", "2024-2025:2", "c");
  assert.deepEqual(loaded.get("s")?.issuedWarningTermIds, ["2024-2025:1"]);
});

test("a provisional term after a gap is not worded as part of the streak", () => {
  const gap = source({ assessmentTermId: "2025-2026:2", previousTermId: "2025-2026:1", registeredOfferings: 1, summaryPresent: true,
    issuedWarningTermIds: ["2024-2025:1", "2024-2025:2"],
    decisions: [decision("Cảnh báo học tập", { id: "a", termId: "2024-2025:1" }), decision("Cảnh báo học tập", { id: "b", termId: "2024-2025:2" })] });
  const rule = assessAcademicStanding(gap, { outcome: "BREACHED" }).rules.find(item => item.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")!;
  assert.equal(rule.observedValue, 1);
  assert.doesNotMatch(rule.explanation, /\+ 1 dự kiến/);
  assert.match(rule.explanation, /2 lần theo quyết định; 1 dự kiến \(hệ thống tính, chưa phải quyết định\) chưa cộng dồn vì còn kỳ chưa đủ căn cứ ở giữa/);
});

test("a decided streak and a provisional one are worded differently", () => {
  assert.match(streakRule().explanation, /Thuộc diện buộc thôi học, cần xét\./);
  const once = { ...streakSource(), issuedWarningTermIds: ["2025-2026:1"],
    decisions: [decision("Cảnh báo học tập", { id: "b", termId: "2025-2026:1" })] };
  const text = assessAcademicStanding(once, { outcome: "BREACHED" }).rules
    .find(rule => rule.ruleCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW")!.explanation;
  assert.match(text, /Dự kiến thuộc diện buộc thôi học nếu tính cả kỳ chưa có quyết định\./);
  assert.doesNotMatch(text, /Thuộc diện buộc thôi học, cần xét/);
});

test("a reprieved student reaching the line only provisionally is not described as already in the group", () => {
  const reprieve = decision("Cứu xét học vụ", { id: "r", termId: "2025-2026:1", fullText: "Cứu xét học vụ HK I, NH 2025-2026" });
  const followUp = (s: StandingSources, current?: { outcome: "BREACHED" }) => assessAcademicStanding(s, current).rules
    .find(rule => rule.ruleCode === "ACADEMIC_REPRIEVE_FOLLOWUP")!;
  const decided = followUp({ ...streakSource(), decisions: [...streakSource().decisions, reprieve] });
  assert.match(decided.explanation, /và tiếp tục thuộc diện buộc thôi học/);
  assert.equal(decided.regulatorySource, "TB1270-DHDL-2024-2025-HKII");
  const once = { ...streakSource(), issuedWarningTermIds: ["2025-2026:1"],
    decisions: [decision("Cảnh báo học tập", { id: "b", termId: "2025-2026:1" }), reprieve] };
  assert.match(followUp(once, { outcome: "BREACHED" }).explanation, /và dự kiến tiếp tục thuộc diện buộc thôi học/);
});

test("two terms without registration are in the dismissal group only when both zeros are confirmed", () => {
  const twice = (over: object) => assessAcademicStanding(source({ summaryPresent: true, summaryRegisteredCredits: 0,
    previousSummaryPresent: true, previousRegisteredOfferings: 0, previousRegisteredCredits: 0, ...over })).rules
    .find(rule => rule.ruleCode === "EARLY_NO_REGISTRATION_CONSECUTIVE")!.explanation;
  assert.match(twice({}), /thuộc diện buộc thôi học theo TB 1270, cần xét/);
  assert.doesNotMatch(twice({ previousSummaryPresent: false }), /thuộc diện/);
  assert.doesNotMatch(twice({ studyType: "Vừa làm vừa học" }), /thuộc diện/);
});

test("the profile chain uses the same line as the assessment", () => {
  const view = buildStudentWarningSequence({ terms, closedTermId: "2025-2026:1", systemResult: null,
    issuedTermIds: new Set(["2024-2025:2", "2025-2026:1"]), studentDecisions: streakSource().decisions });
  assert.deepEqual([view.sequence?.threshold, view.sequence?.status], [2, "DISMISSAL_RISK"]);
});
