const path = require("node:path");
const { spawnSync } = require("node:child_process");

const shim = path.join(__dirname, "node-test-shim.cjs");
const existingOptions = process.env.NODE_OPTIONS || "";
const env = {
  ...process.env,
  // Unit tests mock persistence. A missing mock must fail, never use the
  // developer's inherited operational database or signing secret.
  DATABASE_URL: "postgresql://unit_test:unit_test@127.0.0.1:1/sews_unit_test?connect_timeout=1",
  JWT_SECRET: "unit-tests-only-signing-secret-never-used-by-apps",
  NODE_OPTIONS: `${existingOptions} --require=${JSON.stringify(shim)}`.trim(),
};
const cli = require.resolve("tsx/cli");
const requestedTests = process.argv.slice(2);
const testFiles = requestedTests.length ? requestedTests : [
  "tests/backend.test.ts",
  "tests/dashboard-historical-scope.test.ts",
  "tests/dashboard-period.test.ts",
  "tests/term-options.test.ts",
  "tests/term-history.test.ts",
  "tests/school-data-read-only.test.ts",
  "tests/sync-source.test.ts",
  "tests/sync-class-discovery.test.ts",
  "tests/sync-map.test.ts",
  "tests/sync-diff.test.ts",
  "tests/sync-permissions.test.ts",
  "tests/sync-apply.test.ts",
  "tests/sync-service.test.ts",
  "tests/sync-cli.test.ts",
  "tests/graduation-block.test.ts",
  "tests/credit-recognition.test.ts",
  "tests/unfinished-grade-letters.test.ts",
  "tests/review-display-fixes.test.ts",
  "tests/graduation-run-groups.test.ts",
  "tests/auth-session-revocation.test.ts",
  "tests/permission-before-validation.test.ts",
  "tests/server-messages.test.ts",
  "tests/pdf-export-regression.test.ts",
  "tests/warning-run-export.test.ts",
  "tests/system-integrity.test.ts",
  "tests/student-display-integrity.test.ts",
  "tests/student-display-seven-fixes.test.ts",
  "tests/plan-course-snapshot.test.ts",
  "tests/plan-program-courses.test.ts",
  "tests/academic-warning-special-cases.test.ts",
  "tests/lazy-loading.test.ts",
  "tests/performance-loading.test.ts",
  "tests/student-list-order.test.ts",
  "tests/student-export.test.ts",
  "tests/user-messages.test.ts",
  "tests/student-monitoring-scope.test.ts",
  "tests/revoked-assignment-scope.test.ts",
  "tests/decision-recording-period.test.ts",
  "tests/student-class-departure.test.ts",
  "tests/student-study-suspension.test.ts",
  "tests/credit-milestone.test.ts",
  "tests/academic-course-rules.test.ts",
  "tests/academic-debt-blocks.test.ts",
  "tests/academic-debt-warning-levels.test.ts",
  "tests/early-warning.test.ts",
  "tests/academic-standing.test.ts",
  "tests/decision-classifier.test.ts",
  "tests/warning-sequence.test.ts",
  "tests/student-warning-sequence.test.ts",
  "tests/source-quality.test.ts",
  "tests/academic-warning-automation.test.ts",
  "tests/academic-warning-qd600-run-contract.test.ts",
  "tests/academic-warning-term-selection.test.ts",
  "tests/warning-report-coverage.test.ts",
  "tests/academic-warning-evidence.test.ts",
  "tests/graduation-spec.test.ts",
  "tests/graduation-without-conduct.test.ts",
  "tests/graduation-output-evidence.test.ts",
  "tests/intervention-api.test.ts",
  "tests/intervention-cases.test.ts",
  "tests/warning-history-display.test.ts",
  "tests/warning-result-chronology.test.ts",
  "tests/actual-study-semester.test.ts",
  "tests/student-progress-cohort.test.ts",
  "tests/export-wording.test.ts",
];
const result = spawnSync(process.execPath, [
  cli,
  "--test",
  ...testFiles,
], {
  cwd: path.join(__dirname, ".."),
  env,
  stdio: "inherit",
});

process.exit(result.status ?? 1);
