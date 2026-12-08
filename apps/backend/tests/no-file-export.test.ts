import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { prisma } from "../lib/prisma";
import { RbacService } from "../lib/services/rbac";

const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(folder, entry.name);
  return entry.isDirectory() ? files(full) : [full.replaceAll("\\", "/")];
});

test("no endpoint, package or permission rule builds a file for download", () => {
  assert.deepEqual(files("app/api").filter(file => file.includes("/export/")), []);
  const manifest = readFileSync("package.json", "utf8");
  assert.doesNotMatch(manifest, /exceljs|pdfkit|noto-sans/);
  assert.doesNotMatch(readFileSync("next.config.ts", "utf8"), /pdfkit|noto-sans/);
  for (const file of ["lib/auth/api-permissions.ts", "prisma/seed.ts"]) assert.doesNotMatch(readFileSync(file, "utf8"), /\.export"/, file);
});

// A script left importing a removed library breaks the type check of a fresh install.
test("no script imports a removed file library", () => {
  const importers = files("scripts").filter(file => /from ['"](exceljs|pdfkit)['"]/.test(readFileSync(file, "utf8")));
  assert.deepEqual(importers, []);
});

test("export rights left in the database are no longer offered to any role", async context => {
  const delegate = prisma.permission as unknown as { findMany: unknown }, original = delegate.findMany;
  context.after(() => { delegate.findMany = original; });
  delegate.findMany = async () => ["student.read", "student.export", "report.export", "graduation.read"].map(code => ({ code }));
  assert.deepEqual((await RbacService.listPermissions()).map(permission => permission.code), ["student.read"]);
});
