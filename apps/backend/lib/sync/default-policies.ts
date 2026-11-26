/** The two warning policies a new database starts with. Existing policies are never touched. */
export function qd600AcademicWarningPolicyDefinition() {
  return {
    schemaVersion: 1,
    engineVersion: "academic-warning-qd600-article18-pending-v1",
    evaluationProfile: "QD600_ARTICLE_18",
    executionMode: "NOT_YET_ACTIVE_FOR_EVALUATION",
    regulatory: {
      sourceCode: "QD600-DHDL-2021",
      sourceName: "Quyết định 600/QĐ-ĐHĐL ban hành Quy chế đào tạo trình độ đại học của Trường Đại học Đà Lạt",
      sourceVersion: "600/QĐ-ĐHĐL@2021-08-31",
      issuedDate: "2021-08-31",
      effectiveFromAcademicYear: "2021-2022",
      applicableFromCohort: "K45",
      applicableCohortIds: [] as string[],
      articleRefs: ["Điều 18"],
      documentChecksum: "6e1932e7a8463e7f64785894f97a27c6783d50d0833f7b1632e343e2906bd3d3",
    },
    thresholds: {
      failedCreditRatio: { operator: ">", value: 0.5 },
      accumulatedDebtCredits: { operator: ">", value: 24 },
      termGpa: { firstSemesterBelow: 0.8, subsequentSemesterBelow: 1.0 },
      cumulativeGpaByYear: [
        { yearLevel: 1, gpa4Below: 1.2 },
        { yearLevel: 2, gpa4Below: 1.4 },
        { yearLevel: 3, gpa4Below: 1.6 },
        { yearLevel: 4, gpa4Below: 1.8 },
      ],
    },
    advisory: { earlyWarningMarginGpa4: 0.2, advisoryOnly: true },
    requiredCapabilities: [
      "FIRST_TERM_DETECTION",
      "YEAR_LEVEL_CLASSIFICATION",
      "FAILED_CREDIT_CALCULATION",
      "ACCUMULATED_DEBT_CREDIT_CALCULATION",
      "SUMMER_MAIN_TERM_MERGE_VERIFIED",
    ],
  };
}

export function legacyAcademicWarningPolicyDefinition({
  label = "Chính sách cảnh báo nội bộ legacy",
  termGpaThreshold = 2,
  cumulativeGpaThreshold = 2,
  conductScoreThreshold = 50,
} = {}) {
  return {
    schemaVersion: 1,
    engineVersion: "academic-warning-legacy-v1",
    evaluationProfile: "LEGACY_ADVISORY",
    executionMode: "LEGACY_SCALAR_RULES",
    advisory: {
      label,
      description: "Chính sách cảnh báo nội bộ dùng các scalar và signal legacy của SEWS.",
    },
    thresholds: {
      termGpa4Below: termGpaThreshold,
      cumulativeGpa4Below: cumulativeGpaThreshold,
      conductScoreBelow: conductScoreThreshold,
    },
    enabledSignals: [
      "REGISTRATION_BEHIND",
      "PROGRAM_PROGRESS_BEHIND",
      "LOW_TERM_GPA",
      "LOW_CUMULATIVE_GPA",
      "LOW_CONDUCT_SCORE",
      "ACADEMIC_WARNING_DECISION",
    ],
    requiredCapabilities: [] as string[],
  };
}
