import assert from "node:assert/strict";
import test from "node:test";
import { createSourceCall, sourceConfig } from "../lib/sync/source-client";
import { fetchSourceData } from "../lib/sync/source-fetch";
import { stubCall } from "../lib/sync/source-stub";
import { classCodes, sample, sortSource } from "./fixtures/sync-sample";

const config = { baseUrl: "http://source.test/api/v1", apiKey: "secret-key", retryDelayMs: 0 };

test("fetching from the stub reproduces the data it was built from", async () => {
  const fetched = await fetchSourceData(stubCall(sample), classCodes);
  assert.deepEqual(sortSource(fetched), sortSource(sample));
});

test("a failing or unsuccessful response rejects the whole fetch", async () => {
  await assert.rejects(fetchSourceData(async () => { throw new Error("offline"); }, ["ITK47A"]), /offline/);
  const call = createSourceCall(config, async () => new Response(JSON.stringify({ ok: false })));
  await assert.rejects(call("LayDanhSachQuyetDinh", { p1: "x" }), /LayDanhSachQuyetDinh/);
  await assert.rejects(fetchSourceData(async endpoint => endpoint === "LayDanhSachSinhVienTheoLop" ? { not: "a list" } : [], ["ITK47A"]), /ITK47A/);
});

test("a request is retried before it fails", async () => {
  let attempts = 0;
  const call = createSourceCall(config, async () => ++attempts < 3 ? new Response("busy", { status: 503 }) : new Response(JSON.stringify({ ok: true, body: [1] })));
  assert.deepEqual(await call("LayDanhSachQuyetDinh", { p1: "x" }), [1]);
  assert.equal(attempts, 3);
});

test("the key comes only from the environment and is never echoed", async () => {
  assert.throws(() => sourceConfig({} as NodeJS.ProcessEnv), (error: { code?: string }) => error.code === "SYNC_SOURCE_NOT_CONFIGURED");
  assert.equal(sourceConfig({ APIDOG_SOURCE_API_KEY: "k" } as unknown as NodeJS.ProcessEnv).baseUrl, "https://quan-ly-dao-tao-api.nguyentronghieu.io.vn/api/v1");
  const call = createSourceCall(config, async () => new Response("denied for secret-key", { status: 401 }));
  await assert.rejects(call("LayDanhSachQuyetDinh", { p1: "x" }), error => /401/.test((error as Error).message) && !(error as Error).message.includes("secret-key"));
});
