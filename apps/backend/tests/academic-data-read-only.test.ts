import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

// The data of the Đào tạo page comes from the School's data API: this system shows it and does not change it.
const api = "app/api/v1";
const routes = (folder: string): string[] => fs.readdirSync(folder, { withFileTypes: true }).flatMap(entry =>
  entry.isDirectory() ? routes(path.posix.join(folder, entry.name)) : entry.name === "route.ts" ? [path.posix.join(folder, entry.name)] : []);
const writes = (file: string) => /export (async function|const) (POST|PUT|PATCH|DELETE)\b/.test(fs.readFileSync(file, "utf8"));

test("no route creates or changes training data", () => {
  const folders = ["academic-years", "courses", "training-programs", "cohorts", "classes", "training-progress/plans"];
  const writing = folders.filter(folder => fs.existsSync(`${api}/${folder}`)).flatMap(folder => routes(`${api}/${folder}`)).filter(writes);
  assert.deepEqual(writing.sort(), [
    // Works out progress from a plan; it changes no plan.
    `${api}/training-progress/plans/[id]/calculate/route.ts`,
  ]);
});
