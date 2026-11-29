import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";
import { NextRequest } from "next/server";
import {
  evaluateAcademicWarning,
  evaluateSummerMonitoring,
  warningPresentationState,
  normalizeWarningBusinessStatus,
} from "../lib/services/academic-warning-rules";
import {
  applyElectiveThreshold,
  evaluateCompletionPlan,
  evaluateProgress,
} from "../lib/services/training-progress";
import { hasInvalidUuidSegment, hasPermission, proxy, requiredPermission } from "../proxy";
import { checkLoginAttempt, clearLoginFailures, loginAttemptKey, recordLoginFailure } from "../lib/auth/login-rate-limit";
import { gradeImportRowKey, GradesService, parseCredits, parseDecimal, parseScore10, parseScore4 } from "../lib/services/grades";
import { parsePagination } from "../lib/utils/api-response";
import { AuthService } from "../lib/services/auth";
import { selectLatestReportingPeriod, summarizePersistedWarningResults } from "../lib/services/reports";
import { POST as loginRoute } from "../app/api/v1/auth/login/route";
import { POST as refreshRoute } from "../app/api/v1/auth/refresh/route";
import { signAccessToken } from "../lib/auth/jwt";
import { requireApiPermission } from "../lib/auth/authorize";
import { assertWarningActionTransition, parseWarningActionStatus } from "../lib/services/warning-actions";
import { ApiError } from "../lib/utils/api-error";
import { classifyConductScore, conductApproval, isSummerConductTerm } from "../lib/services/conduct";
import {
  ACADEMIC_TERM_CAPABILITIES,
  areConsecutiveMainTerms,
  buildAcademicTermLinks,
  isConfiguredSummerTermCode,
  latestMainTerm,
  normalizeAcademicTerms,
} from "../lib/academic-terms";
import {
  buildExportFileName,
  parseExportParameter,
  reportPdfBuffer,
  safeExportStem,
  workbookBuffer,
} from "../lib/services/export";
import { isApplicableGraduationRule, isExcludedFromGraduationCredits, resolveGraduationStatus } from "../lib/services/graduation-evaluations";
import { buildGraduationForecast, normalizeCourseCode } from "../lib/services/graduation-forecast";
import {
  evaluateStudentTrainingProgress,
  getStandardSemesterPlannedCredits,
} from "../lib/services/student-training-progress";
import { prisma } from "../lib/prisma";
import { studentScopeWhere, requireStudentPermission, classScopeWhere } from "../lib/auth/data-scope";
import { GET as getClassesRoute } from "../app/api/v1/classes/route";
import { GET as getClassDetailRoute } from "../app/api/v1/classes/[id]/route";
import { ExportService } from "../lib/services/export";
import type { Actor } from "../lib/auth/types";
import { GET as getWarningRunRoute } from "../app/api/v1/academic-warnings/runs/[runId]/route";
import { GET as getStudentWarningsRoute } from "../app/api/v1/academic-warnings/students/[studentId]/route";
import { PATCH as patchWarningActionRoute } from "../app/api/v1/academic-warnings/actions/[id]/route";
import {
  assertPolicyDefinitionMutable,
  assertPolicyExecutable,
  createAcademicWarningPolicySnapshot,
  createLegacyAdvisoryPolicyDefinition,
  createQd600PolicyDefinition,
  normalizeAcademicWarningPolicyInput,
  parseAcademicWarningPolicyDefinition,
  PolicyDefinitionError,
} from "../lib/services/academic-warning-policy";
import {
  calculateAssessmentTermFailedCredits,
  classifyQd600YearLevel,
  createAcademicWarningCapabilitySnapshot,
  createQd600StudentCapabilityData,
  unavailableAccumulatedDebtCreditCalculation,
  type AssessmentTermCourseAttempt,
} from "../lib/services/academic-warning-capabilities";
import {
  createQd600EvaluationSnapshot,
  evaluateQd600Article18,
  evaluateQd600ForCohort,
  LEGACY_SIGNAL_SOURCE_TYPES,
  QD600_EXECUTION_PROFILE,
  QD600_RULE_ENGINE_VERSION,
  type Qd600EvaluationResult,
  type Qd600RuleCode,
} from "../lib/services/academic-warning-qd600-rules";
import {
  AcademicWarningsService,
  projectQd600EvaluationForPersistence,
  resolveAcademicWarningExecutionProfile,
} from "../lib/services/academic-warnings";

const require = createRequire(import.meta.url);

const IDS = {
  student: "11111111-1111-4111-8111-111111111111",
  courseA: "22222222-2222-4222-8222-222222222222",
  courseB: "33333333-3333-4333-8333-333333333333",
  plan: "44444444-4444-4444-8444-444444444444",
  term: "55555555-5555-4555-8555-555555555555",
};

async function proxyAndCurrentAuthorization(request: NextRequest) {
  const response = await proxy(request);
  if (response.headers.get("x-middleware-next") !== "1") return response;
  const auth = await requireApiPermission(request);
  return auth.authorized ? response : auth.response;
}

function actorRows(actor: Actor) {
  return actor.grants.map(grant => ({ id: actor.userId, username: actor.username, full_name: actor.fullName,
    role_code: grant.role, data_scope: grant.scope, permission_code: grant.permission }));
}

function qd600Rule(result: Qd600EvaluationResult, ruleCode: Qd600RuleCode) {
  const rule = result.rules.find((item) => item.ruleCode === ruleCode);
  assert.ok(rule, `Missing ${ruleCode}`);
  return rule;
}

function evaluateQd600Fixture(input: {
  registeredCredits?: number;
  failedCredits?: number;
  cumulativeCredits?: number | null;
  cumulativeGpa4?: number | null;
  termGpa4?: number | null;
  isFirstMainSemester?: boolean | null;
  unresolvedGrade?: boolean;
  termKind?: "MAIN" | "SUMMER";
  creditDeficit?: number | null;
  progressDataStatus?: "COMPLETE" | "PARTIAL" | "INSUFFICIENT";
  legacySignalCodes?: Array<keyof typeof LEGACY_SIGNAL_SOURCE_TYPES>;
} = {}) {
  const registeredCredits = input.registeredCredits ?? 10;
  const failedCredits = input.failedCredits ?? 0;
  const attempts: AssessmentTermCourseAttempt[] = [];
  if (registeredCredits > 0) {
    if (failedCredits > 0) {
      attempts.push({
        offeringId: "failed",
        academicTermId: IDS.term,
        credits: failedCredits,
        scoreStatus: "graded",
        hasFinalGrade: true,
        isPass: false,
      });
    }
    if (registeredCredits - failedCredits > 0) {
      attempts.push({
        offeringId: "passed",
        academicTermId: IDS.term,
        credits: registeredCredits - failedCredits,
        scoreStatus: input.unresolvedGrade ? "pending" : "graded",
        hasFinalGrade: !input.unresolvedGrade,
        isPass: input.unresolvedGrade ? null : true,
      });
    }
  }
  return evaluateQd600Article18({
    policyDefinition: createQd600PolicyDefinition(),
    capabilities: createAcademicWarningCapabilitySnapshot(),
    capabilityData: createQd600StudentCapabilityData({
      cumulativeCredits: input.cumulativeCredits === undefined ? 70 : input.cumulativeCredits,
      assessmentTermId: IDS.term,
      attempts,
      isFirstMainSemester: input.isFirstMainSemester === undefined ? false : input.isFirstMainSemester,
    }),
    termGpa4: input.termGpa4 === undefined ? 2 : input.termGpa4,
    cumulativeGpa4: input.cumulativeGpa4 === undefined ? 2 : input.cumulativeGpa4,
    termKind: input.termKind || "MAIN",
    trainingProgress: {
      creditDeficit: input.creditDeficit === undefined ? 0 : input.creditDeficit,
      dataStatus: input.progressDataStatus || "COMPLETE",
      reasonCode: input.progressDataStatus && input.progressDataStatus !== "COMPLETE"
        ? "TRAINING_PROGRESS_DATA_INCOMPLETE"
        : null,
      runId: IDS.plan,
    },
    legacySignalCodes: input.legacySignalCodes,
  });
}

test("QD600 Rule Engine uses policy failed-credit threshold with an exclusive boundary", () => {
  const boundary = evaluateQd600Fixture({ registeredCredits: 10, failedCredits: 5 });
  const boundaryRule = qd600Rule(boundary, "QD600_FAILED_CREDIT_RATIO");
  assert.equal(boundaryRule.evaluationStatus, "EVALUATED");
  assert.equal(boundaryRule.observedValue, 0.5);
  assert.equal(boundaryRule.thresholdValue, 0.5);
  assert.equal(boundaryRule.isThresholdBreached, false);

  const breached = evaluateQd600Fixture({ registeredCredits: 10, failedCredits: 6 });
  const breachedRule = qd600Rule(breached, "QD600_FAILED_CREDIT_RATIO");
  assert.equal(breachedRule.observedValue, 0.6);
  assert.equal(breachedRule.isThresholdBreached, true);
  assert.equal(breached.businessStatus, "HIGH_RISK");
});

test("QD600 Rule Engine never converts partial or zero-denominator failed-credit data into normal", () => {
  const partial = evaluateQd600Fixture({ registeredCredits: 10, failedCredits: 5, unresolvedGrade: true });
  const partialRule = qd600Rule(partial, "QD600_FAILED_CREDIT_RATIO");
  assert.equal(partialRule.evaluationStatus, "NOT_EVALUATED");
  assert.equal(partialRule.dataStatus, "PARTIAL");
  assert.equal(partialRule.observedValue, null);

  const zero = evaluateQd600Fixture({ registeredCredits: 0, failedCredits: 0 });
  const zeroRule = qd600Rule(zero, "QD600_FAILED_CREDIT_RATIO");
  assert.equal(zeroRule.evaluationStatus, "NOT_EVALUATED");
  assert.equal(zeroRule.dataStatus, "INSUFFICIENT");
  assert.equal(zeroRule.reasonCode, "NO_REGISTERED_CREDITS");
});

test("QD600 Rule Engine applies cumulative GPA thresholds from policy for all year levels", () => {
  const cases = [
    { credits: 0, threshold: 1.2 },
    { credits: 35, threshold: 1.4 },
    { credits: 70, threshold: 1.6 },
    { credits: 105, threshold: 1.8 },
  ];
  for (const item of cases) {
    const boundary = qd600Rule(
      evaluateQd600Fixture({ cumulativeCredits: item.credits, cumulativeGpa4: item.threshold }),
      "QD600_CUMULATIVE_GPA_BY_YEAR",
    );
    assert.equal(boundary.thresholdValue, item.threshold);
    assert.equal(boundary.isThresholdBreached, false);

    const breached = qd600Rule(
      evaluateQd600Fixture({ cumulativeCredits: item.credits, cumulativeGpa4: item.threshold - 0.01 }),
      "QD600_CUMULATIVE_GPA_BY_YEAR",
    );
    assert.equal(breached.isThresholdBreached, true);
  }
});

test("QD600 advisory margin is separate from the regulatory cumulative GPA rule", () => {
  const atUpperBoundary = evaluateQd600Fixture({ cumulativeCredits: 70, cumulativeGpa4: 1.8 });
  assert.equal(qd600Rule(atUpperBoundary, "QD600_CUMULATIVE_GPA_NEAR_THRESHOLD").isNearThreshold, false);

  const near = evaluateQd600Fixture({ cumulativeCredits: 70, cumulativeGpa4: 1.79 });
  const nearRule = qd600Rule(near, "QD600_CUMULATIVE_GPA_NEAR_THRESHOLD");
  assert.equal(nearRule.sourceType, "ADVISORY");
  assert.equal(nearRule.margin, 0.2);
  assert.equal(nearRule.isNearThreshold, true);
  assert.equal(near.businessStatus, "MONITORING");

  const atThreshold = evaluateQd600Fixture({ cumulativeCredits: 70, cumulativeGpa4: 1.6 });
  assert.equal(qd600Rule(atThreshold, "QD600_CUMULATIVE_GPA_BY_YEAR").isThresholdBreached, false);
  assert.equal(qd600Rule(atThreshold, "QD600_CUMULATIVE_GPA_NEAR_THRESHOLD").isNearThreshold, true);

  const breached = evaluateQd600Fixture({ cumulativeCredits: 70, cumulativeGpa4: 1.59 });
  assert.equal(qd600Rule(breached, "QD600_CUMULATIVE_GPA_BY_YEAR").isThresholdBreached, true);
  assert.equal(qd600Rule(breached, "QD600_CUMULATIVE_GPA_NEAR_THRESHOLD").evaluationStatus, "NOT_APPLICABLE");
});

test("QD600 evaluates term GPA from the first-main-semester classification and keeps debt explicit", () => {
  const result = evaluateQd600Fixture();
  const term = qd600Rule(result, "QD600_TERM_GPA");
  const debt = qd600Rule(result, "QD600_ACCUMULATED_DEBT_CREDITS");
  assert.equal(term.evaluationStatus, "EVALUATED");
  assert.equal(term.thresholdValue, 1);
  const firstSemester = qd600Rule(
    evaluateQd600Fixture({ isFirstMainSemester: true, termGpa4: 0.79 }),
    "QD600_TERM_GPA",
  );
  assert.equal(firstSemester.thresholdValue, 0.8);
  assert.equal(firstSemester.isThresholdBreached, true);
  const unresolvedFirstTerm = qd600Rule(
    evaluateQd600Fixture({ isFirstMainSemester: null }),
    "QD600_TERM_GPA",
  );
  assert.equal(unresolvedFirstTerm.evaluationStatus, "NOT_EVALUATED");
  assert.equal(unresolvedFirstTerm.reasonCode, "FIRST_MAIN_SEMESTER_UNRESOLVED");
  assert.equal(debt.evaluationStatus, "NOT_EVALUATED");
  assert.equal(debt.reasonCode, "ACCUMULATED_DEBT_SEMANTICS_UNVERIFIED");
  assert.equal(debt.observedValue, null);

  const missingCredits = qd600Rule(
    evaluateQd600Fixture({ cumulativeCredits: null }),
    "QD600_CUMULATIVE_GPA_BY_YEAR",
  );
  assert.equal(missingCredits.evaluationStatus, "NOT_EVALUATED");
  assert.equal(missingCredits.reasonCode, "CUMULATIVE_CREDITS_MISSING_OR_INVALID");

  const missingGpa = qd600Rule(
    evaluateQd600Fixture({ cumulativeGpa4: null }),
    "QD600_CUMULATIVE_GPA_BY_YEAR",
  );
  assert.equal(missingGpa.evaluationStatus, "NOT_EVALUATED");
  assert.equal(missingGpa.reasonCode, "CUMULATIVE_GPA_MISSING");
});

test("QD600 summer evaluation does not merge or treat summer as a main term", () => {
  const result = evaluateQd600Fixture({ termKind: "SUMMER", failedCredits: 6, cumulativeGpa4: 1 });
  for (const ruleCode of ["QD600_FAILED_CREDIT_RATIO", "QD600_CUMULATIVE_GPA_BY_YEAR"] as const) {
    const rule = qd600Rule(result, ruleCode);
    assert.equal(rule.evaluationStatus, "NOT_EVALUATED");
    assert.equal(rule.reasonCode, "SUMMER_MAIN_TERM_MERGE_UNVERIFIED");
    assert.equal(rule.observedValue, null);
  }
});

test("QD600 aggregation preserves partial coverage while prioritizing actionable states", () => {
  const noTrigger = evaluateQd600Fixture({ cumulativeGpa4: 2 });
  assert.equal(noTrigger.businessStatus, "NORMAL");
  assert.deepEqual(noTrigger.regulatoryCoverage, {
    status: "PARTIAL",
    evaluatedRules: 3,
    totalRules: 4,
    notEvaluatedRuleCodes: ["QD600_ACCUMULATED_DEBT_CREDITS"],
  });

  const breach = evaluateQd600Fixture({ failedCredits: 6 });
  assert.equal(breach.businessStatus, "HIGH_RISK");
  assert.equal(breach.regulatoryCoverage.status, "PARTIAL");

  const contextual = evaluateQd600Fixture({ legacySignalCodes: ["REGISTRATION_BEHIND"] });
  assert.equal(contextual.businessStatus, "NORMAL");
  assert.deepEqual(contextual.legacySignalContext, [{
    reasonCode: "REGISTRATION_BEHIND",
    sourceType: "OPERATIONAL_SIGNAL",
  }]);
});

test("early warning classifies the CTĐT credit deficit at the 0-3, 4-11, and 12+ boundaries", () => {
  for (const creditDeficit of [0, 3]) {
    const result = evaluateQd600Fixture({ creditDeficit });
    assert.equal(result.businessStatus, "NORMAL");
    assert.equal(qd600Rule(result, "TRAINING_PROGRESS_CREDIT_DEFICIT").riskLevel, "GREEN");
  }
  for (const creditDeficit of [4, 11]) {
    const result = evaluateQd600Fixture({ creditDeficit });
    assert.equal(result.businessStatus, "MONITORING");
    assert.equal(qd600Rule(result, "TRAINING_PROGRESS_CREDIT_DEFICIT").riskLevel, "YELLOW");
  }
  const red = evaluateQd600Fixture({ creditDeficit: 12 });
  assert.equal(red.businessStatus, "HIGH_RISK");
  assert.equal(qd600Rule(red, "TRAINING_PROGRESS_CREDIT_DEFICIT").riskLevel, "RED");

  const incomplete = evaluateQd600Fixture({ creditDeficit: null, progressDataStatus: "PARTIAL" });
  const progressRule = qd600Rule(incomplete, "TRAINING_PROGRESS_CREDIT_DEFICIT");
  assert.equal(progressRule.evaluationStatus, "NOT_EVALUATED");
  assert.equal(incomplete.businessStatus, "NORMAL");

  const partialRed = evaluateQd600Fixture({ creditDeficit: 12, progressDataStatus: "PARTIAL" });
  const partialRedRule = qd600Rule(partialRed, "TRAINING_PROGRESS_CREDIT_DEFICIT");
  assert.equal(partialRedRule.evaluationStatus, "EVALUATED");
  assert.equal(partialRedRule.dataStatus, "PARTIAL");
  assert.equal(partialRed.businessStatus, "HIGH_RISK");

  const partialGreen = evaluateQd600Fixture({ creditDeficit: 3, progressDataStatus: "PARTIAL" });
  assert.equal(partialGreen.businessStatus, "NORMAL");
});

test("legacy evaluator signals carry semantic source metadata without becoming QD600 rules", () => {
  const result = evaluateAcademicWarning({
    student: {
      id: IDS.student,
      classId: null,
      cohortId: null,
      code: "SV001",
      name: "Sinh viên",
      classCode: "",
      className: "",
      programCode: "CNTT",
    },
    progress: { status: "fail", runId: IDS.plan },
    completion: { scheduleStatus: "behind_schedule", runId: IDS.courseA },
    summary: {
      termSummaryId: IDS.term,
      cumulativeSummaryId: IDS.courseB,
      registered: 15,
      termGPA4: 1,
      termGPA10: 2.5,
      cumulativeGPA4: 1,
      cumulativeGPA10: 2.5,
    },
    decisions: [{
      id: IDS.student,
      number: "QD-1",
      name: "Quyết định",
      fullText: "",
      signDate: null,
    }],
    conduct: { id: IDS.plan, score: 40, statusId: "1" },
    policy: { termGpaThreshold: 2, cumulativeGpaThreshold: 2, conductScoreThreshold: 50 },
  });
  assert.deepEqual(
    Object.fromEntries(result.reasons.map((reason) => [reason.reasonCode, reason.details.semanticSourceType])),
    {
      REGISTRATION_BEHIND: "OPERATIONAL_SIGNAL",
      PROGRAM_PROGRESS_BEHIND: "OPERATIONAL_SIGNAL",
      LOW_TERM_GPA: "ADVISORY",
      LOW_CUMULATIVE_GPA: "ADVISORY",
      LOW_CONDUCT_SCORE: "ADVISORY",
      ACADEMIC_WARNING_DECISION: "OFFICIAL_CONTEXT",
    },
  );
  assert.equal(result.reasonCount, 6);
});

test("QD600 evaluation snapshot records exact partial profile and regulatory provenance", () => {
  const policyDefinition = createQd600PolicyDefinition();
  const capabilities = createAcademicWarningCapabilitySnapshot();
  const result = evaluateQd600Fixture({ failedCredits: 6 });
  const snapshot = createQd600EvaluationSnapshot({
    policyId: IDS.plan,
    policyName: "QĐ600 Điều 18",
    policyVersion: 2,
    policyDefinition,
    capabilities,
    result,
  });
  assert.equal(snapshot.engineVersion, QD600_RULE_ENGINE_VERSION);
  assert.equal(snapshot.executionProfile, QD600_EXECUTION_PROFILE);
  assert.equal(snapshot.globalActivation, false);
  assert.equal(snapshot.policy.evaluationProfile, "QD600_ARTICLE_18");
  assert.equal(snapshot.policy.executionMode, "NOT_YET_ACTIVE_FOR_EVALUATION");
  assert.equal(snapshot.policy.policyVersion, 2);
  assert.deepEqual(snapshot.policy.policyDefinition, policyDefinition);
  assert.equal(snapshot.regulatoryCoverage.status, "PARTIAL");
  assert.equal(snapshot.capabilities.FIRST_TERM_DETECTION.status, "AVAILABLE");
  assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), snapshot);
});

test("QD600 persisted integration evaluates only explicitly configured cohort UUIDs", () => {
  assert.equal(resolveAcademicWarningExecutionProfile(), "LEGACY_SCALAR_RULES");
  assert.equal(resolveAcademicWarningExecutionProfile("LEGACY_SCALAR_RULES"), "LEGACY_SCALAR_RULES");
  assert.equal(resolveAcademicWarningExecutionProfile("QD600_PARTIAL_REGULATORY"), "QD600_PARTIAL_REGULATORY");

  const policyDefinition = createQd600PolicyDefinition({ applicableCohortIds: [IDS.courseB] });
  const baseInput = {
    policyDefinition,
    capabilities: createAcademicWarningCapabilitySnapshot(),
    capabilityData: createQd600StudentCapabilityData({
      cumulativeCredits: 70,
      assessmentTermId: IDS.term,
      attempts: [{
        offeringId: "passed",
        academicTermId: IDS.term,
        credits: 10,
        scoreStatus: "graded",
        hasFinalGrade: true,
        isPass: true,
      }],
      isFirstMainSemester: false,
    }),
    termGpa4: 2,
    cumulativeGpa4: 2,
    termKind: "MAIN" as const,
  };

  const applicable = evaluateQd600ForCohort({ ...baseInput, cohortId: IDS.courseB });
  assert.equal(applicable.applicability.status, "APPLICABLE");
  assert.ok(applicable.result);

  const outside = evaluateQd600ForCohort({ ...baseInput, cohortId: IDS.courseA });
  assert.deepEqual(outside, {
    applicability: { status: "NOT_APPLICABLE", reasonCode: "REGULATORY_POLICY_NOT_APPLICABLE" },
    result: null,
  });

  const unknown = evaluateQd600ForCohort({ ...baseInput, cohortId: null });
  assert.deepEqual(unknown, {
    applicability: { status: "UNRESOLVED", reasonCode: "REGULATORY_POLICY_COHORT_UNRESOLVED" },
    result: null,
  });
});

test("QD600 persistence projection stores business status, coverage, rules, and explanatory reasons", () => {
  const breached = projectQd600EvaluationForPersistence(evaluateQd600Fixture({
    registeredCredits: 10,
    failedCredits: 6,
  }));
  assert.equal(breached.businessStatus, "HIGH_RISK");
  assert.equal(breached.regulatoryCoverage, "PARTIAL");
  assert.equal(breached.maxSeverity, "high");
  assert.equal(breached.ruleResults.length, 6);
  assert.ok(breached.ruleResults.some((rule) =>
    rule.ruleCode === "QD600_TERM_GPA" && rule.evaluationStatus === "EVALUATED"));
  const failedReason = breached.reasons.find((reason) => reason.reasonCode === "FAILED_CREDIT_RATIO_THRESHOLD_BREACHED");
  assert.ok(failedReason);
  assert.equal(failedReason.sourceType, "REGULATORY");
  assert.equal(failedReason.details.observedValue, 0.6);
  assert.equal(failedReason.details.thresholdValue, 0.5);
  assert.equal(failedReason.details.articleRef, "Điều 18");

  const near = projectQd600EvaluationForPersistence(evaluateQd600Fixture({
    cumulativeCredits: 70,
    cumulativeGpa4: 1.79,
  }));
  assert.equal(near.businessStatus, "MONITORING");
  assert.equal(near.reasons[0].sourceType, "ADVISORY");

  const incomplete = projectQd600EvaluationForPersistence(evaluateQd600Fixture({ registeredCredits: 0 }));
  assert.equal(incomplete.regulatoryCoverage, "PARTIAL");
  assert.ok(incomplete.ruleResults.some((rule) =>
    rule.ruleCode === "QD600_FAILED_CREDIT_RATIO" && rule.evaluationStatus === "NOT_EVALUATED"));
});

test("reports honor persisted QD600 business status instead of recomputing classification", () => {
  const summary = summarizePersistedWarningResults([{
    studentId: IDS.student,
    maxSeverity: "none",
    reasonCount: 0,
    dataError: "qd600_regulatory_coverage_partial",
    businessStatus: "VERIFY_REQUIRED",
    termGpa4: 4,
    cumulativeGpa4: 4,
  }]);
  assert.equal(summary.high, 1);
  assert.equal(summary.medium, 0);
  assert.equal(summary.evaluated, 1);
});

test("AcademicWarningRun persists QD600 profile, student rules, coverage, and reason evidence", async () => {
  const cleanups: Array<() => void> = [];
  cleanups.push(mockDelegateMethod(prisma.student, "findMany", async () => []));
  cleanups.push(mockDelegateMethod(prisma.auditLog, "findFirst", async () => null));
  cleanups.push(mockDelegateMethod(prisma.trainingProgram, "findMany", async () => [{ id: IDS.student, sProgramCode: "CNTT" }]));
  // This fixture has no live progress/departure records. Keep all persistence mocked.
  cleanups.push(mockDelegateMethod(prisma.student, "findFirst", async () => null));
  const policyDefinition = createQd600PolicyDefinition({ applicableCohortIds: [IDS.courseB] });
  const queryResults: unknown[][] = [
    [{ id: IDS.plan }],
    [{ id: IDS.courseA }],
    [{
      id: IDS.student,
      class_uuid: IDS.courseA,
      cohort_uuid: IDS.courseB,
      s_student_id: "SV001",
      s_full_name: "Sinh viên QĐ600",
      class_code: "CLASS-A",
      class_name: "Lớp A",
      program_code: "CNTT",
    }, {
      id: IDS.plan, class_uuid: IDS.courseA, cohort_uuid: IDS.courseB,
      s_student_id: "MISSING", s_full_name: "Missing summary", class_code: "CLASS-A", class_name: "Lớp A", program_code: "CNTT",
    }, {
      id: IDS.courseB, class_uuid: IDS.courseA, cohort_uuid: IDS.courseB,
      s_student_id: "LEAVE", s_full_name: "Approved leave", class_code: "CLASS-A", class_name: "Lớp A", program_code: "CNTT",
    }],
    [{ student_id: IDS.student, status: "pass" }],
    [{
      student_id: IDS.student,
      schedule_status: "on_track",
      data_error_reason: null,
      pending_result_courses: 0,
      credit_deficit: 0,
    }],
    [{
      id: IDS.term,
      student_id: IDS.student,
      registered_credits: 10,
      gpa_4: 2,
      gpa_10: 5,
      cumulative_credits: 70,
      cumulative_gpa_4: 2,
      cumulative_gpa_10: 5,
      cumulative_summary_id: IDS.courseA,
    }],
    [{ student_id: IDS.student, academic_term_id: IDS.term }],
    [
      {
        student_id: IDS.student,
        offering_id: IDS.courseA,
        academic_term_id: IDS.term,
        credits: 6,
        score_status: "graded",
        has_final_grade: true,
        is_pass: false,
        special_code: null,
      },
      {
        student_id: IDS.student,
        offering_id: IDS.courseB,
        academic_term_id: IDS.term,
        credits: 4,
        score_status: "graded",
        has_final_grade: true,
        is_pass: true,
        special_code: null,
      },
    ],
    [],
    [],
  ];
  let queryIndex = 0;
  let runCreateData: any;
  let completedCandidate: any = null;
  let createCalls = 0;
  let verifiedLeaveReason = "Đã đối chiếu kỳ nghỉ";
  let persistedStudents: any[] = [];
  let persistedReasons: any[] = [];
  let interventionCase: any = null;
  const interventionEvents: any[] = [];
  try {
    cleanups.push(mockDelegateMethod(prisma.academicYear, "findFirst", async () => ({ id: IDS.courseA, sYearCode: "2026-2027" })));
    cleanups.push(mockDelegateMethod(prisma.academicYear, "findUnique", async () => ({ id: IDS.courseA, sYearCode: "2026-2027" })));
    cleanups.push(mockDelegateMethod(prisma.academicTerm, "findUnique", async () => ({ id: IDS.term, academicYearId: IDS.courseA, sTermOrder: 1 })));
    cleanups.push(mockDelegateMethod(prisma.cohort, "findFirst", async () => null));
    cleanups.push(mockDelegateMethod(prisma.cohort, "findUnique", async () => ({ sCohortCode: "K48", sCohortName: "Khóa 48 (2024-2028)" })));
    cleanups.push(mockDelegateMethod(prisma.academicYear, "findMany", async () => [{ id: IDS.courseA, sYearCode: "2026-2027" }]));
    cleanups.push(mockDelegateMethod(prisma.academicTerm, "findMany", async () => [{ id: IDS.term, academicYearId: IDS.courseA, sTermOrder: 1, sIsSummer: false, startDate: null, endDate: null, sTermCode: "HK01" }]));
    cleanups.push(mockDelegateMethod(prisma.trainingProgram, "findFirst", async () => ({ id: IDS.student, sProgramCode: "CNTT", sStudyType: "Chính quy" })));
    cleanups.push(mockDelegateMethod(prisma.studentTermSummary, "findMany", async () => [{ studentId: IDS.student, academicTermId: IDS.term, registeredCredits: 10 }]));
    cleanups.push(mockDelegateMethod(prisma.studentCourseOffering, "findMany", async () => [{ studentId: IDS.student, academicTermId: IDS.term }]));
    cleanups.push(mockDelegateMethod(prisma.studentDecision, "findMany", async () => [{ id: "leave", studentId: IDS.courseB, academicTermId: IDS.term,
      decisionTypeId: "3", sDecisionNumber: "123/QĐ", sSignDate: new Date("2026-01-01"), sDecisionName: "Nghỉ học tạm thời",
      sourcePayload: { academicStandingReview: { effect: "APPROVED_LEAVE", fromTermId: IDS.term, toTermId: IDS.term,
        reason: verifiedLeaveReason, verifiedBy: "advisor", verifiedAt: "2026-01-02" } } }]));
    cleanups.push(mockDelegateMethod(prisma.decisionType, "findMany", async () => [{ decisionTypeId: "3", decisionName: "Nghỉ học tạm thời" }]));
    cleanups.push(mockDelegateMethod(prisma.graduationRule, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma.trainingProgramCourse, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma.course, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma.unscopedGradeRecord, "findMany", async () => []));

    cleanups.push(mockDelegateMethod(prisma.academicTerm, "findFirst", async () => ({
      id: IDS.term,
      sIsSummer: false,
      isCurrent: false,
      gradesFinalizedAt: new Date("2026-01-01"),
    })));
    cleanups.push(mockDelegateMethod(prisma.academicWarningPolicy, "findUnique", async () => ({
      id: IDS.student,
      name: "QĐ600 Điều 18",
      schemaVersion: 1,
      engineVersion: "academic-warning-qd600-article18-pending-v1",
      policyDefinition,
      definitionHash: null,
      termGpaThreshold: 2,
      cumulativeGpaThreshold: 2,
      conductScoreThreshold: 50,
      version: 2,
      status: "draft",
      createdBy: null,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
    })));
    cleanups.push(mockDelegateMethod(prisma.trainingProgram, "findUnique", async () => ({ id: IDS.student, sProgramCode: "CNTT" })));
    cleanups.push(mockDelegateMethod(prisma.trainingProgressPlan, "findFirst", async () => ({ id: IDS.plan })));
    cleanups.push(mockDelegateMethod(prisma, "$queryRaw", async () => queryResults[queryIndex++] || []));
    cleanups.push(mockDelegateMethod(prisma.trainingProgressCalculationRun, "findUnique", async () => ({
      sourceSnapshotHash: "progress-hash",
      sourceCapturedAt: new Date("2026-01-01"),
      completedAt: new Date("2026-01-01"),
    })));
    cleanups.push(mockDelegateMethod(prisma.trainingProgressCompletionRun, "findUnique", async () => ({
      sourceSnapshotHash: "completion-hash",
      sourceCapturedAt: new Date("2026-01-01"),
      completedAt: new Date("2026-01-01"),
      evaluationMode: "OFFICIAL",
      evaluation_scope: {},
    })));
    cleanups.push(mockDelegateMethod(prisma.academicWarningRun, "create", async (args: any) => {
      runCreateData = args.data;
      return { id: IDS.term, ...args.data };
    }));
    cleanups.push(mockDelegateMethod(prisma.academicWarningRun, "findUnique", async () => ({
      id: IDS.term,
      status: "completed",
      runMode: "OFFICIAL",
      assessmentAcademicTermId: IDS.term,
      completedAt: new Date("2026-01-02"),
    })));
    cleanups.push(mockDelegateMethod(prisma.academicWarningStudentResult, "findMany", async () => persistedStudents));
    cleanups.push(mockDelegateMethod(prisma.warningAction, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma, "$transaction", async (callback: any) => callback({
      $executeRaw: async () => 1,
      academicWarningStudentResult: {
        createMany: async ({ data }: any) => { persistedStudents = data; },
      },
      academicWarningReason: {
        createMany: async ({ data }: any) => { persistedReasons = data; },
      },
      academicWarningGroupResult: { createMany: async () => undefined },
      academicWarningRun: {
        findMany: async () => completedCandidate ? [completedCandidate] : [],
        create: async (args: any) => {
          createCalls++;
          runCreateData = args.data;
          return { id: IDS.term, ...args.data };
        },
        update: async ({ data }: any) => ({ id: IDS.term, executionProfile: runCreateData.executionProfile, ...data }),
      },
      warningAction: {
        findMany: async () => [],
        findFirst: async ({ where }: any) => where.status === "RESOLVED" || where.studentId !== interventionCase?.studentId ? null : interventionCase,
        findUnique: async () => null,
        create: async ({ data }: any) => {
          interventionCase = { id: IDS.plan, ...data };
          return interventionCase;
        },
      },
      classAdvisorAssignment: { findFirst: async () => null },
      warningActionEvent: {
        createMany: async ({ data }: any) => { interventionEvents.push(...data); },
      },
    })));

    const completed = await AcademicWarningsService.createRun({
      cohortId: IDS.courseB,
      trainingProgramId: IDS.student,
      assessmentAcademicTermId: IDS.term,
      runMode: "OFFICIAL",
      executionProfile: "QD600_PARTIAL_REGULATORY",
      policyId: IDS.student,
    });

    assert.equal(completed.executionProfile, "QD600_PARTIAL_REGULATORY");
    assert.equal(runCreateData.executionProfile, "QD600_PARTIAL_REGULATORY");
    assert.equal(runCreateData.sourceSnapshot.policy.evaluationProfile, "QD600_ARTICLE_18");
    assert.equal(runCreateData.sourceSnapshot.regulatoryCoverage.status, "INSUFFICIENT");
    assert.equal(persistedStudents[0].businessStatus, "HIGH_RISK");
    assert.equal(persistedStudents[0].regulatoryCoverage, "PARTIAL");
    assert.equal(persistedStudents.length, 2);
    assert.equal(runCreateData.sourceSnapshot.excludedStandingCount, 1);
    const missing = persistedStudents.find(row => row.studentId === IDS.plan);
    assert.equal(missing.businessStatus, "HIGH_RISK");
    assert.equal(missing.termGpa4, null);
    assert.ok(missing.ruleResults.some((rule: { ruleCode: string }) => rule.ruleCode === "EARLY_MISSING_TERM_DATA"));
    assert.ok(persistedReasons.some(reason => reason.studentResultId === missing.id && reason.reasonCode === "EARLY_MISSING_TERM_DATA"));
    assert.ok(persistedStudents[0].ruleResults.some((rule: { ruleCode: string }) => rule.ruleCode === "QD600_FAILED_CREDIT_RATIO"));
    assert.equal(persistedStudents[0].ruleResults.some((rule: { ruleCode: string }) => rule.ruleCode === "ACADEMIC_STUDY_DURATION_REVIEW"), false);
    assert.equal(persistedReasons[0].sourceType, "REGULATORY");
    assert.equal(persistedReasons[0].details.observedValue, 0.6);
    assert.equal(persistedReasons[0].details.thresholdValue, 0.5);
    assert.equal(persistedReasons[0].details.articleRef, "Điều 18");
    assert.equal(interventionCase.caseType, "EARLY_WARNING_CASE");
    assert.equal(interventionEvents.filter((event) => event.eventType === "WARNING_DETECTED").length, 2);
    completedCandidate = { id: IDS.term, ...runCreateData, status: "completed" };
    const originalHash = runCreateData.sourceSnapshotHash;
    const retry = () => AcademicWarningsService.createRun({ cohortId: IDS.courseB, trainingProgramId: IDS.student,
      assessmentAcademicTermId: IDS.term, runMode: "OFFICIAL", executionProfile: "QD600_PARTIAL_REGULATORY", policyId: IDS.student });
    queryIndex = 0;
    await retry();
    assert.equal(createCalls, 1, "Identical sources must reuse the completed result");
    verifiedLeaveReason = "Đã bổ sung căn cứ quyết định nghỉ";
    queryIndex = 0;
    await retry();
    assert.equal(createCalls, 2, "Changed verified decision metadata must create a new immutable run");
    assert.notEqual(runCreateData.sourceSnapshotHash, originalHash);
  } finally {
    cleanups.reverse().forEach((cleanup) => cleanup());
  }
});

test("QD600 capability classifies year level from cumulative earned credits at every boundary", () => {
  const cases = [
    [0, 1],
    [34, 1],
    [35, 2],
    [69, 2],
    [70, 3],
    [104, 3],
    [105, 4],
  ] as const;
  for (const [credits, expectedYear] of cases) {
    assert.deepEqual(classifyQd600YearLevel(credits), {
      cumulativeCredits: credits,
      yearLevel: expectedYear,
      dataStatus: "COMPLETE",
      reasonCode: null,
    });
  }
  assert.deepEqual(classifyQd600YearLevel(null), {
    cumulativeCredits: null,
    yearLevel: null,
    dataStatus: "INSUFFICIENT",
    reasonCode: "CUMULATIVE_CREDITS_MISSING_OR_INVALID",
  });
});

test("QD600 capability calculates failed credits only from final outcomes in the assessment term", () => {
  const attempt = (
    offeringId: string,
    credits: number,
    isPass: boolean | null,
    scoreStatus: string | null = "graded",
    academicTermId = IDS.term,
    hasFinalGrade = scoreStatus === "graded" && isPass != null,
  ): AssessmentTermCourseAttempt => ({ offeringId, academicTermId, credits, scoreStatus, hasFinalGrade, isPass });

  const sixOfFifteen = calculateAssessmentTermFailedCredits(IDS.term, [
    attempt("failed-6", 6, false),
    attempt("passed-9", 9, true),
    attempt("other-term-failure", 20, false, "graded", "other-term"),
  ]);
  assert.equal(sixOfFifteen.registeredCredits, 15);
  assert.equal(sixOfFifteen.failedCredits, 6);
  assert.equal(sixOfFifteen.failedCreditRatio, 0.4);
  assert.equal(sixOfFifteen.dataStatus, "COMPLETE");

  const eightOfFifteen = calculateAssessmentTermFailedCredits(IDS.term, [
    attempt("failed-8", 8, false),
    attempt("passed-7", 7, true),
  ]);
  assert.equal(eightOfFifteen.registeredCredits, 15);
  assert.equal(eightOfFifteen.failedCredits, 8);
  assert.equal(eightOfFifteen.failedCreditRatio, 8 / 15);

  const unresolved = calculateAssessmentTermFailedCredits(IDS.term, [
    attempt("missing-grade", 3, null, null),
    attempt("graded-but-null-grade", 3, false, "graded", IDS.term, false),
    attempt("special-i", 3, false, "special"),
    attempt("special-x", 3, false, "special"),
    attempt("completed-pass", 3, true),
  ]);
  assert.equal(unresolved.registeredCredits, 15);
  assert.equal(unresolved.failedCredits, 0);
  assert.equal(unresolved.failedCreditRatio, null);
  assert.equal(unresolved.dataStatus, "PARTIAL");
  assert.deepEqual(unresolved.reasonCodes, ["UNRESOLVED_GRADE_OUTCOMES"]);
});

test("QD600 capability does not divide by zero or count duplicate offering rows twice", () => {
  const duplicate: AssessmentTermCourseAttempt = {
    offeringId: "failed-6",
    academicTermId: IDS.term,
    credits: 6,
    scoreStatus: "graded",
    hasFinalGrade: true,
    isPass: false,
  };
  const result = calculateAssessmentTermFailedCredits(IDS.term, [
    duplicate,
    { ...duplicate },
    { offeringId: "passed-9", academicTermId: IDS.term, credits: 9, scoreStatus: "graded", hasFinalGrade: true, isPass: true },
  ]);
  assert.equal(result.registeredCredits, 15);
  assert.equal(result.failedCredits, 6);
  assert.equal(result.distinctOfferingCount, 2);
  assert.equal(result.duplicateRowsDiscarded, 1);
  assert.equal(result.dataStatus, "COMPLETE");

  assert.deepEqual(calculateAssessmentTermFailedCredits(IDS.term, []), {
    registeredCredits: 0,
    failedCredits: 0,
    failedCreditRatio: null,
    dataStatus: "INSUFFICIENT",
    reasonCodes: ["NO_REGISTERED_CREDITS"],
    distinctOfferingCount: 0,
    duplicateRowsDiscarded: 0,
  });
});

test("QD600 failed-credit ratio uses VT source IsPass while retaining absence counts", () => {
  const result = calculateAssessmentTermFailedCredits(IDS.term, [
    {
      offeringId: "absent-exam",
      academicTermId: IDS.term,
      credits: 4,
      scoreStatus: "special",
      specialCode: "VT",
      hasFinalGrade: true,
      isPass: false,
    },
    {
      offeringId: "passed-course",
      academicTermId: IDS.term,
      credits: 3,
      scoreStatus: "graded",
      hasFinalGrade: true,
      isPass: true,
    },
  ]);
  assert.equal(result.registeredCredits, 7);
  assert.equal(result.failedCredits, 4);
  assert.equal(result.failedCreditRatio, 4 / 7);
  assert.equal(result.dataStatus, "COMPLETE");
  assert.equal(result.absenceCourseCount, 1);
  assert.equal(result.absenceCredits, 4);
  assert.deepEqual(result.reasonCodes, []);
});

test("QD600 capability keeps debt unverified and serializes fixed run capability states", () => {
  assert.deepEqual(unavailableAccumulatedDebtCreditCalculation(), {
    accumulatedDebtCredits: null,
    dataStatus: "UNVERIFIED",
    reasonCode: "DEBT_RESOLUTION_SEMANTICS_UNVERIFIED",
  });

  const capabilities = createAcademicWarningCapabilitySnapshot();
  assert.equal(capabilities.FIRST_TERM_DETECTION.status, "AVAILABLE");
  assert.equal(capabilities.SUMMER_MAIN_TERM_MERGE_VERIFIED.status, "UNVERIFIED");
  assert.equal(capabilities.YEAR_LEVEL_CLASSIFICATION.status, "AVAILABLE");
  assert.equal(capabilities.FAILED_CREDIT_CALCULATION.status, "AVAILABLE");
  assert.equal(capabilities.ACCUMULATED_DEBT_CREDIT_CALCULATION.status, "UNVERIFIED");
  assert.deepEqual(JSON.parse(JSON.stringify(capabilities)), capabilities);

  const studentData = createQd600StudentCapabilityData({
    cumulativeCredits: 70,
    assessmentTermId: IDS.term,
    attempts: [],
    isFirstMainSemester: false,
  });
  assert.equal(studentData.usedForEvaluation, false);
  assert.equal(studentData.accumulatedDebtCreditCalculation.accumulatedDebtCredits, null);
});

test("QD600 academic warning policy definition is valid and keeps Article 18 semantics", () => {
  const definition = parseAcademicWarningPolicyDefinition(createQd600PolicyDefinition());
  assert.equal(definition.evaluationProfile, "QD600_ARTICLE_18");
  assert.equal(definition.executionMode, "NOT_YET_ACTIVE_FOR_EVALUATION");
  if (definition.evaluationProfile !== "QD600_ARTICLE_18") assert.fail("Expected QD600 definition");
  assert.equal(definition.regulatory.sourceCode, "QD600-DHDL-2021");
  assert.deepEqual(definition.regulatory.articleRefs, ["Điều 18"]);
  assert.deepEqual(definition.regulatory.applicableCohortIds, []);
  assert.deepEqual(definition.thresholds.failedCreditRatio, { operator: ">", value: 0.5 });
  assert.deepEqual(definition.thresholds.accumulatedDebtCredits, { operator: ">", value: 24 });
  assert.deepEqual(definition.thresholds.termGpa, { firstSemesterBelow: 0.8, subsequentSemesterBelow: 1 });
  assert.deepEqual(definition.thresholds.cumulativeGpaByYear.map((item) => item.gpa4Below), [1.2, 1.4, 1.6, 1.8]);
});

test("QD600 policy definition rejects missing sourceCode and Article 18", () => {
  const missingSourceCode: any = structuredClone(createQd600PolicyDefinition());
  delete missingSourceCode.regulatory.sourceCode;
  assert.throws(() => parseAcademicWarningPolicyDefinition(missingSourceCode), PolicyDefinitionError);

  const missingArticle: any = structuredClone(createQd600PolicyDefinition());
  missingArticle.regulatory.articleRefs = [];
  assert.throws(() => parseAcademicWarningPolicyDefinition(missingArticle), PolicyDefinitionError);
});

test("QD600 policy definition rejects thresholds outside supported ranges", () => {
  const invalidRatio: any = structuredClone(createQd600PolicyDefinition());
  invalidRatio.thresholds.failedCreditRatio.value = 1.01;
  assert.throws(() => parseAcademicWarningPolicyDefinition(invalidRatio), PolicyDefinitionError);

  const invalidGpa: any = structuredClone(createQd600PolicyDefinition());
  invalidGpa.thresholds.termGpa.firstSemesterBelow = 4.01;
  assert.throws(() => parseAcademicWarningPolicyDefinition(invalidGpa), PolicyDefinitionError);
});

test("QD600 early-warning margin is explicitly advisory-only", () => {
  const definition = createQd600PolicyDefinition({ earlyWarningMarginGpa4: 0.2 });
  assert.deepEqual(definition.advisory, { earlyWarningMarginGpa4: 0.2, advisoryOnly: true });
  const invalid: any = structuredClone(definition);
  invalid.advisory.advisoryOnly = false;
  assert.throws(() => parseAcademicWarningPolicyDefinition(invalid), PolicyDefinitionError);
});

test("legacy academic warning policy payload remains normalized without changing scalar thresholds", () => {
  const normalized = normalizeAcademicWarningPolicyInput({
    termGpaThreshold: 1.75,
    cumulativeGpaThreshold: 1.9,
    conductScoreThreshold: 45,
  });
  assert.equal(normalized.definition.evaluationProfile, "LEGACY_ADVISORY");
  assert.equal(normalized.definition.executionMode, "LEGACY_SCALAR_RULES");
  assert.equal("regulatory" in normalized.definition, false);
  assert.equal(normalized.termGpaThreshold, 1.75);
  assert.equal(normalized.cumulativeGpaThreshold, 1.9);
  assert.equal(normalized.conductScoreThreshold, 45);
});

test("academic warning policy used by a completed official run is immutable", () => {
  assert.throws(
    () => assertPolicyDefinitionMutable({ completedOfficialRunCount: 1 }),
    (error: unknown) => error instanceof PolicyDefinitionError && error.code === "POLICY_VERSION_IMMUTABLE",
  );
  assert.doesNotThrow(() => assertPolicyDefinitionMutable({ completedOfficialRunCount: 0 }));
});

test("HOTFIX historical legacy run snapshot is unchanged when QD600 definition is created", () => {
  const original = createLegacyAdvisoryPolicyDefinition({
    label: "Legacy execution policy",
    termGpaThreshold: 2,
    cumulativeGpaThreshold: 2,
    conductScoreThreshold: 50,
  });
  const snapshot = createAcademicWarningPolicySnapshot({
    id: IDS.plan,
    name: "Legacy execution policy",
    policyVersion: 1,
    definition: original,
  });
  const qd600Definition = createQd600PolicyDefinition();
  assert.equal(snapshot.policyVersion, 1);
  assert.equal(snapshot.evaluationProfile, "LEGACY_ADVISORY");
  assert.equal(snapshot.executionMode, "LEGACY_SCALAR_RULES");
  assert.equal("regulatory" in snapshot.policyDefinition, false);
  assert.equal(qd600Definition.evaluationProfile, "QD600_ARTICLE_18");
});

test("QĐ600 importer seed keeps legacy active and QD600 non-executable", () => {
  const { legacyAcademicWarningPolicyDefinition, qd600AcademicWarningPolicyDefinition } = require("../lib/sync/default-policies") as {
    legacyAcademicWarningPolicyDefinition: () => unknown;
    qd600AcademicWarningPolicyDefinition: () => unknown;
  };
  const legacy = parseAcademicWarningPolicyDefinition(legacyAcademicWarningPolicyDefinition());
  const qd600 = parseAcademicWarningPolicyDefinition(qd600AcademicWarningPolicyDefinition());
  assert.doesNotThrow(() => assertPolicyExecutable(legacy));
  assert.throws(
    () => assertPolicyExecutable(qd600),
    (error: unknown) => error instanceof PolicyDefinitionError && error.code === "POLICY_NOT_ACTIVE_FOR_EVALUATION",
  );
});

test("HOTFIX legacy evaluator snapshot and behavior use the same scalar semantics", () => {
  const definition = createLegacyAdvisoryPolicyDefinition({
    label: "Legacy execution policy",
    termGpaThreshold: 2,
    cumulativeGpaThreshold: 2,
    conductScoreThreshold: 50,
  });
  const snapshot = createAcademicWarningPolicySnapshot({
    id: IDS.plan,
    name: "Legacy execution policy",
    policyVersion: 4,
    definition,
  });
  const result = evaluateAcademicWarning({
    student: {
      id: IDS.student,
      classId: null,
      cohortId: null,
      code: "SV001",
      name: "Student",
      classCode: "",
      className: "",
      programCode: "CNTT",
    },
    summary: {
      termSummaryId: IDS.term,
      cumulativeSummaryId: null,
      registered: 15,
      termGPA4: 1.5,
      termGPA10: null,
      cumulativeGPA4: 2.5,
      cumulativeGPA10: null,
    },
    policy: {
      termGpaThreshold: definition.thresholds.termGpa4Below,
      cumulativeGpaThreshold: definition.thresholds.cumulativeGpa4Below,
      conductScoreThreshold: definition.thresholds.conductScoreBelow,
    },
  });
  assert.equal(snapshot.evaluationProfile, "LEGACY_ADVISORY");
  assert.equal("regulatory" in snapshot.policyDefinition, false);
  assert.deepEqual(result.reasons.map((reason) => reason.reasonCode), ["LOW_TERM_GPA"]);
});

test("API permission policy follows the Phase 2 contract", () => {
  assert.equal(requiredPermission("/api/v1/students", "GET"), "student.read");
  assert.equal(requiredPermission("/api/v1/students/import", "POST"), "academic_term.manage");
  assert.equal(requiredPermission("/api/v1/students/x/decisions/y", "DELETE"), "academic_term.manage");
  assert.equal(requiredPermission("/api/v1/training-progress/plans/x/calculate", "POST"), "progress.calculate");
  assert.equal(requiredPermission("/api/v1/training-progress/runs", "GET"), "progress.read");
  assert.equal(requiredPermission("/api/v1/rbac/roles/x/permissions", "PUT"), "role.manage");
  assert.equal(requiredPermission("/api/v1/rbac/advisor-assignments", "POST"), "advisor_assignment.manage");
  assert.equal(requiredPermission("/api/v1/training-progress/completion-runs/preview", "POST"), "progress.calculate");
  assert.equal(requiredPermission("/api/v1/academic-warnings/actions", "POST"), "academic_warning.action.create");
  assert.equal(requiredPermission(`/api/v1/academic-warnings/actions/${IDS.plan}`, "PATCH"), "academic_warning.action.update");
  assert.equal(requiredPermission(`/api/v1/academic-warnings/interventions/${IDS.plan}/assignment`, "PATCH"), "academic_warning.case.assign");
  assert.equal(requiredPermission("/api/v1/reports/export", "GET"), "report.export");
  assert.equal(requiredPermission("/api/v1/graduation-evaluations", "GET"), "graduation.read");
  assert.equal(requiredPermission("/api/v1/graduation-evaluations", "POST"), "graduation.evaluate");
  assert.equal(requiredPermission(`/api/v1/graduation-evaluations/${IDS.plan}/export`, "GET"), "graduation.export");
  assert.equal(requiredPermission("/api/v1/graduation-evaluations/thesis", "GET"), "graduation.read");
  assert.equal(requiredPermission("/api/v1/graduation-evaluations/thesis/export", "GET"), "graduation.export");
  assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/thesis"), false);
  assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/thesis/export"), false);
  assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/thesisx"), true);
  assert.equal(requiredPermission("/api/v1/graduation-evaluations/blocking-courses", "GET"), "graduation.read");
  assert.equal(requiredPermission("/api/v1/graduation-evaluations/blocking-courses/export", "GET"), "graduation.export");
  assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/blocking-courses"), false);
  assert.equal(hasInvalidUuidSegment("/api/v1/graduation-evaluations/blocking-courses/export"), false);
});

test("graduation status uses the documented conservative priority", () => {
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PASS" },
    { ruleCode: "LEGAL", result: "NOT_AVAILABLE" },
    { ruleCode: "CUMULATIVE_GPA", result: "FAIL" },
  ]), "NOT_ELIGIBLE");
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PASS" },
    { ruleCode: "CUMULATIVE_GPA", result: "FAIL" },
  ]), "NOT_ELIGIBLE");
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PENDING" },
    { ruleCode: "CUMULATIVE_GPA", result: "PASS" },
  ]), "PENDING_GRADE");
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PASS" },
    { ruleCode: "CUMULATIVE_GPA", result: "PENDING" },
  ]), "PENDING_GRADE");
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PASS" },
    { ruleCode: "TOTAL_CREDITS", result: "PENDING" },
    { ruleCode: "CUMULATIVE_GPA", result: "PASS" },
  ]), "PENDING_GRADE");
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PASS" },
    { ruleCode: "20CT4202", result: "PENDING" },
    { ruleCode: "CUMULATIVE_GPA", result: "PASS" },
  ]), "PENDING_REQUIREMENT");
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PASS" },
    { ruleCode: "FOREIGN_LANGUAGE", result: "PENDING" },
  ]), "PENDING_REQUIREMENT");
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PASS" },
    { ruleCode: "PHYSICAL_EDUCATION", result: "PENDING" },
  ]), "PENDING_REQUIREMENT");
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PASS" },
    { ruleCode: "DISCIPLINE", result: "FAIL" },
  ]), "NOT_ELIGIBLE");
  assert.equal(resolveGraduationStatus([
    { ruleCode: "PROGRAM_COMPLETION", result: "PASS" },
    { ruleCode: "CUMULATIVE_GPA", result: "PASS" },
    { ruleCode: "TOTAL_CREDITS", result: "PASS" },
    { ruleCode: "PHYSICAL_EDUCATION", result: "PASS" },
    { ruleCode: "NATIONAL_DEFENSE", result: "PASS" },
    { ruleCode: "FOREIGN_LANGUAGE", result: "PASS" },
    { ruleCode: "DISCIPLINE", result: "PASS" },
    { ruleCode: "LEGAL", result: "PASS" },
  ]), "EXPECTED_ELIGIBLE");
});

test("K44 global credit thresholds do not apply to a different program", () => {
  const scope = { trainingProgramId: "cq25-id", cohortId: "k49-id" };
  assert.equal(isApplicableGraduationRule({ ruleCode: "TOTAL_CREDITS", trainingProgramId: null, cohortId: null }, scope), false);
  assert.equal(isApplicableGraduationRule({ ruleCode: "ELECTIVE_CREDITS", trainingProgramId: "cq22-id", cohortId: null }, scope), false);
  assert.equal(isApplicableGraduationRule({ ruleCode: "TOTAL_CREDITS", trainingProgramId: "cq25-id", cohortId: null }, scope), true);
});

test("graduation credit calculation excludes physical education and national defense", () => {
  assert.equal(isExcludedFromGraduationCredits("TC1001", "Giáo dục thể chất 1"), true);
  assert.equal(isExcludedFromGraduationCredits("QP1001", "Giáo dục quốc phòng"), true);
  assert.equal(isExcludedFromGraduationCredits("20CT4201", "Thực tập nghề nghiệp"), false);
  assert.equal(isExcludedFromGraduationCredits("20CT4202", "Đồ án tốt nghiệp"), false);
});

test("graduation forecast handles missing, pass, fail, no score, repeats and duplicate curriculum rows", () => {
  const courses = [
    { courseId: "a", courseCode: "A", courseName: "Môn A", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    { courseId: "b", courseCode: "B", courseName: "Môn B", credits: 4, requirementType: "mandatory", semesterNo: 2 },
    { courseId: "c", courseCode: "C", courseName: "Môn C", credits: 2, requirementType: "mandatory", semesterNo: 3 },
    { courseId: "d", courseCode: "D", courseName: "Môn D", credits: 1, requirementType: "mandatory", semesterNo: 4 },
  ];
  const forecast = buildGraduationForecast({
    courses: [...courses, { ...courses[0] }],
    grades: [
      { courseCode: "B", isPassed: false, scoreStatus: "graded", score10: 3 },
      { courseCode: "B", isPassed: true, scoreStatus: "graded", score10: 6 },
      { courseCode: "B", isPassed: true, scoreStatus: "graded", score10: 6 },
      { courseCode: "C", isPassed: false, scoreStatus: "graded", letterGrade: "F" },
      { courseCode: "D", isPassed: false, scoreStatus: "pending", notScore: true },
      { courseCode: "X", courseName: "Ngoài CTĐT", isPassed: true, scoreStatus: "graded" },
    ],
    requiredElectiveCredits: 0,
    requiredTotalCredits: 10,
  });
  assert.equal(forecast.summary.requiredCredits, 10);
  assert.equal(forecast.summary.completedCredits, 4);
  assert.deepEqual(forecast.missingRequiredCourses.map((course) => course.courseCode), ["A", "C", "D"]);
  assert.deepEqual(forecast.failedCourses.map((course) => course.courseCode), ["C"]);
  assert.deepEqual(forecast.noScoreCourses.map((course) => course.courseCode), ["D"]);
  assert.equal(forecast.unmatchedGrades.length, 1);
});

test("graduation forecast caps elective credits and uses configured minimum", () => {
  const courses = ["E1", "E2", "E3", "E4"].map((code) => ({ courseId: code, courseCode: code, courseName: code, credits: 3, requirementType: "elective", semesterNo: 2 }));
  const grades = ["E1", "E2", "E3"].map((courseCode) => ({ courseCode, isPassed: true, scoreStatus: "graded" }));
  const complete = buildGraduationForecast({ courses, grades, requiredElectiveCredits: 6 });
  assert.equal(complete.requirements.electives.completedCredits, 6);
  assert.equal(complete.requirements.electives.remainingCredits, 0);
  assert.equal(complete.requirements.electives.excessCredits, 3);
  assert.equal(complete.electiveOptions.length, 0);
  const short = buildGraduationForecast({ courses, grades: grades.slice(0, 1), requiredElectiveCredits: 6 });
  assert.equal(short.requirements.electives.remainingCredits, 3);
  assert.equal(short.electiveOptions.length, 3);
  const unspecified = buildGraduationForecast({ courses, grades });
  assert.equal(unspecified.summary.remainingCredits, null);
});

test("course matching requires a confirmed code alias even when names and suffixes look equivalent", () => {
  const courses = [{ courseId: "one", courseCode: "20CT4105D", courseName: "Cơ sở dữ liệu", credits: 3, requirementType: "mandatory", semesterNo: 5 }];
  assert.notEqual(normalizeCourseCode("20CT4105D"), normalizeCourseCode("20CT4105"));
  const forecast = buildGraduationForecast({
    courses,
    grades: [{ courseCode: "20CT4105", courseName: "  CƠ SỞ   DỮ LIỆU ", isPassed: true, scoreStatus: "graded" }],
    schedule: [{ courseCode: "20CT4105", courseName: "Cơ sở dữ liệu", academicYear: "2026-2027", termCode: "HK2", semesterNo: 5 }],
    requiredElectiveCredits: 0,
    requiredTotalCredits: 3,
  });
  assert.equal(forecast.summary.completedCredits, 0);
  assert.equal(forecast.unmatchedGrades.length, 1);
  assert.equal(forecast.reconciliation.status, "REVIEW_REQUIRED");
  assert.equal(forecast.curriculumComplete, null);
  assert.equal(forecast.missingRequiredCourses[0].schedule, null);
});

test("different curriculum codes with the same name are not silently treated as equivalent", () => {
  const forecast = buildGraduationForecast({
    courses: [
      { courseId: "old", courseCode: "OLD", courseName: "Toán rời rạc", credits: 3, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "new", courseCode: "NEW", courseName: "Toán rời rạc", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    ],
    grades: [{ courseCode: "NEW", courseName: "Toán rời rạc", isPassed: true, scoreStatus: "graded" }],
    requiredElectiveCredits: 0,
    requiredTotalCredits: 6,
  });
  assert.equal(forecast.summary.requiredCredits, 6);
  assert.equal(forecast.summary.completedCredits, 3);
  assert.equal(forecast.warnings.length, 1);
});

test("graduation forecast groups only configured elective minima and schedules missing final courses", () => {
  const forecast = buildGraduationForecast({
    courses: [
      { courseId: "final", courseCode: "F", courseName: "Final", credits: 4, requirementType: "mandatory", semesterNo: 8 },
      { courseId: "e1", courseCode: "E1", courseName: "Elective 1", credits: 3, requirementType: "elective", semesterNo: 8 },
      { courseId: "e2", courseCode: "E2", courseName: "Elective 2", credits: 3, requirementType: "elective", semesterNo: 8 },
    ],
    grades: [{ courseCode: "E1", isPassed: true, scoreStatus: "graded" }],
    requiredElectiveCredits: 6,
    schedule: [
      { courseId: "final", academicYear: "2027-2028", termCode: "HK2", semesterNo: 8, isProgramFinal: true },
      { courseId: "e1", academicYear: "2027-2028", termCode: "HK2", semesterNo: 8, choiceGroupCode: "SPECIALIZED:6" },
      { courseId: "e2", academicYear: "2027-2028", termCode: "HK2", semesterNo: 8, choiceGroupCode: "SPECIALIZED:6" },
    ],
  });
  assert.equal(forecast.electiveGroups[0].remainingCredits, 3);
  assert.deepEqual(forecast.electiveGroups[0].courseIds, ["e1", "e2"]);
  assert.deepEqual(forecast.graduationRequirements.map((course) => course.courseCode), ["F"]);
  assert.deepEqual(forecast.remainingBySemester[0].courses.map((course) => course.courseCode), ["F"]);
});

test("elective credits from an overfilled group cannot cover another group's shortfall", () => {
  const courses = ["A1", "B1", "B2", "B3"].map((code) => ({ courseId: code, courseCode: code, courseName: code, credits: 3, requirementType: "elective", semesterNo: 4 }));
  const schedule = courses.map((course) => ({ courseId: course.courseId, academicYear: "2026-2027", termCode: "HK1", semesterNo: 4,
    choiceGroupCode: course.courseCode.startsWith("A") ? "A:6" : "B:6" }));
  const forecast = buildGraduationForecast({ courses, schedule, requiredElectiveCredits: 12,
    grades: ["A1", "B1", "B2", "B3"].map((courseCode) => ({ courseCode, isPassed: true, scoreStatus: "graded" })) });
  assert.equal(forecast.requirements.electives.passedCredits, 12);
  assert.equal(forecast.requirements.electives.completedCredits, 9);
  assert.equal(forecast.requirements.electives.remainingCredits, 3);
  assert.deepEqual(forecast.electiveGroups.find((group) => group.code === "A:6")?.courseIds, ["A1"]);
  assert.deepEqual(forecast.electiveGroups.find((group) => group.code === "B:6")?.courseIds, ["B1", "B2", "B3"]);
});

test("incomplete curriculum coverage does not publish a precise remaining total", () => {
  const forecast = buildGraduationForecast({
    courses: [{ courseId: "m", courseCode: "M", courseName: "Mandatory", credits: 3, requirementType: "mandatory", semesterNo: 1 }],
    grades: [{ courseCode: "M", isPassed: true, scoreStatus: "graded" }],
    requiredElectiveCredits: 6,
    requiredTotalCredits: 9,
  });
  assert.equal(forecast.summary.requiredCredits, 9);
  assert.equal(forecast.summary.remainingCredits, null);
  assert.ok(forecast.warnings.some((warning) => warning.includes("không đủ")));
});

test("Phase 3 export helpers produce real XLSX/PDF files and safe names", async () => {
  const table = {
    title: "Báo cáo thử nghiệm",
    sheetName: "Dữ liệu",
    columns: [
      { header: "MSSV", key: "studentCode" },
      { header: "Họ và tên", key: "studentName" },
    ],
    rows: [{ studentCode: "SV001", studentName: "Nguyễn Văn An" }],
  };
  const xlsx = await workbookBuffer(table);
  assert.equal(xlsx.subarray(0, 2).toString("ascii"), "PK");
  const pdf = await reportPdfBuffer(table);
  assert.equal(pdf.subarray(0, 4).toString("ascii"), "%PDF");
  assert.equal(safeExportStem("Hồ sơ: SV/001"), "Ho_so_SV_001");
  assert.equal(buildExportFileName("warnings", "xlsx", new Date("2026-09-19T00:00:00Z")), "bao_cao_canh_bao_2026-09-19.xlsx");
  assert.equal(parseExportParameter("pdf", ["xlsx", "pdf"] as const, "format"), "pdf");
  assert.throws(() => parseExportParameter("csv", ["xlsx", "pdf"] as const, "format"), /Giá trị format không hợp lệ/);
});

function apiOperations(): Set<string> {
  const root = process.cwd();
  const apiRoot = path.join(root, "app", "api", "v1");
  const files: string[] = [];
  const visit = (directory: string) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) visit(absolute);
      else if (entry.name === "route.ts") files.push(absolute);
    }
  };
  visit(apiRoot);

  const actual = new Set<string>();
  for (const file of files) {
    const relative = path.relative(apiRoot, path.dirname(file)).split(path.sep).join("/");
    const routePath = `/${relative}`.replace(/\[([^\]]+)\]/g, "{param}");
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(/export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\b/g)) {
      actual.add(`${match[1]} ${routePath}`);
    }
    for (const match of source.matchAll(/export\s+const\s+(GET|POST|PUT|PATCH|DELETE)\s*=/g)) {
      actual.add(`${match[1]} ${routePath}`);
    }
    for (const match of source.matchAll(/export\s*\{([^}]+)\}\s*from/g)) {
      for (const method of match[1].match(/\b(GET|POST|PUT|PATCH|DELETE)\b/g) || []) {
        actual.add(`${method} ${routePath}`);
      }
    }
  }

  return actual;
}

test("backend matches the supported API operation inventory", () => {
  const expected = JSON.parse(fs.readFileSync(
    path.join(process.cwd(), "tests", "fixtures", "api-operations.json"), "utf8",
  )) as string[];
  assert.deepEqual([...apiOperations()].sort(), expected);
});

test("backend exposes every external SWE OpenAPI method and path when supplied", (context) => {
  const specificationPath = process.env.SWE_OPENAPI_PATH || path.resolve(
    process.cwd(), "../../SWE/cntt-portal-v2/backend/internal/httpapi/docs/openapi.json",
  );
  if (!process.env.SWE_OPENAPI_PATH && !fs.existsSync(specificationPath)) {
    context.skip("External SWE specification is absent; the pre-split inventory is checked separately");
    return;
  }
  const actual = apiOperations();
  const specification = JSON.parse(fs.readFileSync(specificationPath, "utf8")) as {
    paths: Record<string, Record<string, unknown>>;
  };
  const expected = Object.entries(specification.paths).flatMap(([routePath, operations]) =>
    Object.keys(operations)
      .filter((method) => ["get", "post", "put", "patch", "delete"].includes(method))
      .map((method) => `${method.toUpperCase()} ${routePath.replace(/\{[^}]+\}/g, "{param}")}`),
  );
  assert.deepEqual(expected.filter((operation) => !actual.has(operation)), []);
});

test("backend accepts configured frontend origins and rejects forged origins including auth routes", async () => {
  const previous = process.env.ALLOWED_ORIGINS;
  process.env.ALLOWED_ORIGINS = "https://students.example.edu";
  try {
    const allowed = await proxy(new NextRequest("http://127.0.0.1:3001/api/v1/auth/login", {
      method: "POST", headers: { origin: "https://students.example.edu" },
    }));
    assert.equal(allowed.headers.get("x-middleware-next"), "1");

    for (const route of ["/auth/login", "/auth/refresh", "/auth/logout", "/students"]) {
      const denied = await proxy(new NextRequest(`http://127.0.0.1:3001/api/v1${route}`, {
        method: "POST",
        headers: { origin: "https://evil.example", "x-forwarded-host": "evil.example" },
      }));
      assert.equal(denied.status, 403);
      assert.equal((await denied.json()).error.code, "INVALID_ORIGIN");
    }
    const unsigned = await proxy(new NextRequest("http://127.0.0.1:3001/api/v1/students", {
      method: "POST", headers: { origin: "https://students.example.edu" },
    }));
    assert.equal(unsigned.status, 401);
  } finally {
    if (previous === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = previous;
  }
});

test("login and refresh preserve HttpOnly cookies and API authorization after the split", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-monorepo-cookie-regression";
  try {
    const actor = {
      userId: IDS.student, username: "migration-test", fullName: "Migration Test",
      grants: [{ role: "staff", scope: "system", permission: "student.read" }],
    };
    context.after(mockDelegateMethod(prisma, "$queryRaw", async () => actorRows(actor)));
    const signed = await signAccessToken(actor.userId, actor.username, actor);
    const tokens = {
      accessToken: signed.token, refreshToken: "test-refresh-before",
      expiresAt: signed.expiresAt.toISOString(),
    };
    // Stub persistence only; exercise real route handlers, JWT and cookies.
    const loginMock = context.mock.method(AuthService, "login", async () => ({
      user: { id: actor.userId, username: actor.username, fullName: actor.fullName, email: null, isActive: true },
      actor, tokens,
    }));
    const response = await loginRoute(new NextRequest("http://backend:3001/api/v1/auth/login", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: actor.username, password: "test-only" }),
    }));
    assert.equal(response.status, 200);
    assert.equal(loginMock.mock.callCount(), 1);
    assert.equal(response.headers.getSetCookie().length, 2);
    for (const cookie of response.headers.getSetCookie()) {
      assert.match(cookie, /HttpOnly/i);
      assert.match(cookie, /SameSite=lax/i);
    }
    assert.equal(response.cookies.get("sms_access_token")?.path, "/");
    assert.equal(response.cookies.get("sms_refresh_token")?.path, "/api/v1/auth");
    assert.equal("tokens" in await response.json(), false);

    const cookieHeader = `sms_access_token=${response.cookies.get("sms_access_token")!.value}`;
    const authorized = await proxy(new NextRequest("http://backend:3001/api/v1/students", {
      headers: { cookie: cookieHeader },
    }));
    assert.equal(authorized.headers.get("x-middleware-next"), "1");
    const forbidden = await proxyAndCurrentAuthorization(new NextRequest(`http://backend:3001/api/v1/students/${IDS.student}`, {
      method: "DELETE", headers: { cookie: cookieHeader },
    }));
    assert.equal(forbidden.status, 403);

    const refreshMock = context.mock.method(AuthService, "refresh", async () => ({
      ...tokens, refreshToken: "test-refresh-after",
    }));
    const refreshed = await refreshRoute(new NextRequest("http://backend:3001/api/v1/auth/refresh", {
      method: "POST", headers: { cookie: "sms_refresh_token=test-refresh-before" },
    }));
    assert.equal(refreshed.status, 200);
    assert.equal(refreshMock.mock.calls[0].arguments[0], "test-refresh-before");
    assert.equal(refreshed.cookies.get("sms_refresh_token")?.value, "test-refresh-after");
    assert.equal(refreshed.headers.getSetCookie().length, 2);
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("SWE pagination names and safety limits remain compatible", () => {
  assert.deepEqual(parsePagination(new URLSearchParams("page=2&page_size=25")), {
    page: 2,
    pageSize: 25,
    skip: 25,
    take: 25,
  });
  assert.equal(parsePagination(new URLSearchParams("page_size=999")).pageSize, 100);
});

test("API responses carry a safe correlation request id", async () => {
  const supplied = await proxy(new NextRequest("http://localhost/api/v1/healthz", {
    headers: { "x-request-id": "swe-parity-123" },
  }));
  assert.equal(supplied.headers.get("x-request-id"), "swe-parity-123");

  const replaced = await proxy(new NextRequest("http://localhost/api/v1/healthz", {
    headers: { "x-request-id": "invalid request id" },
  }));
  assert.match(replaced.headers.get("x-request-id") || "", /^[0-9a-f-]{36}$/i);
});

test("grade import rejects malformed numeric data instead of silently storing null", () => {
  assert.deepEqual(parseScore10("VT"), { value: null, special: "VT" });
  assert.deepEqual(parseScore4("3.5"), { value: 3.5, special: "" });
  assert.equal(parseCredits("3"), 3);
  assert.equal(parseDecimal("8.25", 0, 10, "gpa"), 8.25);
  assert.throws(() => parseScore10("ten"), /Điểm hệ 10 không hợp lệ/);
  assert.throws(() => parseScore4("4.5"), /Điểm hệ 4 không hợp lệ/);
  assert.throws(() => parseCredits("2.5"), /Số tín chỉ không hợp lệ/);
  assert.throws(() => parseDecimal("NaN", 0, 10, "gpa"), /Giá trị gpa không hợp lệ/);
});

test("grade import identity deduplicates repeated rows without merging two programs", () => {
  const grade = {
    StudentID: " SV001 ", StudyProgramID: "CTDT-A", CurriculumID: "HP001",
    StudyUnitID: "UNIT-1", ScheduleStudyUnitID: "SCHEDULE-1", Credits: "3",
  };
  const key = gradeImportRowKey("2025-2026", "hk01", grade);
  assert.equal(key, gradeImportRowKey("2025-2026", "HK01", grade));
  assert.notEqual(key, gradeImportRowKey("2025-2026", "HK01", { ...grade, StudyProgramID: "CTDT-B" }));
  assert.equal(new Set([key, key]).size, 1);
});

test("grade import rejects missing year, term and source identifiers before persistence", async () => {
  await assert.rejects(() => GradesService.importGrades([{ NamHoc: "2025", DanhSachDiem: [] }]), /Năm học không đúng định dạng/);
  await assert.rejects(() => GradesService.importGrades([{
    NamHoc: "2025-2026", DanhSachDiem: [{ HocKy: "HK04", DanhSachDiemHK: [] }],
  }]), /Mã học kỳ không hợp lệ/);
  await assert.rejects(() => GradesService.importGrades([{
    NamHoc: "2025-2026",
    DanhSachDiem: [{ HocKy: "HK01", DanhSachDiemHK: [{ StudentID: "", StudyProgramID: "A", CurriculumID: "HP", StudyUnitID: "", Credits: "3" }] }],
  }]), /Thiếu mã sinh viên/);
});

test("admin and explicit grants authorize; unrelated grants do not", () => {
  const base = { sub: "u", username: "u", jti: "j", scopes: [], permissions: [] };
  assert.equal(hasPermission({ ...base, roles: ["admin"] }, "student.delete"), true);
  assert.equal(hasPermission({ ...base, roles: ["staff"], permissions: ["student.read"] }, "student.read"), true);
  assert.equal(hasPermission({ ...base, roles: ["staff"], permissions: ["student.read"] }, "student.delete"), false);
});

test("API boundary rejects malformed UUID path segments", () => {
  assert.equal(hasInvalidUuidSegment("/api/v1/training-progress/plans/not-a-uuid"), true);
  assert.equal(hasInvalidUuidSegment(`/api/v1/training-progress/plans/${IDS.plan}`), false);
  assert.equal(hasInvalidUuidSegment("/api/v1/training-progress/plans/clone-preview"), false);
  assert.equal(hasInvalidUuidSegment("/api/v1/academic-warnings/runs/bad/students"), true);
});

test("login rate limiter blocks the sixth failure and can be reset", () => {
  const key = loginAttemptKey("127.0.0.1", `test-${Date.now()}`);
  for (let index = 0; index < 5; index++) recordLoginFailure(key, 1_000);
  assert.equal(checkLoginAttempt(key, 1_001).allowed, false);
  clearLoginFailures(key);
  assert.equal(checkLoginAttempt(key, 1_001).allowed, true);
});

test("progress evaluation detects missing, outside-plan, and elective-credit gaps", () => {
  const result = evaluateProgress(
    [
      { courseId: IDS.courseA, courseCode: "A", courseName: "A", credits: 3, requirementType: "mandatory", choiceGroupCode: null, isRegistrationRequired: true },
      { courseId: IDS.courseB, courseCode: "B", courseName: "B", credits: 2, requirementType: "elective", choiceGroupCode: null, isRegistrationRequired: false },
    ],
    [{ courseId: IDS.courseB, courseCode: "B", courseName: "B", credits: 2 }],
    false,
  );
  applyElectiveThreshold(result, 3);
  assert.equal(result.status, "fail");
  assert.equal(result.missingMandatoryCourses, 1);
  assert.equal(result.missingCredits, 1);
});

test("progress evaluation handles repeated registrations, outside credits and elective alternatives", () => {
  const outside = { courseId: IDS.courseB, courseCode: "OUT", courseName: "Ngoài CTĐT", credits: 3 };
  const result = evaluateProgress([
    { courseId: IDS.courseA, courseCode: "A1", courseName: "Tự chọn 1", credits: 2, requirementType: "elective", choiceGroupCode: "ALT", isRegistrationRequired: false },
    { courseId: IDS.plan, courseCode: "A2", courseName: "Tự chọn 2", credits: 2, requirementType: "elective", choiceGroupCode: "ALT", isRegistrationRequired: false },
  ], [
    { courseId: IDS.courseA, courseCode: "A1", courseName: "Tự chọn 1", credits: 2 },
    outside,
    outside,
  ], false);
  assert.equal(result.status, "pass");
  assert.equal(result.choiceGroupResults[0].status, "pass");
  assert.equal(result.registeredElectiveCredits, 2);
  assert.equal(result.outsidePlanCourses, 1);
  assert.equal(result.outsidePlanCredits, 3);
});

test("progress elective groups allow multiple valid selections and count their credits once", () => {
  const courses = [
    { courseId: IDS.courseA, courseCode: "A1", courseName: "Tự chọn 1", credits: 2, requirementType: "elective", choiceGroupCode: "SPECIALIZED", isRegistrationRequired: false },
    { courseId: IDS.courseB, courseCode: "A2", courseName: "Tự chọn 2", credits: 3, requirementType: "elective", choiceGroupCode: "SPECIALIZED", isRegistrationRequired: false },
  ];
  const registration = evaluateProgress(courses, [
    { courseId: IDS.courseA, courseCode: "A1", courseName: "Tự chọn 1", credits: 2 },
    { courseId: IDS.courseB, courseCode: "A2", courseName: "Tự chọn 2", credits: 3 },
  ], false);
  applyElectiveThreshold(registration, 5);
  assert.equal(registration.status, "pass");
  assert.equal(registration.registeredElectiveCredits, 5);
  assert.equal(registration.choiceGroupResults[0].registeredCourses, 2);

  const evidence = new Map(courses.map((course) => [course.courseId, {
    offeringId: course.courseId,
    studentId: IDS.student,
    courseId: course.courseId,
    academicYear: "2026-2027",
    termCode: "HK01",
    termOrder: 1,
    scoreStatus: "graded",
  }]));
  const completion = evaluateCompletionPlan({
    id: IDS.plan,
    version: 1,
    academicTermId: IDS.term,
    academicYearCode: "2026-2027",
    termOrder: 1,
    termCode: "HK01",
    curriculumSemesterNo: 1,
    requiredElective: 5,
    status: "locked",
    isCurrent: true,
    isProgramFinal: false,
    courses,
  }, evidence, true);
  assert.equal(completion.isPass, true);
  assert.equal(completion.passedElectiveCredits, 5);
});

test("separate elective minima still require physical education when overall credits are met", () => {
  const courses = [
    { courseId: IDS.courseA, courseCode: "GDTC", courseName: "Thể chất", credits: 1, requirementType: "elective", choiceGroupCode: "GDTC3:1", isRegistrationRequired: false },
    { courseId: IDS.courseB, courseCode: "A", courseName: "Tự chọn A", credits: 3, requirementType: "elective", choiceGroupCode: "DAI_CUONG:6", isRegistrationRequired: false },
    { courseId: IDS.plan, courseCode: "B", courseName: "Tự chọn B", credits: 3, requirementType: "elective", choiceGroupCode: "DAI_CUONG:6", isRegistrationRequired: false },
  ];
  const registrations = courses.slice(1).map((course) => ({ courseId: course.courseId, courseCode: course.courseCode, courseName: course.courseName, credits: course.credits }));
  const registration = evaluateProgress(courses, registrations, false);
  applyElectiveThreshold(registration, 6);
  assert.equal(registration.status, "fail");
  assert.equal(registration.choiceGroupResults.find((group) => group.code === "GDTC3:1")?.status, "missing");

  const evidence = new Map(courses.slice(1).map((course) => [course.courseId, {
    offeringId: course.courseId, studentId: IDS.student, courseId: course.courseId,
    academicYear: "2026-2027", termCode: "HK01", termOrder: 1, scoreStatus: "graded",
  }]));
  const completion = evaluateCompletionPlan({
    id: IDS.plan, version: 1, academicTermId: IDS.term, academicYearCode: "2026-2027",
    termOrder: 1, termCode: "HK01", curriculumSemesterNo: 3, requiredElective: 6,
    status: "locked", isCurrent: true, isProgramFinal: false, courses,
  }, evidence, true);
  assert.equal(completion.isPass, false);
  assert.equal(completion.choiceGroups.find((group) => group.code === "GDTC3:1")?.status, "missing");
});

test("completion distinguishes pending results from forecast assumptions", () => {
  const plan = {
    id: IDS.plan,
    version: 1,
    academicTermId: IDS.term,
    academicYearCode: "2026-2027",
    termOrder: 1,
    termCode: "HK01",
    curriculumSemesterNo: 1,
    requiredElective: 0,
    status: "locked",
    isCurrent: true,
    isProgramFinal: false,
    courses: [
      { courseId: IDS.courseA, courseCode: "A", courseName: "A", credits: 3, requirementType: "mandatory", choiceGroupCode: null, isRegistrationRequired: true },
    ],
  };
  const standard = evaluateCompletionPlan(plan, new Map(), true, new Set([IDS.courseA]), true, false);
  assert.equal(standard.isPass, false);
  assert.equal(standard.pendingOnly, true);
  assert.equal(standard.pendingResultCourses, 1);
  const forecast = evaluateCompletionPlan(plan, new Map(), true, new Set([IDS.courseA]), true, true);
  assert.equal(forecast.isPass, true);
  assert.equal(forecast.courses[0].pendingResult, true);
});

test("warning evaluation promotes high-severity cumulative GPA and decision reasons", () => {
  const student = {
    id: IDS.student,
    classId: null,
    cohortId: null,
    code: "SV001",
    name: "Sinh viên",
    classCode: "",
    className: "",
    programCode: "CNTT",
  };
  const summaries = new Map([[IDS.student, {
    termSummaryId: IDS.term,
    cumulativeSummaryId: IDS.courseA,
    registered: 12,
    termGPA4: 1.9,
    termGPA10: 4.8,
    cumulativeGPA4: 1.8,
    cumulativeGPA10: 4.5,
  }]]);
  const decisions = new Map([[IDS.student, [{
    id: IDS.plan,
    number: "QD-01",
    name: "Cảnh báo",
    fullText: "",
    signDate: null,
  }]]]);
  const result = evaluateAcademicWarning({
    student,
    summary: summaries.get(IDS.student),
    decisions: decisions.get(IDS.student),
    policy: { termGpaThreshold: 2, cumulativeGpaThreshold: 2 },
  });
  assert.equal(result.maxSeverity, "high");
  assert.deepEqual(result.reasons.map((reason) => reason.reasonCode), [
    "LOW_TERM_GPA",
    "LOW_CUMULATIVE_GPA",
    "ACADEMIC_WARNING_DECISION",
  ]);
  assert.equal(result.reasons[0].sourceId, IDS.term);
  assert.equal(result.reasons[1].sourceId, IDS.courseA);
  assert.equal(result.reasons[1].sourceType, "student_cumulative_summary");
});

test("warning thresholds are exclusive and missing GPA is never treated as safe evidence", () => {
  const student = {
    id: IDS.student, classId: null, cohortId: null, code: "SV001", name: "Sinh viên",
    classCode: "", className: "", programCode: "CNTT",
  };
  const exactBoundary = new Map([[IDS.student, {
    termSummaryId: IDS.term,
    cumulativeSummaryId: IDS.courseA,
    registered: 12,
    termGPA4: 2,
    termGPA10: null,
    cumulativeGPA4: 2,
    cumulativeGPA10: null,
  }]]);
  const boundary = evaluateAcademicWarning({
    student,
    summary: exactBoundary.get(IDS.student),
    policy: { termGpaThreshold: 2, cumulativeGpaThreshold: 2 },
  });
  assert.equal(boundary.reasonCount, 0);
  assert.equal(boundary.dataError, null);

  const missing = evaluateAcademicWarning({
    student,
    policy: { termGpaThreshold: 2, cumulativeGpaThreshold: 2 },
  });
  assert.equal(missing.reasonCount, 0);
  assert.equal(missing.maxSeverity, "none");
  assert.equal(missing.dataError, "missing_student_term_summary");
  assert.equal(missing.dataStatus, "INSUFFICIENT");
  assert.equal(warningPresentationState(missing), "INSUFFICIENT_DATA");

  const emptySummary = evaluateAcademicWarning({
    student,
    summary: {
      termSummaryId: IDS.term,
      cumulativeSummaryId: null,
      registered: 0,
      termGPA4: null,
      termGPA10: null,
      cumulativeGPA4: null,
      cumulativeGPA10: null,
    },
    policy: { termGpaThreshold: 2, cumulativeGpaThreshold: 2 },
  });
  assert.equal(emptySummary.dataStatus, "INSUFFICIENT");
  assert.equal(warningPresentationState(emptySummary), "INSUFFICIENT_DATA");
});

test("conduct scores use S5 classification boundaries and explicit approval mapping", () => {
  assert.equal(classifyConductScore(100), "Xuất sắc");
  assert.equal(classifyConductScore(90), "Xuất sắc");
  assert.equal(classifyConductScore(89), "Tốt");
  assert.equal(classifyConductScore(80), "Tốt");
  assert.equal(classifyConductScore(65), "Khá");
  assert.equal(classifyConductScore(50), "Trung bình");
  assert.equal(classifyConductScore(35), "Yếu");
  assert.equal(classifyConductScore(34), "Kém");
  assert.equal(conductApproval("1", 49).code, "approved");
  assert.equal(conductApproval("0", null).code, "pending");
  assert.equal(isSummerConductTerm("HK03"), false);
  assert.equal(isSummerConductTerm("HK02", true), true);
  assert.equal(isSummerConductTerm("HK02"), false);
});

test("summer identity comes from an explicit flag or configured import convention, not HK03 itself", () => {
  assert.equal(isConfiguredSummerTermCode("HK03", ""), false);
  assert.equal(isConfiguredSummerTermCode("PHU", "HK03, PHU"), true);
  assert.equal(isConfiguredSummerTermCode("HK03", "HK03, PHU"), true);
});

test("warning evaluation adds LOW_CONDUCT_SCORE only for approved recognized scores", () => {
  const student = {
    id: IDS.student, classId: null, cohortId: null, code: "SV001", name: "Sinh viên",
    classCode: "", className: "", programCode: "CNTT",
  };
  const approved = new Map([[IDS.student, { id: IDS.plan, score: 49, statusId: "1" }]]);
  const result = evaluateAcademicWarning({
    student,
    policy: { termGpaThreshold: 2, cumulativeGpaThreshold: 2, conductScoreThreshold: 50 },
    conduct: approved.get(IDS.student),
  });
  assert.equal(result.reasons[0].reasonCode, "LOW_CONDUCT_SCORE");
  assert.equal(result.reasons[0].sourceType, "student_conduct_record");
  assert.equal(result.reasons[0].sourceId, IDS.plan);

  approved.set(IDS.student, { id: IDS.plan, score: 49, statusId: "0" });
  assert.equal(evaluateAcademicWarning({
    student,
    policy: { termGpaThreshold: 2, cumulativeGpaThreshold: 2, conductScoreThreshold: 50 },
    conduct: approved.get(IDS.student),
  }).reasonCount, 0);
});

test("warning action state machine accepts workflow paths and rejects invalid jumps", () => {
  assert.equal(parseWarningActionStatus("OPEN"), "OPEN");
  assert.doesNotThrow(() => assertWarningActionTransition("OPEN", "IN_PROGRESS"));
  assert.doesNotThrow(() => assertWarningActionTransition("IN_PROGRESS", "ESCALATED"));
  assert.doesNotThrow(() => assertWarningActionTransition("ESCALATED", "IN_PROGRESS"));
  assert.doesNotThrow(() => assertWarningActionTransition("RESOLVED", "REOPENED"));
  assert.doesNotThrow(() => assertWarningActionTransition("REOPENED", "RESOLVED"));
  assert.throws(
    () => assertWarningActionTransition("OPEN", "RESOLVED"),
    (error: unknown) => error instanceof ApiError && error.code === "INVALID_STATUS_TRANSITION" && error.status === 409,
  );
  assert.throws(() => assertWarningActionTransition("ESCALATED", "RESOLVED"), /Không thể chuyển trạng thái/);
  assert.throws(() => parseWarningActionStatus("CLOSED"), /Trạng thái xử lý không hợp lệ/);
});

test("warning reports aggregate persisted results without reclassifying GPA", () => {
  const trend = summarizePersistedWarningResults([
    { studentId: "a", maxSeverity: "high", reasonCount: 1, dataError: "missing_term_gpa", termGpa4: null, cumulativeGpa4: 1.2 },
    { studentId: "b", maxSeverity: "medium", reasonCount: 1, dataError: null, termGpa4: 1.7, cumulativeGpa4: 2.5 },
    { studentId: "c", maxSeverity: "none", reasonCount: 0, dataError: null, termGpa4: 3.2, cumulativeGpa4: 3.1 },
  ]);

  assert.deepEqual(trend, {
    high: 1,
    medium: 1,
    evaluated: 3,
    available: 3,
    termGpaAvailable: 2,
    cumulativeGpaAvailable: 3,
    insufficient: 0,
  });
});

test("reporting period selects the latest main term backed by evaluated persisted results", () => {
  const selected = selectLatestReportingPeriod([
    { label: "HK02", evaluated: 577, isSummer: false },
    { label: "HK03", evaluated: 620, isSummer: true },
    { label: "HK01 current", evaluated: 0 },
  ]);

  assert.equal(selected?.label, "HK02");
});

test("academic term links use configured chronology instead of term codes", () => {
  const terms = [
    { id: "main-a", academicYearId: "y1", academicYearCode: "2025-2026", termOrder: 1, isSummer: false, startDate: "2025-09-01" },
    { id: "main-b", academicYearId: "y1", academicYearCode: "2025-2026", termOrder: 2, isSummer: false, startDate: "2026-01-15" },
    { id: "summer-custom", academicYearId: "y1", academicYearCode: "2025-2026", termOrder: 9, isSummer: true, startDate: "2026-06-01" },
    { id: "main-c", academicYearId: "y2", academicYearCode: "2026-2027", termOrder: 1, isSummer: false, startDate: "2026-09-01" },
  ];
  const links = buildAcademicTermLinks(terms);
  assert.deepEqual(links.get("summer-custom"), { previousMainTermId: "main-b", nextMainTermId: "main-c" });
  assert.equal(latestMainTerm(terms)?.id, "main-c");
  const normalized = normalizeAcademicTerms(terms);
  assert.equal(normalized.find((term) => term.id === "summer-custom")?.mainSequence, null);
  assert.equal(normalized.find((term) => term.id === "summer-custom")?.assessmentMainTermId, "main-b");
  assert.equal(areConsecutiveMainTerms("main-b", "summer-custom", normalized), false);
  assert.equal(areConsecutiveMainTerms("main-b", "main-c", normalized), true);
  assert.equal(ACADEMIC_TERM_CAPABILITIES.firstTermDetection, "FIRST_TERM_DETECTION_UNAVAILABLE");
  assert.equal(ACADEMIC_TERM_CAPABILITIES.summerResultMerge, "SOURCE_MERGE_UNVERIFIED");
});

test("summer monitoring never applies minimum-credit or GPA warning rules", () => {
  const student = {
    id: IDS.student, classId: null, cohortId: null, code: "SV001", name: "Sinh viên",
    classCode: "", className: "", programCode: "CNTT",
  };
  const result = evaluateSummerMonitoring({
    student,
    summary: {
      termSummaryId: IDS.term,
      cumulativeSummaryId: null,
      registered: 2,
      termGPA4: 0.5,
      termGPA10: 1,
      cumulativeGPA4: 1.5,
      cumulativeGPA10: 4,
    },
    monitoring: { offeringCount: 1, registeredCredits: 2, pendingResults: 0, failedCourses: 1 },
  });
  assert.equal(result.registrationStatus, "participating");
  assert.deepEqual(result.reasons.map((reason) => reason.reasonCode), ["SUMMER_COURSE_NOT_PASSED"]);
  assert.equal(result.maxSeverity, "medium");
});

test("a persisted zero GPA remains available data", () => {
  const summary = summarizePersistedWarningResults([
    { studentId: "a", maxSeverity: "medium", reasonCount: 1, dataError: null, termGpa4: 0, cumulativeGpa4: 0 },
  ]);
  assert.equal(summary.termGpaAvailable, 1);
  assert.equal(summary.cumulativeGpaAvailable, 1);
  assert.equal(summary.medium, 1);
});

test("warning consumers share the persisted evaluator result instead of rebuilding GPA thresholds", () => {
  const reportsSource = fs.readFileSync(path.join(process.cwd(), "lib/services/reports.ts"), "utf8");
  const dashboardSource = fs.readFileSync(path.join(process.cwd(), "lib/services/dashboard.ts"), "utf8");
  const exportSource = fs.readFileSync(path.join(process.cwd(), "lib/services/export.ts"), "utf8");
  const warningServiceSource = fs.readFileSync(path.join(process.cwd(), "lib/services/academic-warnings.ts"), "utf8");

  assert.match(reportsSource, /academicWarningStudentResult\.findMany/);
  assert.doesNotMatch(reportsSource, /termGpa4\s*[<>=]/);
  assert.match(dashboardSource, /ReportsService\.academicWarningStudents/);
  assert.doesNotMatch(dashboardSource, /LOW_TERM_GPA|LOW_CUMULATIVE_GPA/);
  assert.match(exportSource, /ReportsService\.academicWarningStudents/);
  assert.match(warningServiceSource, /evaluateAcademicWarning/);
  assert.match(warningServiceSource, /evaluateSummerMonitoring/);
});

test("curriculum import preserves distinct source codes even with identical names", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { deduplicateCurricula } = require("../lib/sync/source-fetch");
  const curricula = [
    { MaCTDT: "CQ22CT-PM", MaHP: "20TN1202", TenHP: "Toán rời rạc", STC: 4, HocKy: "Học kỳ 1", BatBuoc: "Bắt Buộc" },
    { MaCTDT: "CQ22CT-PM", MaHP: "TN1008D", TenHP: "Toán rời rạc", STC: 4, HocKy: "Học kỳ 1", BatBuoc: "Bắt Buộc" },
    { MaCTDT: "CQ22CT-PM", MaHP: "20CT3102D", TenHP: "Phát triển ứng dụng di động", STC: 3, HocKy: "Học kỳ 1", BatBuoc: "Bắt Buộc" },
    { MaCTDT: "CQ22CT-PM", MaHP: "20CT3132D", TenHP: "Phát triển ứng dụng di động", STC: 3, HocKy: "Học kỳ 6", BatBuoc: "Bắt Buộc" },
  ];
  const gradeRows = [
    { grade: { CurriculumID: "20TN1202" } },
    { grade: { CurriculumID: "20TN1202" } },
    { grade: { CurriculumID: "20CT3132D" } },
  ];

  const result = deduplicateCurricula(curricula, gradeRows);
  assert.equal(result.length, 4);
  assert.deepEqual(new Set(result.map((c: { MaHP: string }) => c.MaHP)), new Set(curricula.map((c) => c.MaHP)));

});

test("Training Progress: evaluates all semesters accurately without empty semesters for specialized programs", () => {
  const specializedStudent = {
    id: IDS.student,
    studentCode: "2246A001",
    fullName: "Lâm Anh Vỹ",
    classCode: "ITK46A",
    className: "ITK46A",
    cohortCode: "K46",
    programCode: "CQ22CT-PM",
  };

  const curriculum = [
    { courseId: "c1", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    { courseId: "c2", courseCode: "TC1004D", courseName: "GDTC 2 - Bóng đá", credits: 1, requirementType: "elective", semesterNo: 2 },
    { courseId: "c3", courseCode: "TC2003D", courseName: "GDTC 3", credits: 1, requirementType: "mandatory", semesterNo: 3 },
    { courseId: "c4", courseCode: "20CT2201", courseName: "Cơ sở dữ liệu", credits: 4, requirementType: "mandatory", semesterNo: 4 },
    { courseId: "c5", courseCode: "20CT2101", courseName: "Thiết kế Web", credits: 4, requirementType: "mandatory", semesterNo: 5 },
  ];

  const grades = [
    { courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, isPass: true, notScore: false, scoreStatus: "graded", score10: 7.0 },
    { courseCode: "TC1004D", courseName: "GDTC 2 - Bóng đá", credits: 1, isPass: true, notScore: false, scoreStatus: "graded", score10: 5.5 },
    { courseCode: "TC2003D", courseName: "GDTC 3", credits: 1, isPass: true, notScore: false, scoreStatus: "graded", score10: 7.0 },
    { courseCode: "20CT2201", courseName: "Cơ sở dữ liệu", credits: 4, isPass: true, notScore: false, scoreStatus: "graded", score10: 6.0 },
    { courseCode: "20CT2101", courseName: "Thiết kế Web", credits: 4, isPass: true, notScore: false, scoreStatus: "graded", score10: 6.5 },
  ];

  const result = evaluateStudentTrainingProgress({
    student: specializedStudent,
    curriculum,
    grades,
    timeline: {
      currentAcademicYear: "2026-2027",
      currentTermCode: "HK01",
      expectedYear: 5,
      expectedSemester: "HK1",
      expectedSemesterNo: 9,
    },
  });

  const sem1 = result.semesters.find((s) => s.semesterNo === 1);
  const sem2 = result.semesters.find((s) => s.semesterNo === 2);
  const sem3 = result.semesters.find((s) => s.semesterNo === 3);
  const sem4 = result.semesters.find((s) => s.semesterNo === 4);
  const sem5 = result.semesters.find((s) => s.semesterNo === 5);

  assert.equal(sem1?.courses.length, 1);
  assert.equal(sem2?.courses.length, 1);
  assert.equal(sem2?.courses[0].courseCode, "TC1004D");
  assert.equal(sem3?.courses.length, 1);
  assert.equal(sem3?.courses[0].courseCode, "TC2003D");
  assert.equal(sem4?.courses.length, 1);
  assert.equal(sem4?.courses[0].courseCode, "20CT2201");
  assert.equal(sem5?.courses.length, 1);
});

// ============================================================================
// STUDENT TRAINING PROGRESS SPEC TESTS: TC01 - TC15
// ============================================================================

const defaultTimeline = {
  currentAcademicYear: "2026-2027",
  currentTermCode: "HK01",
  expectedYear: 2,
  expectedSemester: "HK1",
  expectedSemesterNo: 3,
};

const defaultStudent = {
  id: IDS.student,
  studentCode: "2549A067",
  fullName: "Trịnh Minh Bảo",
  classCode: "ITK49A",
  className: "ITK49A",
  cohortCode: "K49",
  programCode: "CQ25CT",
};

test("Training Progress TC01: Môn bắt buộc PASS -> cộng tín chỉ -> PASSED", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    ],
    grades: [
      { courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, isPass: true, notScore: false, scoreStatus: "graded", score10: 7.0 },
    ],
    timeline: defaultTimeline,
  });
  assert.equal(result.courseStatus.passed.length, 1);
  assert.equal(result.courseStatus.passed[0].status, "PASSED");
  assert.equal(result.summary.completedCredits, 3);
});

test("Training Progress TC02: Môn bắt buộc FAIL -> không cộng tín chỉ -> FAILED", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    ],
    grades: [
      { courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, isPass: false, notScore: false, scoreStatus: "graded", score10: 2.0 },
    ],
    timeline: defaultTimeline,
  });
  assert.equal(result.courseStatus.failed.length, 1);
  assert.equal(result.courseStatus.failed[0].status, "FAILED");
  assert.equal(result.summary.completedCredits, 0);
});

test("Training Progress TC03: Có record nhưng chưa có điểm -> NO_SCORE -> không mặc định đang học", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    ],
    grades: [
      { courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, isPass: false, notScore: true, scoreStatus: "pending" },
    ],
    timeline: defaultTimeline,
  });
  assert.equal(result.courseStatus.noScore.length, 1);
  assert.equal(result.courseStatus.noScore[0].status, "NO_SCORE");
  assert.equal(result.summary.completedCredits, 0);
});

test("Training Progress TC04: Không có record -> NOT_COMPLETED", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    ],
    grades: [],
    timeline: defaultTimeline,
  });
  assert.equal(result.courseStatus.notCompleted.length, 1);
  assert.equal(result.courseStatus.notCompleted[0].status, "NOT_COMPLETED");
  assert.equal(result.summary.completedCredits, null);
  assert.equal(result.scheduleProgress.progressStatus, "UNKNOWN");
});

test("Training Progress TC05: Học lại một môn 2 lần, lần sau PASS -> course completed -> tín chỉ chỉ cộng 1 lần", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    ],
    grades: [
      { courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, isPass: false, notScore: false, scoreStatus: "graded", score10: 3.0 },
      { courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, isPass: true, notScore: false, scoreStatus: "graded", score10: 6.5 },
    ],
    timeline: defaultTimeline,
  });
  assert.equal(result.courseStatus.passed.length, 1);
  assert.equal(result.summary.completedCredits, 3);
  assert.equal(result.courseStatus.passed[0].attemptCount, 2);
});

test("Training Progress TC06: Nhóm tự chọn cần 6 TC, SV đạt 9 TC -> credited = 6, extra = 3, remaining = 0", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "e1", courseCode: "E1", courseName: "Tự chọn 1", credits: 3, requirementType: "elective", choiceGroupCode: "GROUP_A:6", semesterNo: 2 },
      { courseId: "e2", courseCode: "E2", courseName: "Tự chọn 2", credits: 3, requirementType: "elective", choiceGroupCode: "GROUP_A:6", semesterNo: 2 },
      { courseId: "e3", courseCode: "E3", courseName: "Tự chọn 3", credits: 3, requirementType: "elective", choiceGroupCode: "GROUP_A:6", semesterNo: 2 },
    ],
    grades: [
      { courseCode: "E1", courseName: "Tự chọn 1", isPass: true, notScore: false, scoreStatus: "graded" },
      { courseCode: "E2", courseName: "Tự chọn 2", isPass: true, notScore: false, scoreStatus: "graded" },
      { courseCode: "E3", courseName: "Tự chọn 3", isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: defaultTimeline,
  });
  const group = result.electiveGroups.find((g) => g.code === "GROUP_A:6");
  assert.ok(group);
  assert.equal(group.passedCredits, 9);
  assert.equal(group.creditedCredits, 6);
  assert.equal(group.extraCredits, 3);
  assert.equal(group.remainingCredits, 0);
  assert.equal(group.status, "PASS");
});

test("Training Progress TC07: Nhóm tự chọn cần 6 TC, SV đạt 3 TC -> remaining = 3", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "e1", courseCode: "E1", courseName: "Tự chọn 1", credits: 3, requirementType: "elective", choiceGroupCode: "GROUP_A:6", semesterNo: 2 },
      { courseId: "e2", courseCode: "E2", courseName: "Tự chọn 2", credits: 3, requirementType: "elective", choiceGroupCode: "GROUP_A:6", semesterNo: 2 },
    ],
    grades: [
      { courseCode: "E1", courseName: "Tự chọn 1", isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: defaultTimeline,
  });
  const group = result.electiveGroups.find((g) => g.code === "GROUP_A:6");
  assert.ok(group);
  assert.equal(group.passedCredits, 3);
  assert.equal(group.creditedCredits, 3);
  assert.equal(group.remainingCredits, 3);
  assert.equal(group.status, "FAIL");
});

test("Training Progress TC08: Hai nhóm tự chọn A dư 3 TC, B thiếu 3 TC -> A không bù B", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "a1", courseCode: "A1", courseName: "A1", credits: 3, requirementType: "elective", choiceGroupCode: "GROUP_A:3", semesterNo: 2 },
      { courseId: "a2", courseCode: "A2", courseName: "A2", credits: 3, requirementType: "elective", choiceGroupCode: "GROUP_A:3", semesterNo: 2 },
      { courseId: "b1", courseCode: "B1", courseName: "B1", credits: 3, requirementType: "elective", choiceGroupCode: "GROUP_B:3", semesterNo: 2 },
    ],
    grades: [
      { courseCode: "A1", courseName: "A1", isPass: true, notScore: false, scoreStatus: "graded" },
      { courseCode: "A2", courseName: "A2", isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: defaultTimeline,
  });
  const groupA = result.electiveGroups.find((g) => g.code === "GROUP_A:3");
  const groupB = result.electiveGroups.find((g) => g.code === "GROUP_B:3");
  assert.ok(groupA && groupB);
  assert.equal(groupA.creditedCredits, 3);
  assert.equal(groupA.extraCredits, 3);
  assert.equal(groupB.creditedCredits, 0);
  assert.equal(groupB.remainingCredits, 3);
  assert.equal(groupB.status, "FAIL");
});

test("Training Progress TC09: Môn kỳ trước chưa hoàn thành -> PAST_DUE -> overdueCredits tăng", () => {
  // expectedSemesterNo is 3; course is semester 1
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1", courseCode: "PAST_COURSE", courseName: "Môn kỳ 1", credits: 4, requirementType: "mandatory", semesterNo: 1 },
    ],
    grades: [{ courseCode: "PAST_COURSE", isPass: false, scoreStatus: "graded", letterCode: "F" }],
    timeline: defaultTimeline, // expectedSemesterNo = 3
  });
  assert.equal(result.courseStatus.pastDue.length, 1);
  assert.equal(result.scheduleProgress.overdueCredits, 4);
  assert.equal(result.scheduleProgress.isBehind, true);
});

test("Training Progress TC10: Môn kỳ tương lai đã PASS -> AHEAD -> aheadCredits tăng", () => {
  // expectedSemesterNo is 3; course is semester 5
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c5", courseCode: "FUTURE_COURSE", courseName: "Môn kỳ 5", credits: 3, requirementType: "mandatory", semesterNo: 5 },
    ],
    grades: [
      { courseCode: "FUTURE_COURSE", courseName: "Môn kỳ 5", isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: defaultTimeline, // expectedSemesterNo = 3
  });
  assert.equal(result.scheduleProgress.aheadCredits, 3);
  assert.equal(result.scheduleProgress.isAhead, true);
});

test("Training Progress TC11: Môn kỳ tương lai chưa học -> FUTURE -> không cảnh báo", () => {
  // expectedSemesterNo is 3; course is semester 5
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c5", courseCode: "FUTURE_COURSE", courseName: "Môn kỳ 5", credits: 3, requirementType: "mandatory", semesterNo: 5 },
    ],
    grades: [],
    timeline: defaultTimeline, // expectedSemesterNo = 3
  });
  assert.equal(result.courseStatus.future.length, 1);
  assert.equal(result.scheduleProgress.overdueCredits, 0);
  assert.equal(result.scheduleProgress.isBehind, false);
});

test("Training Progress TC12: Course bảng điểm không match CTĐT -> UNMATCHED -> không cộng tín chỉ", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    ],
    grades: [
      { courseCode: "UNRELATED_001", courseName: "Môn ngoài lề", credits: 3, isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: defaultTimeline,
  });
  assert.equal(result.courseStatus.unmatched.length, 1);
  assert.equal(result.summary.completedCredits, 0);
});

test("Training Progress TC13: CTĐT có record trùng -> không double-count", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1_a", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "c1_b", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
    ],
    grades: [
      { courseCode: "20CT1101", courseName: "Nhập môn CNTT", isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: defaultTimeline,
  });
  assert.equal(result.curriculum.totalCourses, 1);
  assert.equal(result.summary.completedCredits, 3);
});

test("Training Progress TC14: Thiếu totalCredits/elective rule -> không bịa % tiến độ -> trả unknown + warning", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1", courseCode: "20CT1101", courseName: "Nhập môn CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "e1", courseCode: "ELEC1", courseName: "Tự chọn 1", credits: 3, requirementType: "elective", semesterNo: 2 },
    ],
    grades: [
      { courseCode: "20CT1101", courseName: "Nhập môn CNTT", isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: defaultTimeline,
    rules: {
      requiredTotalCredits: null, // rule missing
    },
  });
  assert.equal(result.summary.requiredCredits, null);
  assert.equal(result.summary.progressPercent, null);
  assert.ok(result.warnings.some((w) => w.includes("chưa cấu hình") || w.includes("UNKNOWN_REQUIREMENT")));
});

test("Training Progress TC15: Sinh viên vừa thiếu môn kỳ trước vừa học trước kỳ sau -> isBehind = true, isAhead = true", () => {
  // expectedSemesterNo = 3
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "c1", courseCode: "OLD_COURSE", courseName: "Môn kỳ 1", credits: 3, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "c5", courseCode: "AHEAD_COURSE", courseName: "Môn kỳ 5", credits: 4, requirementType: "mandatory", semesterNo: 5 },
    ],
    grades: [
      // Did not pass OLD_COURSE, but passed AHEAD_COURSE
      { courseCode: "AHEAD_COURSE", courseName: "Môn kỳ 5", isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: defaultTimeline,
  });
  assert.equal(result.scheduleProgress.isBehind, true);
  assert.equal(result.scheduleProgress.isAhead, true);
  assert.equal(result.scheduleProgress.overdueCredits, 3);
  assert.equal(result.scheduleProgress.aheadCredits, 4);
});

// ============================================================================
// BUSINESS SPECIFIC EXAMPLES: VÍ DỤ A, B, C, D
// ============================================================================

test("Training Progress Ví dụ A: Đến hết năm 2 kế hoạch 65 TC, đạt 65 TC, không thiếu HP bắt buộc -> Đúng tiến độ (ON_TRACK)", () => {
  // Current semester is Sem 5 (Year 3 HK1), completed semesters are 1, 2, 3, 4 (end of Year 2)
  const curriculum = [
    { courseId: "m1", courseCode: "M1", courseName: "Môn bắt buộc 1", credits: 25, requirementType: "mandatory", semesterNo: 1 },
    { courseId: "m2", courseCode: "M2", courseName: "Môn bắt buộc 2", credits: 20, requirementType: "mandatory", semesterNo: 2 },
    { courseId: "m3", courseCode: "M3", courseName: "Môn bắt buộc 3", credits: 20, requirementType: "mandatory", semesterNo: 3 },
  ];
  const grades = [
    { courseCode: "M1", isPass: true, notScore: false, scoreStatus: "graded" },
    { courseCode: "M2", isPass: true, notScore: false, scoreStatus: "graded" },
    { courseCode: "M3", isPass: true, notScore: false, scoreStatus: "graded" },
  ];
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum,
    grades,
    timeline: {
      currentAcademicYear: "2026-2027",
      currentTermCode: "HK01",
      expectedYear: 3,
      expectedSemester: "HK1",
      expectedSemesterNo: 5,
    },
    semesterPlans: new Map([[1, 25], [2, 20], [3, 20], [4, 0]]),
  });

  assert.equal(result.scheduleProgress.expectedCreditsToDate, 65);
  assert.equal(result.scheduleProgress.earnedCreditsToDate, 65);
  assert.equal(result.scheduleProgress.missingRequiredCoursesCount, 0);
  assert.equal(result.scheduleProgress.progressStatus, "ON_TRACK");
  assert.equal(result.scheduleProgress.isOnTrack, true);
  assert.equal(result.scheduleProgress.isBehind, false);
});

test("Training Progress Ví dụ B: Kế hoạch 65 TC, đạt 59 TC -> Chậm tiến độ 6 TC", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "m1", courseCode: "M1", courseName: "M1", credits: 35, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "m2", courseCode: "M2", courseName: "M2", credits: 24, requirementType: "mandatory", semesterNo: 2 },
      { courseId: "m3", courseCode: "M3", courseName: "M3", credits: 6, requirementType: "mandatory", semesterNo: 3 },
    ],
    grades: [
      { courseCode: "M1", isPass: true, notScore: false, scoreStatus: "graded" },
      { courseCode: "M2", isPass: true, notScore: false, scoreStatus: "graded" },
      // M3 failed (6 TC)
      { courseCode: "M3", isPass: false, notScore: false, scoreStatus: "graded", score10: 3.0 },
    ],
    timeline: {
      currentAcademicYear: "2026-2027",
      currentTermCode: "HK01",
      expectedYear: 3,
      expectedSemester: "HK1",
      expectedSemesterNo: 5,
    },
    semesterPlans: new Map([[1, 35], [2, 24], [3, 6], [4, 0]]),
  });

  assert.equal(result.scheduleProgress.expectedCreditsToDate, 65);
  assert.equal(result.scheduleProgress.earnedCreditsToDate, 59);
  assert.equal(result.scheduleProgress.creditDifference, -6);
  assert.equal(result.scheduleProgress.creditDifferenceText, "Thấp hơn kế hoạch 6 TC");
  assert.equal(result.scheduleProgress.progressStatus, "BEHIND");
  assert.equal(result.scheduleProgress.isOnTrack, false);
  assert.equal(result.scheduleProgress.isBehind, true);
});

test("Training Progress Ví dụ C: Kế hoạch đến mốc 65 TC, đạt 62 TC; học trước không bù HP bắt buộc thiếu", () => {
  // Past-semester plan: 65 TC. Earned to that milestone: 62 TC.
  // A passed current-semester elective stays outside this comparison.
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "m1", courseCode: "M1_PASS", courseName: "HP đạt", credits: 62, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "m2", courseCode: "M2_MISSED", courseName: "HP bắt buộc nợ", credits: 3, requirementType: "mandatory", semesterNo: 2 },
      { courseId: "m5", courseCode: "AHEAD_ELEC", courseName: "Tự chọn học vượt", credits: 6, requirementType: "elective", semesterNo: 5, choiceGroupCode: "AHEAD:6" },
    ],
    grades: [
      { courseCode: "M1_PASS", isPass: true, notScore: false, scoreStatus: "graded" },
      // M2_MISSED not passed
      { courseCode: "AHEAD_ELEC", isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: {
      currentAcademicYear: "2026-2027",
      currentTermCode: "HK01",
      expectedYear: 3,
      expectedSemester: "HK1",
      expectedSemesterNo: 5,
    },
    semesterPlans: new Map([[1, 62], [2, 3], [3, 0], [4, 0]]),
  });

  // Expected to date: 62 + 3 = 65 TC
  assert.equal(result.scheduleProgress.expectedCreditsToDate, 65);
  // The current semester is outside the end-of-semester-4 milestone.
  assert.equal(result.scheduleProgress.earnedCreditsToDate, 62);
  assert.equal(result.scheduleProgress.creditDifference, -3);
  // But has 1 missing mandatory course:
  assert.equal(result.scheduleProgress.missingRequiredCoursesCount, 1);
  assert.equal(result.scheduleProgress.missingRequiredCredits, 3);
  // Passing a current-semester elective does not clear missing compulsory credit:
  assert.equal(result.scheduleProgress.progressStatus, "BEHIND");
  assert.equal(result.scheduleProgress.isBehind, true);
  assert.equal(result.scheduleProgress.isOnTrack, false);
});

test("Training Progress Ví dụ D: Học kỳ hiện tại có 18 TC chưa có điểm -> Không tính vào earnedCreditsToDate, không làm chậm, hiển thị Đang theo học", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      { courseId: "m1", courseCode: "M1", courseName: "M1", credits: 13, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "m2", courseCode: "M2", courseName: "M2", credits: 16, requirementType: "mandatory", semesterNo: 2 },
      { courseId: "curr1", courseCode: "CURR1", courseName: "Môn kỳ hiện tại 1", credits: 10, requirementType: "mandatory", semesterNo: 3 },
      { courseId: "curr2", courseCode: "CURR2", courseName: "Môn kỳ hiện tại 2", credits: 8, requirementType: "mandatory", semesterNo: 3 },
    ],
    grades: [
      { courseCode: "M1", isPass: true, notScore: false, scoreStatus: "graded" },
      { courseCode: "M2", isPass: true, notScore: false, scoreStatus: "graded" },
      // 18 credits in current semester (Sem 3) with NO_SCORE / pending
      { courseCode: "CURR1", academicYear: "2026-2027", termCode: "HK01", notScore: true, scoreStatus: "pending" },
      { courseCode: "CURR2", academicYear: "2026-2027", termCode: "HK01", notScore: true, scoreStatus: "pending" },
    ],
    timeline: {
      currentAcademicYear: "2026-2027",
      currentTermCode: "HK01",
      expectedYear: 2,
      expectedSemester: "HK1",
      expectedSemesterNo: 3,
    },
  });

  // Expected to date: only semesters 1 and 2 (13 + 16 = 29)
  assert.equal(result.scheduleProgress.expectedCreditsToDate, 29);
  // Earned to date: 29 (CURR1 and CURR2 not counted into earnedCreditsToDate)
  assert.equal(result.scheduleProgress.earnedCreditsToDate, 29);
  assert.equal(result.scheduleProgress.missingRequiredCoursesCount, 0);
  assert.equal(result.scheduleProgress.progressStatus, "ON_TRACK");

  // Current semester status:
  const sem3 = result.semesters.find((s) => s.semesterNo === 3);
  assert.equal(sem3?.status, "CURRENT_PLAN");
  assert.equal(sem3?.timelineType, "CURRENT_STUDYING");
  assert.equal(sem3?.statusLabel, "Đang theo học");
  assert.equal(sem3?.noScoreCourses, 2);
});

test("Training Progress TC16: Các môn GDTC và GDQP không tính vào số tín chỉ trong kỳ và không làm sinh viên bị Chậm tiến độ", () => {
  const result = evaluateStudentTrainingProgress({
    student: defaultStudent,
    curriculum: [
      // Confirmed HK1 academic catalog (13 TC), independent of certificates.
      { courseId: "c1", courseCode: "LC1101D", courseName: "Triết học Mác - Lênin", credits: 3, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "c2", courseCode: "20CT1101", courseName: "Nhập môn ngành CNTT", credits: 3, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "c3", courseCode: "20LH0001", courseName: "Pháp luật đại cương", credits: 3, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "c4", courseCode: "20CT1102", courseName: "Nguyên lý lập trình cấu trúc", credits: 4, requirementType: "mandatory", semesterNo: 1 },
      // HK1 Conditional courses (GDTC & GDQP)
      { courseId: "tc1", courseCode: "TC1001D", courseName: "Giáo dục thể chất 1", credits: 1, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "qp1", courseCode: "QP2101D", courseName: "GDQP-AN 1: Đường lối quốc phòng", credits: 3, requirementType: "mandatory", semesterNo: 1 },
      { courseId: "qp2", courseCode: "QP2102D", courseName: "GDQP-AN 2: Công tác quốc phòng", credits: 2, requirementType: "mandatory", semesterNo: 1 },
      // HK2 Academic courses
      { courseId: "c5", courseCode: "TRR", courseName: "Toán rời rạc", credits: 3, requirementType: "mandatory", semesterNo: 2 },
    ],
    grades: [
      // Student only took & passed the 4 academic courses in HK1 (13 TC)
      // Did NOT take TC1001D or QP courses yet
      { courseCode: "LC1101D", isPass: true, notScore: false, scoreStatus: "graded" },
      { courseCode: "20CT1101", isPass: true, notScore: false, scoreStatus: "graded" },
      { courseCode: "20LH0001", isPass: true, notScore: false, scoreStatus: "graded" },
      { courseCode: "20CT1102", isPass: true, notScore: false, scoreStatus: "graded" },
    ],
    timeline: {
      currentAcademicYear: "2026-2027",
      currentTermCode: "HK01",
      expectedYear: 1,
      expectedSemester: "HK2",
      expectedSemesterNo: 2, // Evaluating at milestone HK1 completed
    },
  });

  // 1. GDTC and GDQP must NOT be added to expected semester credits
  assert.equal(result.scheduleProgress.expectedCreditsToDate, 13);
  assert.equal(result.scheduleProgress.earnedCreditsToDate, 13);
  assert.equal(result.scheduleProgress.creditDifference, 0);

  // 2. Missing GDTC/GDQP must NOT count as missing mandatory courses
  assert.equal(result.scheduleProgress.missingRequiredCoursesCount, 0);
  assert.equal(result.scheduleProgress.missingRequiredCredits, 0);

  // 3. Must conclude ON_TRACK, NOT BEHIND
  assert.equal(result.scheduleProgress.progressStatus, "ON_TRACK");
  assert.equal(result.scheduleProgress.isOnTrack, true);
  assert.equal(result.scheduleProgress.isBehind, false);

  // 4. Sem 1 semester plan must only count academic credits (13 TC)
  const sem1 = result.semesters.find((s) => s.semesterNo === 1);
  assert.equal(sem1?.plannedCredits, 13);
  assert.equal(sem1?.completedCredits, 13);
  assert.equal(sem1?.status, "COMPLETED");
  assert.equal(sem1?.timelineType, "PAST_COMPLETED");
});

test("Training Progress TC17: Academic semester quotas follow the teaching plan, with certificates separate", () => {
  assert.equal(getStandardSemesterPlannedCredits(1, "CQ25CT"), 13);
  assert.equal(getStandardSemesterPlannedCredits(1, "CQ22CT-PM"), 13);

  // HK2: 10 compulsory + choose 6 elective credits, rather than all 9/12 offered.
  assert.equal(getStandardSemesterPlannedCredits(2, "CQ25CT"), 16);
  assert.equal(getStandardSemesterPlannedCredits(2, "CQ22CT-PM"), 16);

  // HK3 (K49 Năm 2 HK1): 12 TC bắt buộc + 6 TC tự chọn = 18 TC (PDF Trang 2: Tổng cộng 18/21, BB 12, TC 6/9)
  assert.equal(getStandardSemesterPlannedCredits(3, "CQ24CT"), 18);

  // HK4 (K49 Năm 2 HK2): 13 TC bắt buộc + 3 TC tự chọn = 16 TC (PDF Trang 2: Tổng cộng 16/22, BB 13, TC 3/9)
  assert.equal(getStandardSemesterPlannedCredits(4, "CQ24CT"), 16);

  // HK5 (K48 Năm 3 HK1): 13 TC bắt buộc + 3 TC tự chọn = 16 TC (PDF Trang 3: Tổng cộng 16/19, BB 13, TC 3/6)
  assert.equal(getStandardSemesterPlannedCredits(5, "CQ23CT-PM"), 16);

  // HK6 (K48 Năm 3 HK2): 10 TC bắt buộc + 3 TC bổ trợ + tự chọn chuyên ngành (PDF Trang 3-4)
  // - Kỹ thuật phần mềm (PM): 10 + 3 + 6 = 19 TC (PDF Trang 4: Tổng cộng 19/22)
  assert.equal(getStandardSemesterPlannedCredits(6, "CQ23CT-PM"), 19);
  // - Mạng máy tính (MMT): 10 + 3 + 4 = 17 TC (PDF Trang 3: Tổng cộng 17/25)
  assert.equal(getStandardSemesterPlannedCredits(6, "CQ23CT-MMT"), 17);
  // - Khoa học dữ liệu (KHDL): 10 + 3 + 3 = 16 TC (PDF Trang 4: Tổng cộng 16/24)
  assert.equal(getStandardSemesterPlannedCredits(6, "CQ23CT-KHDL"), 16);

  // HK7 (K47 Năm 4 HK1): 9 TC bắt buộc + 9 TC tự chọn chuyên ngành = 18 TC (PDF Trang 5: Tổng cộng 18/21)
  assert.equal(getStandardSemesterPlannedCredits(7, "CQ22CT-PM"), 18);
  assert.equal(getStandardSemesterPlannedCredits(7, "CQ22CT-MMT"), 18);

  // HK8 (K47 Năm 4 HK2): 6 TC bắt buộc + 12 TC tự chọn chuyên ngành = 18 TC (PDF Trang 6: Tổng cộng 18/21 - 18/22)
  assert.equal(getStandardSemesterPlannedCredits(8, "CQ22CT-PM"), 18);

  // HK9 (K46 Năm 5 HK1 Tốt nghiệp): 8 TTNN + 10 ĐATN = 18 TC (PDF Trang 7: Tổng cộng 18/18)
  assert.equal(getStandardSemesterPlannedCredits(9, "CQ22CT-PM"), 18);
  assert.equal(getStandardSemesterPlannedCredits(6, "CQ24CT"), 0);
});

test("legacy partial no-risk becomes normal without changing risk states or missing-data evidence", () => {
  assert.equal(normalizeWarningBusinessStatus('PARTIAL_NO_RISK'),'NORMAL');
  for(const status of ['NORMAL','MONITORING','HIGH_RISK','VERIFY_REQUIRED','INSUFFICIENT_DATA']) assert.equal(normalizeWarningBusinessStatus(status),status);
  const result=evaluateQd600Fixture({cumulativeGpa4:2});
  assert.equal(result.businessStatus,'NORMAL');
  assert.equal(result.regulatoryCoverage.status,'PARTIAL');
  assert.equal(qd600Rule(result,'QD600_ACCUMULATED_DEBT_CREDITS').evaluationStatus,'NOT_EVALUATED');
});

test("Proxy catalog permission policy splits GET vs mutating methods", () => {
  assert.deepEqual(requiredPermission("/api/v1/classes", "GET"), ["student.read", "progress.read"]);
  assert.equal(requiredPermission("/api/v1/classes", "POST"), "academic_term.manage");
  assert.equal(requiredPermission(`/api/v1/classes/${IDS.student}`, "DELETE"), "academic_term.manage");

  assert.deepEqual(requiredPermission("/api/v1/cohorts", "GET"), ["student.read", "progress.read"]);
  assert.equal(requiredPermission("/api/v1/cohorts", "POST"), "academic_term.manage");

  assert.deepEqual(requiredPermission("/api/v1/academic-years", "GET"), ["academic_term.manage", "progress.read", "student.read"]);
  assert.equal(requiredPermission("/api/v1/academic-years", "POST"), "academic_term.manage");

  assert.deepEqual(requiredPermission("/api/v1/courses", "GET"), ["academic_term.manage", "progress.read", "student.read"]);
  assert.equal(requiredPermission("/api/v1/courses", "POST"), "academic_term.manage");

  assert.deepEqual(requiredPermission("/api/v1/training-programs", "GET"), ["academic_term.manage", "progress.read", "student.read"]);
  assert.equal(requiredPermission("/api/v1/training-programs", "POST"), "academic_term.manage");
});

test("Current handler RBAC: class_advisor has GET catalog access but cannot mutate catalogs or perform faculty evaluations", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-monorepo-cookie-regression";
  try {
    const advisorActor: Actor = {
      userId: "11111111-2222-3333-4444-555555555555",
      username: "advisor.test",
      fullName: "CVHT Test",
      grants: [
        { role: "class_advisor", scope: "assigned_classes", permission: "student.read" },
        { role: "class_advisor", scope: "assigned_classes", permission: "grade.read" },
        { role: "class_advisor", scope: "assigned_classes", permission: "decision.read" },
        { role: "class_advisor", scope: "assigned_classes", permission: "fee_policy.read" },
        { role: "class_advisor", scope: "assigned_classes", permission: "progress.read" },
        { role: "class_advisor", scope: "assigned_classes", permission: "graduation.read" },
        { role: "class_advisor", scope: "assigned_classes", permission: "graduation.export" },
        { role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.read" },
        { role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.action.create" },
        { role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.action.update" },
        { role: "class_advisor", scope: "assigned_classes", permission: "report.export" },
      ],
    };
    context.after(mockDelegateMethod(prisma, "$queryRaw", async () => actorRows(advisorActor)));
    const signed = await signAccessToken(advisorActor.userId, advisorActor.username, advisorActor);
    const cookieHeader = `sms_access_token=${signed.token}`;

    // 1. GET catalog routes succeed for GVCN
    for (const routePath of ["/classes", "/cohorts", "/academic-years", "/courses", "/training-programs"]) {
      const res = await proxyAndCurrentAuthorization(new NextRequest(`http://backend:3001/api/v1${routePath}`, {
        method: "GET",
        headers: { cookie: cookieHeader },
      }));
      assert.equal(res.headers.get("x-middleware-next"), "1", `GVCN must be allowed GET ${routePath}`);
    }

    // 2. Mutating catalog routes are FORBIDDEN (403) for GVCN
    for (const routePath of ["/classes", "/academic-years", "/courses", "/training-programs"]) {
      const res = await proxyAndCurrentAuthorization(new NextRequest(`http://backend:3001/api/v1${routePath}`, {
        method: "POST",
        headers: { cookie: cookieHeader, "content-type": "application/json" },
        body: JSON.stringify({ name: "forbidden" }),
      }));
      assert.equal(res.status, 403, `GVCN must not POST ${routePath}`);
    }

    // 3. Faculty evaluation / calculation actions are FORBIDDEN (403) for GVCN
    const forbiddenEndpoints = [
      { path: "/graduation-evaluations", method: "POST" },
      { path: `/training-progress/plans/${IDS.plan}/calculate`, method: "POST" },
      { path: "/academic-warnings/runs", method: "POST" },
      { path: "/rbac/users", method: "GET" },
      { path: `/rbac/roles/${IDS.plan}/permissions`, method: "PUT" },
      { path: "/rbac/advisor-assignments", method: "POST" },
      { path: `/academic-warnings/interventions/${IDS.plan}/assignment`, method: "PATCH" },
    ];
    for (const ep of forbiddenEndpoints) {
      const res = await proxyAndCurrentAuthorization(new NextRequest(`http://backend:3001/api/v1${ep.path}`, {
        method: ep.method,
        headers: { cookie: cookieHeader },
      }));
      assert.equal(res.status, 403, `GVCN must not ${ep.method} ${ep.path}`);
    }
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("Current handler RBAC: faculty_manager can evaluate/calculate but lacks user/role/assignment manage; admin has full access", async (context) => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-monorepo-cookie-regression";
  try {
    const deanActor: Actor = {
      userId: "22222222-3333-4444-5555-666666666666",
      username: "dean.test",
      fullName: "Ban Chu Nhiem Test",
      grants: [
        { role: "faculty_manager", scope: "faculty", permission: "student.read" },
        { role: "faculty_manager", scope: "faculty", permission: "student.export" },
        { role: "faculty_manager", scope: "faculty", permission: "grade.read" },
        { role: "faculty_manager", scope: "faculty", permission: "decision.read" },
        { role: "faculty_manager", scope: "faculty", permission: "fee_policy.read" },
        { role: "faculty_manager", scope: "faculty", permission: "progress.read" },
        { role: "faculty_manager", scope: "faculty", permission: "progress.calculate" },
        { role: "faculty_manager", scope: "faculty", permission: "graduation.read" },
        { role: "faculty_manager", scope: "faculty", permission: "graduation.evaluate" },
        { role: "faculty_manager", scope: "faculty", permission: "graduation.export" },
        { role: "faculty_manager", scope: "faculty", permission: "academic_warning.read" },
        { role: "faculty_manager", scope: "faculty", permission: "academic_warning.calculate" },
        { role: "faculty_manager", scope: "faculty", permission: "academic_warning.action.create" },
        { role: "faculty_manager", scope: "faculty", permission: "academic_warning.action.update" },
        { role: "faculty_manager", scope: "faculty", permission: "academic_warning.case.assign" },
        { role: "faculty_manager", scope: "faculty", permission: "report.export" },
      ],
    };
    const adminActor: Actor = {
      userId: "33333333-4444-5555-6666-777777777777",
      username: "admin.test",
      fullName: "Admin Test",
      grants: [
        { role: "admin", scope: "system", permission: "student.read" },
      ],
    };

    context.after(mockDelegateMethod(prisma, "$queryRaw", async (_query: unknown, userId: string) => actorRows(userId === deanActor.userId ? deanActor : adminActor)));
    const deanSigned = await signAccessToken(deanActor.userId, deanActor.username, deanActor);
    const deanCookie = `sms_access_token=${deanSigned.token}`;

    const adminSigned = await signAccessToken(adminActor.userId, adminActor.username, adminActor);
    const adminCookie = `sms_access_token=${adminSigned.token}`;

    // 1. faculty_manager can run evaluations / calculations
    const evalRes = await proxyAndCurrentAuthorization(new NextRequest("http://backend:3001/api/v1/graduation-evaluations", {
      method: "POST",
      headers: { cookie: deanCookie },
    }));
    assert.equal(evalRes.headers.get("x-middleware-next"), "1", "Dean can evaluate graduation");

    const calcRes = await proxyAndCurrentAuthorization(new NextRequest(`http://backend:3001/api/v1/training-progress/plans/${IDS.plan}/calculate`, {
      method: "POST",
      headers: { cookie: deanCookie },
    }));
    assert.equal(calcRes.headers.get("x-middleware-next"), "1", "Dean can calculate progress");

    const interventionAssignRes = await proxyAndCurrentAuthorization(new NextRequest(`http://backend:3001/api/v1/academic-warnings/interventions/${IDS.plan}/assignment`, {
      method: "PATCH",
      headers: { cookie: deanCookie },
    }));
    assert.equal(interventionAssignRes.headers.get("x-middleware-next"), "1", "Dean can assign intervention cases");

    // 2. faculty_manager CANNOT manage system configuration / users / roles / advisor assignments
    for (const route of ["/rbac/users", "/rbac/roles"]) {
      const res = await proxyAndCurrentAuthorization(new NextRequest(`http://backend:3001/api/v1${route}`, {
        method: "GET",
        headers: { cookie: deanCookie },
      }));
      assert.equal(res.status, 403, `Dean must not access ${route}`);
    }
    const rolePutRes = await proxyAndCurrentAuthorization(new NextRequest(`http://backend:3001/api/v1/rbac/roles/${IDS.plan}/permissions`, {
      method: "PUT",
      headers: { cookie: deanCookie },
    }));
    assert.equal(rolePutRes.status, 403, "Dean must not edit permissions");

    const assignRes = await proxyAndCurrentAuthorization(new NextRequest("http://backend:3001/api/v1/rbac/advisor-assignments", {
      method: "POST",
      headers: { cookie: deanCookie },
    }));
    assert.equal(assignRes.status, 403, "Dean must not manage advisor assignments");

    // 3. Admin has unrestricted access everywhere
    for (const ep of [
      { path: "/rbac/users", method: "GET" },
      { path: "/classes", method: "POST" },
      { path: `/rbac/roles/${IDS.plan}/permissions`, method: "PUT" },
      { path: "/rbac/advisor-assignments", method: "POST" },
      { path: "/graduation-evaluations", method: "POST" },
      { path: `/academic-warnings/interventions/${IDS.plan}/assignment`, method: "PATCH" },
    ]) {
      const res = await proxyAndCurrentAuthorization(new NextRequest(`http://backend:3001/api/v1${ep.path}`, {
        method: ep.method,
        headers: { cookie: adminCookie },
      }));
      assert.equal(res.headers.get("x-middleware-next"), "1", `Admin must have full access to ${ep.method} ${ep.path}`);
    }
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

function mockDelegateMethod<T extends object>(
  target: T,
  methodName: keyof T,
  mockFn: unknown,
): () => void {
  const targetRecord = target as unknown as Record<string | symbol, unknown>;
  const key = methodName as string | symbol;
  const original = targetRecord[key];
  targetRecord[key] = mockFn;
  return () => {
    targetRecord[key] = original;
  };
}

test("Warning run API filters sourceSnapshot to assigned classes", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-warning-snapshot";
  const cleanups: Array<() => void> = [];
  // This fixture has no live progress/departure records. Keep all persistence mocked.
  cleanups.push(mockDelegateMethod(prisma.student, "findMany", async () => []));
  const actor: Actor = {
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    username: "advisor.snapshot",
    fullName: "Advisor Snapshot",
    grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.read" }],
  };
  try {
    const signed = await signAccessToken(actor.userId, actor.username, actor);
    cleanups.push(mockDelegateMethod(prisma, "$queryRaw", async () => actor.grants.map((grant) => ({
      id: actor.userId,
      username: actor.username,
      full_name: actor.fullName,
      role_code: grant.role,
      data_scope: grant.scope,
      permission_code: grant.permission,
    }))));
    cleanups.push(mockDelegateMethod(prisma.academicWarningRun, "findFirst", async () => ({ id: IDS.plan })));
    cleanups.push(mockDelegateMethod(prisma.academicWarningRun, "findUnique", async (args: { select?: unknown }) => args.select
      ? { assessmentAcademicTermId: IDS.term, cohortId: IDS.courseB, trainingProgramId: IDS.student }
      : {
          id: IDS.plan,
          cohortId: IDS.courseB,
          trainingProgramId: IDS.student,
          assessmentAcademicTermId: IDS.term,
          policyId: null,
          policyVersion: 1,
          completionRunId: null,
          progressRunId: null,
          runMode: "OFFICIAL",
          status: "completed",
          totalStudents: 2,
          warningStudents: 2,
          mediumStudents: 1,
          highStudents: 1,
          errorMessage: null,
          startedAt: new Date("2026-01-01"),
          completedAt: new Date("2026-01-01"),
          sourceSnapshot: {
            excludedStandingCount: 2,
            excludedStandingStudents: [
              { id: "leave-inside", classId: IDS.courseA, academicStandingSources: { decisions: [{ number: "inside-decision" }] } },
              { id: "leave-outside", classId: "99999999-9999-4999-8999-999999999999", academicStandingSources: { decisions: [{ number: "outside-decision" }] } },
            ],
            students: [
              { id: "inside", classId: IDS.courseA, name: "Inside" },
              { id: "outside", classId: "99999999-9999-4999-8999-999999999999", name: "Outside" },
            ],
          },
          sourceSnapshotHash: "hash",
          sourceCapturedAt: new Date("2026-01-01"),
        }));
    cleanups.push(mockDelegateMethod(prisma.classAdvisorAssignment, "findMany", async () => [{ classId: IDS.courseA, academicTermId: IDS.term }]));
    cleanups.push(mockDelegateMethod(prisma.class, "findMany", async () => [{ id: IDS.courseA, cohortId: IDS.courseB }]));
    cleanups.push(mockDelegateMethod(prisma.academicWarningStudentResult, "findMany", async () => [
      { maxSeverity: "medium", reasonCount: 1 },
    ]));
    cleanups.push(mockDelegateMethod(prisma.cohort, "findUnique", async () => ({ sCohortCode: "K50" })));
    cleanups.push(mockDelegateMethod(prisma.trainingProgram, "findUnique", async () => ({ sProgramCode: "CNTT" })));
    cleanups.push(mockDelegateMethod(prisma.academicTerm, "findUnique", async () => ({ sTermCode: "HK01", sIsSummer: false })));

    const response = await getWarningRunRoute(new NextRequest(`http://backend:3001/api/v1/academic-warnings/runs/${IDS.plan}`, {
      headers: { cookie: `sms_access_token=${signed.token}` },
    }), { params: Promise.resolve({ runId: IDS.plan }) });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.deepEqual(payload.sourceSnapshot.students.map((student: { id: string }) => student.id), ["inside"]);
    assert.deepEqual(payload.sourceSnapshot.excludedStandingStudents.map((student: { id: string }) => student.id), ["leave-inside"]);
    assert.equal(payload.sourceSnapshot.excludedStandingCount, 1);
    assert.deepEqual(payload.sourceSnapshot.scopeRestriction.classIds, [IDS.courseA]);
    assert.equal(payload.totalStudents, 1);
  } finally {
    cleanups.reverse().forEach((cleanup) => cleanup());
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("admin warning run API keeps the complete source snapshot", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-warning-admin";
  const cleanups: Array<() => void> = [];
  // This fixture has no live progress/departure records. Keep all persistence mocked.
  cleanups.push(mockDelegateMethod(prisma.student, "findMany", async () => []));
  const actor: Actor = {
    userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    username: "admin.warning",
    fullName: "Admin Warning",
    grants: [{ role: "admin", scope: "system", permission: "academic_warning.read" }],
  };
  try {
    const signed = await signAccessToken(actor.userId, actor.username, actor);
    cleanups.push(mockDelegateMethod(prisma, "$queryRaw", async () => actor.grants.map((grant) => ({
      id: actor.userId, username: actor.username, full_name: actor.fullName,
      role_code: grant.role, data_scope: grant.scope, permission_code: grant.permission,
    }))));
    cleanups.push(mockDelegateMethod(prisma.academicWarningRun, "findFirst", async () => ({ id: IDS.plan })));
    cleanups.push(mockDelegateMethod(prisma.academicWarningRun, "findUnique", async (args: { select?: unknown }) => args.select
      ? { assessmentAcademicTermId: IDS.term, cohortId: IDS.courseB, trainingProgramId: IDS.student }
      : {
          id: IDS.plan,
          cohortId: IDS.courseB,
          trainingProgramId: IDS.student,
          assessmentAcademicTermId: IDS.term,
          policyId: null,
          policyVersion: 1,
          completionRunId: null,
          progressRunId: null,
          runMode: "OFFICIAL",
          status: "completed",
          totalStudents: 2,
          warningStudents: 1,
          mediumStudents: 1,
          highStudents: 0,
          errorMessage: null,
          startedAt: new Date("2026-01-01"),
          completedAt: new Date("2026-01-01"),
          sourceSnapshot: {
            students: [
              { id: "inside", classId: IDS.courseA },
              { id: "outside", classId: "99999999-9999-4999-8999-999999999999" },
            ],
          },
          sourceSnapshotHash: "hash",
          sourceCapturedAt: new Date("2026-01-01"),
        }));
    cleanups.push(mockDelegateMethod(prisma.academicWarningStudentResult, "findMany", async () => [
      { maxSeverity: "medium", reasonCount: 1 },
      { maxSeverity: "none", reasonCount: 0 },
    ]));
    cleanups.push(mockDelegateMethod(prisma.cohort, "findUnique", async () => ({ sCohortCode: "K50" })));
    cleanups.push(mockDelegateMethod(prisma.trainingProgram, "findUnique", async () => ({ sProgramCode: "CNTT" })));
    cleanups.push(mockDelegateMethod(prisma.academicTerm, "findUnique", async () => ({ sTermCode: "HK01", sIsSummer: false })));

    const response = await getWarningRunRoute(new NextRequest(`http://backend:3001/api/v1/academic-warnings/runs/${IDS.plan}`, {
      headers: { cookie: `sms_access_token=${signed.token}` },
    }), { params: Promise.resolve({ runId: IDS.plan }) });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.deepEqual(payload.sourceSnapshot.students.map((student: { id: string }) => student.id), ["inside", "outside"]);
    assert.equal(payload.totalStudents, 2);
  } finally {
    cleanups.reverse().forEach((cleanup) => cleanup());
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("student.read alone cannot access intervention notes through warning API", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-warning-notes";
  const cleanups: Array<() => void> = [];
  const actor: Actor = {
    userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    username: "student.reader",
    fullName: "Student Reader",
    grants: [{ role: "communications", scope: "faculty", permission: "student.read" }],
  };
  try {
    const signed = await signAccessToken(actor.userId, actor.username, actor);
    cleanups.push(mockDelegateMethod(prisma, "$queryRaw", async () => actor.grants.map((grant) => ({
      id: actor.userId, username: actor.username, full_name: actor.fullName,
      role_code: grant.role, data_scope: grant.scope, permission_code: grant.permission,
    }))));
    const response = await getStudentWarningsRoute(new NextRequest(`http://backend:3001/api/v1/academic-warnings/students/${IDS.student}`, {
      headers: { cookie: `sms_access_token=${signed.token}` },
    }), { params: Promise.resolve({ studentId: IDS.student }) });
    assert.equal(response.status, 403);
  } finally {
    cleanups.reverse().forEach((cleanup) => cleanup());
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("academic warning read and action update still enforce assigned-student scope", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-warning-scope";
  const cleanups: Array<() => void> = [];
  const actor: Actor = {
    userId: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    username: "advisor.scope.warning",
    fullName: "Advisor Scope Warning",
    grants: [
      { role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.read" },
      { role: "class_advisor", scope: "assigned_classes", permission: "academic_warning.action.update" },
    ],
  };
  try {
    const signed = await signAccessToken(actor.userId, actor.username, actor);
    cleanups.push(mockDelegateMethod(prisma, "$queryRaw", async () => actor.grants.map((grant) => ({
      id: actor.userId, username: actor.username, full_name: actor.fullName,
      role_code: grant.role, data_scope: grant.scope, permission_code: grant.permission,
    }))));
    cleanups.push(mockDelegateMethod(prisma.classAdvisorAssignment, "findMany", async () => [{ classId: IDS.courseA }]));
    cleanups.push(mockDelegateMethod(prisma.class, "findMany", async () => [{ classId: "ASSIGNED_CLASS" }]));
    cleanups.push(mockDelegateMethod(prisma.student, "findFirst", async () => null));
    cleanups.push(mockDelegateMethod(prisma.warningAction, "findUnique", async () => ({ studentId: IDS.student, runId: null })));

    const warningResponse = await getStudentWarningsRoute(new NextRequest(`http://backend:3001/api/v1/academic-warnings/students/${IDS.student}`, {
      headers: { cookie: `sms_access_token=${signed.token}` },
    }), { params: Promise.resolve({ studentId: IDS.student }) });
    assert.equal(warningResponse.status, 404);

    const actionResponse = await patchWarningActionRoute(new NextRequest(`http://backend:3001/api/v1/academic-warnings/actions/${IDS.plan}`, {
      method: "PATCH",
      headers: { cookie: `sms_access_token=${signed.token}`, "content-type": "application/json" },
      body: JSON.stringify({ note: "out of scope" }),
    }), { params: Promise.resolve({ id: IDS.plan }) });
    assert.equal(actionResponse.status, 404);
  } finally {
    cleanups.reverse().forEach((cleanup) => cleanup());
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("faculty warning run API cannot read a run outside its training programs", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-warning-faculty-scope";
  const cleanups: Array<() => void> = [];
  const actor: Actor = {
    userId: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
    username: "faculty.scope.warning",
    fullName: "Faculty Scope Warning",
    grants: [{ role: "faculty_manager", scope: "faculty", permission: "academic_warning.read" }],
  };
  try {
    const signed = await signAccessToken(actor.userId, actor.username, actor);
    cleanups.push(mockDelegateMethod(prisma, "$queryRaw", async () => actor.grants.map((grant) => ({
      id: actor.userId, username: actor.username, full_name: actor.fullName,
      role_code: grant.role, data_scope: grant.scope, permission_code: grant.permission,
    }))));
    cleanups.push(mockDelegateMethod(prisma.lecturerProfile, "findUnique", async () => ({ facultyCode: "CNTT" })));
    cleanups.push(mockDelegateMethod(prisma.trainingProgram, "findMany", async () => [{ id: IDS.courseA }]));
    cleanups.push(mockDelegateMethod(prisma.academicWarningRun, "findFirst", async (args: {
      where?: { AND?: Array<{ id?: string; OR?: Array<{ trainingProgramId?: { in?: string[] } }> }> };
    }) => {
      const programIds = args.where?.AND?.flatMap((part) =>
        part.OR?.flatMap((alternative) => alternative.trainingProgramId?.in ?? []) ?? [],
      ) ?? [];
      assert.deepEqual(programIds, [IDS.courseA]);
      return null;
    }));

    const response = await getWarningRunRoute(new NextRequest(`http://backend:3001/api/v1/academic-warnings/runs/${IDS.plan}`, {
      headers: { cookie: `sms_access_token=${signed.token}` },
    }), { params: Promise.resolve({ runId: IDS.plan }) });
    assert.equal(response.status, 404);
  } finally {
    cleanups.reverse().forEach((cleanup) => cleanup());
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("Data Scope: studentScopeWhere filters correctly for faculty_manager, class_advisor, and admin", async () => {
  const cleanups: Array<() => void> = [];
  try {
    const deanActor: Actor = {
      userId: "44444444-5555-6666-7777-888888888888",
      username: "dean.scope",
      fullName: "Dean Scope Test",
      grants: [{ role: "faculty_manager", scope: "faculty", permission: "student.read" }],
    };

    const advisorActor: Actor = {
      userId: "55555555-6666-7777-8888-999999999999",
      username: "advisor.scope",
      fullName: "Advisor Scope Test",
      grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "student.read" }],
    };

    const adminActor: Actor = {
      userId: "66666666-7777-8888-9999-000000000000",
      username: "admin.scope",
      fullName: "Admin Scope Test",
      grants: [{ role: "admin", scope: "system", permission: "student.read" }],
    };

    // Mock Prisma for Dean: facultyCode "CNTT" -> programs ["CQ22CT-PM", "CQ25CT"]
    cleanups.push(mockDelegateMethod(prisma.lecturerProfile, "findUnique", async () => ({ facultyCode: "CNTT" })));
    cleanups.push(mockDelegateMethod(prisma.trainingProgram, "findMany", async () => [
      { sProgramCode: "CQ22CT-PM" },
      { sProgramCode: "CQ25CT" },
    ]));

    const deanScope = await studentScopeWhere(deanActor);
    assert.deepEqual(deanScope, {
      OR: [{ sStudyProgramId: { in: ["CQ22CT-PM", "CQ25CT"] } }],
    });

    // Mock Prisma for Advisor: assignment to class "class-uuid-1" -> classId "ITK46A"
    cleanups.push(mockDelegateMethod(prisma.classAdvisorAssignment, "findMany", async () => [{ classId: "class-uuid-1" }]));
    cleanups.push(mockDelegateMethod(prisma.class, "findMany", async () => [{ classId: "ITK46A" }]));

    const advisorScope = await studentScopeWhere(advisorActor);
    assert.deepEqual(advisorScope, {
      OR: [{ sClassStudentId: { in: ["ITK46A"] } }],
    });

    // Admin scope is unrestricted {}
    const adminScope = await studentScopeWhere(adminActor);
    assert.deepEqual(adminScope, {});
  } finally {
    cleanups.reverse().forEach((c) => c());
  }
});

test("Data Scope: requireStudentPermission enforces detail-by-id scoping for faculty and assigned class", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-monorepo-cookie-regression";
  const cleanups: Array<() => void> = [];
  try {
    const deanActor: Actor = {
      userId: "77777777-8888-9999-aaaa-bbbbbbbbbbbb",
      username: "dean.detail",
      fullName: "Dean Detail",
      grants: [{ role: "faculty_manager", scope: "faculty", permission: "student.read" }],
    };

    const advisorActor: Actor = {
      userId: "88888888-9999-aaaa-bbbb-cccccccccccc",
      username: "advisor.detail",
      fullName: "Advisor Detail",
      grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "student.read" }],
    };

    const deanSigned = await signAccessToken(deanActor.userId, deanActor.username, deanActor);
    const advisorSigned = await signAccessToken(advisorActor.userId, advisorActor.username, advisorActor);

    // Mock DB queries for studentScopeWhere
    cleanups.push(mockDelegateMethod(prisma.lecturerProfile, "findUnique", async () => ({ facultyCode: "CNTT" })));
    cleanups.push(mockDelegateMethod(prisma.trainingProgram, "findMany", async () => [{ sProgramCode: "CQ22CT-PM" }]));
    cleanups.push(mockDelegateMethod(prisma.classAdvisorAssignment, "findMany", async () => [{ classId: "class-uuid-1" }]));
    cleanups.push(mockDelegateMethod(prisma.class, "findMany", async () => [{ classId: "ITK46A" }]));

    // Mock prisma.$queryRaw for getActorById in requirePermission
    cleanups.push(mockDelegateMethod(prisma, "$queryRaw", async (_strings: TemplateStringsArray, ...values: unknown[]) => {
      const uid = values[0];
      if (uid === deanActor.userId) {
        return deanActor.grants.map((g) => ({
          id: deanActor.userId,
          username: deanActor.username,
          full_name: deanActor.fullName,
          role_code: g.role,
          data_scope: g.scope,
          permission_code: g.permission,
        }));
      }
      if (uid === advisorActor.userId) {
        return advisorActor.grants.map((g) => ({
          id: advisorActor.userId,
          username: advisorActor.username,
          full_name: advisorActor.fullName,
          role_code: g.role,
          data_scope: g.scope,
          permission_code: g.permission,
        }));
      }
      return [];
    }));

    // Mock student lookup: SV_ACCESSIBLE exists within scope, SV_OTHER is filtered out
    cleanups.push(mockDelegateMethod(prisma.student, "findFirst", async (args: { where: { AND: unknown[] } }) => {
      const whereStr = JSON.stringify(args.where);
      if (whereStr.includes("SV_ACCESSIBLE")) {
        return { id: "student-accessible-id" };
      }
      return null;
    }));

    // Dean accessing student inside faculty
    const deanOkReq = new NextRequest("http://backend:3001/api/v1/students/SV_ACCESSIBLE", {
      headers: { authorization: `Bearer ${deanSigned.token}` },
    });
    const deanOk = await requireStudentPermission(deanOkReq, "SV_ACCESSIBLE", "student.read");
    assert.equal(deanOk.authorized, true);

    // Dean accessing student outside faculty -> 404
    const deanBlockedReq = new NextRequest("http://backend:3001/api/v1/students/SV_OTHER_FACULTY", {
      headers: { authorization: `Bearer ${deanSigned.token}` },
    });
    const deanBlocked = await requireStudentPermission(deanBlockedReq, "SV_OTHER_FACULTY", "student.read");
    assert.equal(deanBlocked.authorized, false);
    if (!deanBlocked.authorized) {
      assert.equal(deanBlocked.response.status, 404);
    }

    // Advisor accessing student inside assigned class
    const advisorOkReq = new NextRequest("http://backend:3001/api/v1/students/SV_ACCESSIBLE", {
      headers: { authorization: `Bearer ${advisorSigned.token}` },
    });
    const advisorOk = await requireStudentPermission(advisorOkReq, "SV_ACCESSIBLE", "student.read");
    assert.equal(advisorOk.authorized, true);

    // Advisor accessing student outside assigned class -> 404
    const advisorBlockedReq = new NextRequest("http://backend:3001/api/v1/students/SV_OTHER_CLASS", {
      headers: { authorization: `Bearer ${advisorSigned.token}` },
    });
    const advisorBlocked = await requireStudentPermission(advisorBlockedReq, "SV_OTHER_CLASS", "student.read");
    assert.equal(advisorBlocked.authorized, false);
    if (!advisorBlocked.authorized) {
      assert.equal(advisorBlocked.response.status, 404);
    }
  } finally {
    cleanups.reverse().forEach((c) => c());
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});

test("Data Scope: ExportService enforces studentScope and rejects out-of-scope targets", async () => {
  const cleanups: Array<() => void> = [];
  try {
    cleanups.push(mockDelegateMethod(prisma.student, "findFirst", async (args: { where: { AND: unknown[] } }) => {
      const str = JSON.stringify(args.where);
      if (str.includes("IN_SCOPE_SV")) {
        return {
          id: "student-1",
          sStudentId: "IN_SCOPE_SV",
          sFullName: "Nguyen Van InScope",
          sClassStudentId: "ITK46A",
          sStudyProgramId: "CQ22CT-PM",
          sBirthDate: new Date("2003-01-01"),
          sGender: "Nam",
        };
      }
      return null;
    }));

    cleanups.push(mockDelegateMethod(prisma.studentTermSummary, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma.studentConductRecord, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma.studentDecision, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma.academicWarningStudentResult, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma.warningAction, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma.trainingProgressCompletionStudentResult, "findFirst", async () => null));
    cleanups.push(mockDelegateMethod(prisma, "$queryRaw", async () => []));

    // 1. Export inside scope -> returns PDF artifact
    const inScopeExport = await ExportService.create(
      "pdf",
      "student-profile",
      { studentId: "IN_SCOPE_SV" },
      { sClassStudentId: { in: ["ITK46A"] } },
    );
    assert.ok(inScopeExport !== null);
    assert.equal(inScopeExport.contentType, "application/pdf");

    // 2. Export outside scope -> returns null (scoped out)
    const outOfScopeExport = await ExportService.create(
      "pdf",
      "student-profile",
      { studentId: "OUT_OF_SCOPE_SV" },
      { sClassStudentId: { in: ["ITK46A"] } },
    );
    assert.equal(outOfScopeExport, null);
  } finally {
    cleanups.reverse().forEach((c) => c());
  }
});

test("Data Scope: classScopeWhere restricts classes to assigned classes for class_advisor", async () => {
  const cleanups: Array<() => void> = [];
  try {
    const advisorActor: Actor = {
      userId: "99999999-aaaa-bbbb-cccc-dddddddddddd",
      username: "advisor.class.test",
      fullName: "Advisor Class Test",
      grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "student.read" }],
    };

    const adminActor: Actor = {
      userId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      username: "admin.class.test",
      fullName: "Admin Class Test",
      grants: [{ role: "admin", scope: "system", permission: "class.manage" }],
    };

    // 1. Advisor with assigned classes -> returns assigned class IDs
    cleanups.push(mockDelegateMethod(prisma.classAdvisorAssignment, "findMany", async () => [
      { classId: "class-uuid-itk46a" },
    ]));

    const advisorScope = await classScopeWhere(advisorActor);
    assert.deepEqual(advisorScope, {
      OR: [{ id: { in: ["class-uuid-itk46a"] } }],
    });

    // 2. Admin actor -> returns empty filter {} (global)
    const adminScope = await classScopeWhere(adminActor);
    assert.deepEqual(adminScope, {});
  } finally {
    cleanups.reverse().forEach((c) => c());
  }
});

test("Data Scope: ClassesService and GET /classes enforce scope and query param cannot expand scope", async () => {
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-secret-for-monorepo-cookie-regression";
  const cleanups: Array<() => void> = [];
  try {
    const advisorActor: Actor = {
      userId: "12345678-1234-1234-1234-123456789012",
      username: "advisor.api.test",
      fullName: "Advisor Api Test",
      grants: [{ role: "class_advisor", scope: "assigned_classes", permission: "student.read" }],
    };
    const advisorToken = await signAccessToken(advisorActor.userId, advisorActor.username, advisorActor);

    // Mock assignments: advisor only has class-1 (ITK46A)
    cleanups.push(mockDelegateMethod(prisma.classAdvisorAssignment, "findMany", async () => [
      { classId: "class-uuid-1" },
    ]));

    // Mock prisma.$queryRaw for getActorById in requirePermission
    cleanups.push(mockDelegateMethod(prisma, "$queryRaw", async () => [
      {
        id: advisorActor.userId,
        username: advisorActor.username,
        full_name: advisorActor.fullName,
        role_code: "class_advisor",
        data_scope: "assigned_classes",
        permission_code: "student.read",
      },
    ]));

    // Track what query gets executed
    let lastWhereExecuted: unknown = null;
    cleanups.push(mockDelegateMethod(prisma.class, "count", async (args: { where: unknown }) => {
      lastWhereExecuted = args.where;
      return 1;
    }));
    cleanups.push(mockDelegateMethod(prisma.class, "findMany", async () => [
      {
        id: "class-uuid-1",
        classId: "ITK46A",
        className: "Công nghệ thông tin K46A",
        cohortId: "cohort-1",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]));
    cleanups.push(mockDelegateMethod(prisma.cohort, "findMany", async () => []));
    cleanups.push(mockDelegateMethod(prisma.student, "count", async () => 0));
    cleanups.push(mockDelegateMethod(prisma.student, "groupBy", async () => []));
    cleanups.push(mockDelegateMethod(prisma.user, "findMany", async () => []));

    // Request with query parameter searching for an unassigned class "ITK45B"
    const req = new NextRequest("http://backend:3001/api/v1/classes?q=ITK45B", {
      headers: { authorization: `Bearer ${advisorToken.token}` },
    });
    const res = await getClassesRoute(req);
    assert.equal(res.status, 200);

    // Verify that the Prisma where clause combined scopeWhere and the query filter inside AND
    const whereStr = JSON.stringify(lastWhereExecuted);
    assert.ok(whereStr.includes("class-uuid-1"), "Where clause must contain assigned class ID in scope");
    assert.ok(whereStr.includes("ITK45B"), "Where clause must contain query filter");
    // Verify structure has AND with scopeWhere
    const parsedWhere = lastWhereExecuted as { AND: Array<Record<string, unknown>> };
    assert.ok(Array.isArray(parsedWhere.AND), "Must use AND array to strictly bound results by scope");

    // Detail-by-id: accessing unassigned class -> 404
    cleanups.push(mockDelegateMethod(prisma.class, "findFirst", async (args: { where: { AND: Array<Record<string, unknown>> } }) => {
      const targetClause = args.where.AND[0] as { OR?: Array<{ id?: string; classId?: string }> };
      const scopeClause = args.where.AND[2] as { OR?: Array<{ id?: { in?: string[] } }> };
      const requestedId = targetClause?.OR?.[0]?.id;
      const allowedIds = scopeClause?.OR?.[0]?.id?.in || [];

      if (requestedId && allowedIds.includes(requestedId)) {
        return {
          id: requestedId,
          classId: "ITK46A",
          className: "CNTT K46A",
          cohortId: null,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
      }
      return null;
    }));

    const detailOkReq = new NextRequest("http://backend:3001/api/v1/classes/class-uuid-1", {
      headers: { authorization: `Bearer ${advisorToken.token}` },
    });
    const detailOkRes = await getClassDetailRoute(detailOkReq, { params: Promise.resolve({ id: "class-uuid-1" }) });
    assert.equal(detailOkRes.status, 200);

    const detailBlockedReq = new NextRequest("http://backend:3001/api/v1/classes/class-uuid-unassigned", {
      headers: { authorization: `Bearer ${advisorToken.token}` },
    });
    const detailBlockedRes = await getClassDetailRoute(detailBlockedReq, { params: Promise.resolve({ id: "class-uuid-unassigned" }) });
    assert.equal(detailBlockedRes.status, 404);
  } finally {
    cleanups.reverse().forEach((c) => c());
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
