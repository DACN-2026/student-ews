const fs = require("node:fs");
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
// Every test file, so a new one is never left out and a removed one never lingers in a list.
const testFiles = requestedTests.length ? requestedTests
  : fs.readdirSync(path.join(__dirname, "..", "tests")).filter((name) => name.endsWith(".test.ts")).sort().map((name) => `tests/${name}`);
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
