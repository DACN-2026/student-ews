import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { requiredPermission } from "../lib/auth/api-permissions";

test("only data.sync may reach sync endpoints; the freshness line is open to signed-in users", () => {
  assert.equal(requiredPermission("/api/v1/sync/status", "GET"), null);
  for (const [path, method] of [["/api/v1/sync/runs", "GET"], ["/api/v1/sync/runs", "POST"], ["/api/v1/sync/classes", "PUT"], ["/api/v1/sync/status", "POST"]] as const) {
    assert.equal(requiredPermission(path, method), "data.sync", `${method} ${path}`);
  }
});

test("the migration allows one running sync, seeds the ten classes and grants the permission to administrators", () => {
  const sql = fs.readFileSync("prisma/migrations/20261127000000_data_sync/migration.sql", "utf8");
  assert.match(sql, /CREATE UNIQUE INDEX "?sync_runs_one_active"?[\s\S]*WHERE[\s\S]*'running'/);
  for (const code of ["ITK46A", "ITK46B", "ITK47A", "ITK47B", "ITK47C", "ITK48A", "ITK48B", "ITK49A", "ITK49B", "ITK49C"]) assert.ok(sql.includes(`'${code}'`), code);
  assert.match(sql, /r\."code" = 'admin'[\s\S]*'data\.sync'/);
  assert.ok(fs.readFileSync("prisma/seed.ts", "utf8").includes('["data.sync",'));
});
