import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(folder, entry.name);
  return entry.isDirectory() ? files(full) : /\.tsx?$/.test(entry.name) ? [full] : [];
});

test("the system is read on screen: no screen offers a file, calls an export or names an export right", () => {
  const offending = ["app", "components", "lib", "stores"].flatMap(files).filter(file =>
    /Xuất (Excel|PDF|file|báo cáo|danh sách)|\/export|downloadFile|DownloadButton|["'][a-z_]+\.export["']/.test(readFileSync(file, "utf8")));
  assert.deepEqual(offending.map(file => file.replaceAll("\\", "/")).sort(), []);
});
