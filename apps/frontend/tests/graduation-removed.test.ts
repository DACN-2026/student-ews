import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import nextConfig from "../next.config";

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("graduation is no longer a page: no screen links to it or calls its API", () => {
  assert.equal(existsSync(new URL("../app/(dashboard)/graduation-forecast", import.meta.url)), false);
  const stale: string[] = [];
  for (const root of ["app", "components", "lib", "stores"]) {
    const base = new URL(`../${root}/`, import.meta.url);
    for (const file of readdirSync(base, { recursive: true, encoding: "utf8" }).filter(name => /\.tsx?$/.test(name))) {
      const path = file.replaceAll("\\", "/");
      if (/graduation-forecast|graduation-evaluations|graduation\.(read|export|evaluate)"|Xét tốt nghiệp|Hạng dự kiến/.test(readFileSync(new URL(path, base), "utf8"))) stale.push(`${root}/${path}`);
    }
  }
  assert.deepEqual(stale, []);
});

test("the old address opens the progress page", async () => {
  assert.deepEqual(await nextConfig.redirects?.(), [{ source: "/graduation-forecast", destination: "/training-progress", permanent: false }]);
});

test("a debt or progress warning still opens the student's progress", () => {
  const source = read("components/warnings/StudentWarningWorkspace.tsx");
  assert.match(source, /\{progressRelated && <button type="button" aria-haspopup="dialog"/);
  assert.match(source, /<WarningStudentDetailModal /);
});
