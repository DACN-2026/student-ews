import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const academics = () => fs.readFileSync("app/(dashboard)/academics/page.tsx", "utf8");

test("the plan form asks for the courses a plan may open and says which ones the rules add", () => {
  const page = academics();
  assert.match(page, /training-programs\/\$\{programId\}\/courses\?forPlan=true/);
  assert.match(page, /c\.addedByRule && \(/);
  assert.match(page, /Theo quy định/);
});
