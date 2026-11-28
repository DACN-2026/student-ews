import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";

test("no screen still calls the page a forecast", () => {
  const stale: string[] = [];
  for (const root of ["app", "components", "lib"]) {
    const base = new URL(`../${root}/`, import.meta.url);
    for (const file of readdirSync(base, { recursive: true, encoding: "utf8" }).filter(name => /\.tsx?$/.test(name))) {
      const path = file.replaceAll("\\", "/");
      if (/dự (kiến|báo) tốt nghiệp/i.test(readFileSync(new URL(path, base), "utf8"))) stale.push(`${root}/${path}`);
    }
  }
  assert.deepEqual(stale, []);
});

// "Xem xét tốt nghiệp" reads as "consider graduating", not "open the graduation result".
test("a button that opens the result says so", () => {
  const source = readFileSync(new URL("../components/warnings/WarningVerification.tsx", import.meta.url), "utf8");
  assert.equal(source.includes("Xem xét tốt nghiệp"), false);
  assert.match(source, /Xem kết quả xét tốt nghiệp/);
});
