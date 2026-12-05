import assert from "node:assert/strict";
import test from "node:test";
import { createSourceCall, sourceConfig, type SourceCall } from "../lib/sync/source-client";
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

// A student recorded under the common programme can be answered only under its specialisation codes.
const specialised = (code: string) => ({ ...sample.students[2], StudentID: code, StudyProgramID: "CQ23CT-MMT" });
const roster = { ...sample, classResults: [...sample.classResults, { classCode: "ITK47C", students: [specialised("SV04")] }] };
const registration = (program: string, course: string) => ({ StudentID: "SV03", CurriculumID: course, Credits: "3", StudyProgramID: program, NotScore: "1" });
function answering(byProgram: Record<string, string[]>, asked: string[] = []) {
  const stub = stubCall(roster);
  return (async (endpoint, body) => {
    if (endpoint !== "LayBangDiemSinhVien") return stub(endpoint, body);
    asked.push(`${body.p1}:${body.p2}`);
    if (body.p1 !== "SV03") return stub(endpoint, body);
    const courses = byProgram[body.p2] ?? [];
    return courses.length ? [{ NamHoc: "2025-2026", DanhSachDiem: [{ HocKy: "HK02", DanhSachDiemHK: courses.map(course => registration(body.p2, course)) }] }] : [];
  }) as SourceCall;
}
const withDiscovered = [...classCodes, "ITK47C"];

test("registrations every specialisation code agrees on are kept under the recorded programme", async () => {
  const asked: string[] = [];
  const fetched = await fetchSourceData(answering({ "CQ23CT-PM": ["20CT1101", "20CT1102"], "CQ23CT-MMT": ["20CT1102", "20CT1101"] }, asked), withDiscovered);
  const rows = fetched.gradeRows.filter(row => row.studentId === "SV03");
  assert.deepEqual(rows.map(row => [row.grade.CurriculumID, row.grade.StudyProgramID, row.grade.SEWS_QueriedPrograms, row.termCode]).sort(), [
    ["20CT1101", "CQ23CT", "CQ23CT-MMT,CQ23CT-PM", "HK02"], ["20CT1102", "CQ23CT", "CQ23CT-MMT,CQ23CT-PM", "HK02"]]);
  assert.deepEqual(asked.filter(item => item.startsWith("SV03")).sort(), ["SV03:CQ23CT", "SV03:CQ23CT-MMT", "SV03:CQ23CT-PM"]);
  assert.deepEqual(asked.filter(item => item.startsWith("SV02")), ["SV02:CQ23CT"]);
});

test("specialisation codes that disagree are held for reconciliation, never chosen between", async () => {
  const disagreements: Array<Record<string, string[]>> = [{ "CQ23CT-PM": ["20CT1101"], "CQ23CT-MMT": ["20CT1102"] }, { "CQ23CT-PM": ["20CT1101"] }];
  for (const answers of disagreements) {
    const fetched = await fetchSourceData(answering(answers), withDiscovered);
    assert.deepEqual(fetched.gradeRows.filter(row => row.studentId === "SV03"), []);
    const held = fetched.unscopedGradeRows.filter(row => row.studentId === "SV03");
    assert.equal(held.length, Object.values(answers).flat().length);
    assert.ok(held.every(row => row.reason === "API_PROGRAM_SCOPE_CONFLICT" && String(row.grade.StudyProgramID).startsWith("CQ23CT-")));
  }
});

test("a student the source has nothing for under any code stays empty", async () => {
  const fetched = await fetchSourceData(answering({}), withDiscovered);
  assert.deepEqual([...fetched.gradeRows, ...fetched.unscopedGradeRows].filter(row => row.studentId === "SV03"), []);
});
