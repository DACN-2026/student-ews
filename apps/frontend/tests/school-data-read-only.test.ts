import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const SYSTEM_WRITES = [/^\/api\/v1\/(auth|rbac|academic-warnings|graduation-evaluations|training-progress)\b/, /\/finalize-grades$/];
const REMOVED = /"(student\.(create|update|delete|import)|grade\.import|decision\.(create|update|delete|import)|fee_policy\.(create|update|delete|import)|class\.manage)"/;
function sources(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name);
    return entry.isDirectory() ? sources(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
  });
}
const files = ["app", "components", "lib", "stores"].flatMap(sources);

test("the interface sends no write request for school data", () => {
  const offenders: string[] = [];
  for (const file of files) {
    for (const match of fs.readFileSync(file, "utf8").matchAll(/\b(?:apiFetch|fetch)\(\s*([`"'])([^\r\n]*?)\1\s*,\s*\{[^{}]*?method:\s*["'](POST|PUT|PATCH|DELETE)["']/g)) {
      const url = match[2].split("?")[0];
      if (!SYSTEM_WRITES.some(allowed => allowed.test(url))) offenders.push(`${file} ${match[3]} ${url}`);
    }
  }
  assert.deepEqual(offenders, []);
});

test("no screen asks for a removed write permission", () => {
  assert.deepEqual(files.filter(file => REMOVED.test(fs.readFileSync(file, "utf8"))), []);
});
