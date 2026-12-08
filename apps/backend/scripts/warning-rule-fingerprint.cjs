// The files whose content decides a stored warning result. A change to any of them must be answered in
// tests/fixtures/warning-rule-version.json, normally together with a new QD600_RULE_ENGINE_VERSION.
// Print the current value: node scripts/warning-rule-fingerprint.cjs
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const RULE_FILES = [
  "lib/academic-course-rules.ts",
  "lib/academic-decision-classifier.cjs",
  "lib/academic-timeline/warning-sequence.ts",
  "lib/course-recognition.ts",
  "lib/k44-elective-blocks.ts",
  "lib/semester-teaching-requirements.ts",
  "lib/services/academic-debt.ts",
  "lib/services/academic-standing-rules.ts",
  "lib/services/academic-warning-capabilities.ts",
  "lib/services/academic-warning-qd600-rules.ts",
  "lib/services/early-warning-signals.ts",
  "lib/services/warning-regulatory-assessment.ts",
];

function ruleFingerprint(read = file => fs.readFileSync(path.join(__dirname, "..", file), "utf8")) {
  const hash = crypto.createHash("sha256");
  for (const file of RULE_FILES) {
    // Line endings differ between checkouts; the version string itself is compared separately.
    const content = read(file).replace(/\r\n/g, "\n").replace(/progress-v\d+/g, "progress-v?");
    hash.update(`${file}\n${content}\n`);
  }
  return hash.digest("hex");
}

module.exports = { RULE_FILES, ruleFingerprint };
if (require.main === module) console.log(ruleFingerprint());
