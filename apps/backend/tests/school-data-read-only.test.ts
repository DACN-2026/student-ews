import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const SCHOOL = /^[A-Z]+ \/(students|grades|decisions|decision-types|fee-policies|fee-policy-types|classes|cohorts|courses|academic-years|training-programs)(\/|$)/;
const operations: string[] = JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests/fixtures/api-operations.json"), "utf8"));

test("school data has no write operation except finalizing a term's grades", () => {
  assert.deepEqual(operations.filter(item => SCHOOL.test(item) && !item.startsWith("GET ")),
    ["POST /academic-years/{param}/terms/{param}/finalize-grades"]);
});
