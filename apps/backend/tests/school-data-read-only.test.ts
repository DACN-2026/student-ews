import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { requiredPermission } from "../lib/auth/api-permissions";

const SCHOOL = /^[A-Z]+ \/(students|grades|decisions|decision-types|fee-policies|fee-policy-types|classes|cohorts|courses|academic-years|training-programs)(\/|$)/;
const operations: string[] = JSON.parse(fs.readFileSync(path.join(process.cwd(), "tests/fixtures/api-operations.json"), "utf8"));

test("school data has no write operation except finalizing a term's grades", () => {
  assert.deepEqual(operations.filter(item => SCHOOL.test(item) && !item.startsWith("GET ")),
    ["POST /academic-years/{param}/terms/{param}/finalize-grades"]);
});

const REMOVED = ["student.create", "student.update", "student.delete", "student.import", "grade.import",
  "decision.create", "decision.update", "decision.delete", "decision.import",
  "fee_policy.create", "fee_policy.update", "fee_policy.delete", "fee_policy.import", "class.manage"];
const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), "utf8");

test("write permissions for school data no longer exist", () => {
  for (const file of ["prisma/seed.ts", "lib/auth/api-permissions.ts"]) {
    for (const code of REMOVED) assert.ok(!read(file).includes(`"${code}"`), `${file} still names ${code}`);
  }
  const migration = read("prisma/migrations/20261126000000_read_only_school_data/migration.sql");
  for (const code of REMOVED) assert.ok(migration.includes(`'${code}'`), `migration keeps ${code}`);
});

test("any write on school data is denied by default", () => {
  for (const route of ["/api/v1/students", "/api/v1/students/x/decisions", "/api/v1/students/x/fee-policies",
    "/api/v1/grades/import", "/api/v1/classes", "/api/v1/courses/x"]) assert.equal(requiredPermission(route, "POST"), "academic_term.manage", route);
  assert.equal(requiredPermission("/api/v1/students", "GET"), "student.read");
  assert.equal(requiredPermission("/api/v1/students/x/decisions", "GET"), "decision.read");
  assert.deepEqual(requiredPermission("/api/v1/classes", "GET"), ["student.read", "progress.read"]);
});
