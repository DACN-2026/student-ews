// The source has no list of classes: it only answers a class code, with 404 for one it does not know.
import assert from "node:assert/strict";
import test from "node:test";
import { createSourceCall, NO_SUCH_CLASS, type SourceCall } from "../lib/sync/source-client";
import { candidateClassCodes, fetchSourceData } from "../lib/sync/source-fetch";

const config = { baseUrl: "http://source.test/api/v1", apiKey: "secret-key", retryDelayMs: 0 };

test("an unknown class is an answer, not a failure", async () => {
  let attempts = 0;
  const call = createSourceCall(config, async () => { attempts++; return new Response("missing", { status: 404 }); });
  assert.equal(await call("LayDanhSachSinhVienTheoLop", { Id: "ITK50A" }), NO_SUCH_CLASS);
  assert.equal(attempts, 1);
  // Anywhere else a 404 still means the data could not be read.
  await assert.rejects(call("LayDanhSachQuyetDinh", { p1: "x" }), /404/);
});

test("candidates are the other letters of known cohorts and of the next one", () => {
  const codes = candidateClassCodes(["ITK48A", "ITK49A", "ITK49B"]);
  assert.deepEqual(codes.filter(code => code.startsWith("ITK50")), ["ITK50A", "ITK50B", "ITK50C", "ITK50D", "ITK50E", "ITK50F"]);
  assert.deepEqual(codes.filter(code => code.startsWith("ITK49")), ["ITK49C", "ITK49D", "ITK49E", "ITK49F"]);
  assert.equal(codes.includes("ITK48B"), true);
  assert.equal(codes.some(code => code.startsWith("ITK47") || code.startsWith("ITK51")), false);
  // A code of another shape gives no rule to follow.
  assert.deepEqual(candidateClassCodes(["LOPTHU", "IT49"]), []);
});

/** A source holding one student in each of the given classes. */
function school(classes: string[], asked: string[] = [], conduct: string[] = []): SourceCall {
  return async (endpoint, body) => {
    switch (endpoint) {
      case "LayDanhSachSinhVienTheoLop":
        asked.push(body.Id);
        return classes.includes(body.Id) ? [{ StudentID: `S-${body.Id}`, ClassStudentID: body.Id, StudyProgramID: "P" }] : NO_SUCH_CLASS;
      case "LayDanhSachHocPhanTheoCTDT": return { tbStudyPrograms: [{ MaCTDT: "P", MaHP: "C", YearStudy: "2026-2027" }] };
      case "LayBangDiemRenLuyenTheoLop": conduct.push(body.Id); return { resultDanhSach: [] };
      default: return [];
    }
  };
}

test("new classes are found, cohort after cohort, and read with the rest", async () => {
  const asked: string[] = [], conduct: string[] = [];
  const data = await fetchSourceData(school(["ITK49A", "ITK49D", "ITK50A", "ITK51B"], asked, conduct), ["ITK49A"], () => {}, { discover: ["ITK49A"] });
  assert.deepEqual(data.newClasses, ["ITK49D", "ITK50A", "ITK51B"]);
  assert.deepEqual(data.classResults.map(item => item.classCode), ["ITK49A", "ITK49D", "ITK50A", "ITK51B"]);
  assert.equal(data.students.length, 4);
  assert.deepEqual([...new Set(conduct)].sort(), ["ITK49A", "ITK49D", "ITK50A", "ITK51B"]);
  assert.equal(asked.length, new Set(asked).size, "no code is asked twice");
  assert.equal(asked.some(code => code.startsWith("ITK53")), false);
});

test("a class that is already recorded is never discovered again", async () => {
  const asked: string[] = [];
  const data = await fetchSourceData(school(["ITK49A", "ITK49B"], asked), ["ITK49A"], () => {}, { discover: ["ITK49A", "ITK49B"] });
  assert.deepEqual(data.newClasses, []);
  assert.equal(asked.includes("ITK49B"), false);
});

test("a recorded class the source no longer knows is read as empty, so its removal asks first", async () => {
  const conduct: string[] = [];
  const data = await fetchSourceData(school(["ITK49A"], [], conduct), ["ITK46A", "ITK49A"]);
  assert.deepEqual(data.classResults.map(item => [item.classCode, item.students.length]), [["ITK46A", 0], ["ITK49A", 1]]);
  assert.deepEqual([...new Set(conduct)], ["ITK49A"]);
});

test("without asking for discovery only the given classes are read", async () => {
  const asked: string[] = [];
  await fetchSourceData(school(["ITK49A", "ITK50A"], asked), ["ITK49A"]);
  assert.deepEqual(asked, ["ITK49A"]);
});

test("a source error while looking for new classes fails the whole fetch", async () => {
  const call: SourceCall = async (endpoint, body) => {
    if (endpoint === "LayDanhSachSinhVienTheoLop" && body.Id !== "ITK49A") throw new Error("offline");
    return school(["ITK49A"])(endpoint, body);
  };
  await assert.rejects(fetchSourceData(call, ["ITK49A"], () => {}, { discover: ["ITK49A"] }), /offline/);
});
