import test from "node:test";
import assert from "node:assert/strict";
import { prisma } from "../lib/prisma";
import { DecisionsService } from "../lib/services/decisions";

function replace(t: object, key: string, value: unknown) {
  const record = t as Record<string, unknown>, old = record[key]; record[key] = value;
  return () => { record[key] = old; };
}

test("a declared decision period never silently uses the current term", async () => {
  let writes = 0;
  const undo = [
    replace(prisma.student, "findFirst", async () => ({ id: "student", sStudentId: "TEST-P3" })),
    replace(prisma.academicYear, "findFirst", async () => null),
    replace(prisma.studentDecision, "create", async () => { writes++; }),
  ];
  try {
    await assert.rejects(DecisionsService.create("TEST-P3", { yearStudy: "2099-2100", termId: "HK02" }), (e: { code?: string }) => e.code === "INVALID_REFERENCE");
    await assert.rejects(DecisionsService.create("TEST-P3", { termId: "HK02" }), (e: { code?: string }) => e.code === "INVALID_REQUEST");
    assert.equal(writes, 0);
  } finally { undo.reverse().forEach(f => f()); }
});

test("create resolves the declared recording FK while preserving a different effective period in source", async () => {
  const input = { decisionTypeId: 1, yearStudy: "2025-2026", termId: "HK2", fullText: "Thôi học từ HK I, NH 2025-2026", decisionNumber: "TEST-P3", signDate: "2026-10-01" };
  let saved: Record<string, unknown> = {};
  const empty = { findMany: async () => [] };
  const tx = { $executeRaw: async () => 0, student: empty, studentDecision: empty, decisionType: empty, academicTerm: empty, academicYear: empty, studentStudySuspension: empty };
  const undo = [
    replace(prisma.student, "findFirst", async () => ({ id: "student", sStudentId: "TEST-P3" })),
    replace(prisma.academicYear, "findFirst", async () => ({ id: "year-old", sYearCode: "2025-2026" })),
    replace(prisma.academicTerm, "findFirst", async ({ where }: { where: Record<string, unknown> }) => {
      assert.equal(where.academicYearId, "year-old"); assert.equal(where.sTermCode, "HK02");
      return { id: "term-old", academicYearId: "year-old", sTermCode: "HK02" };
    }),
    replace(prisma.studentDecision, "create", async ({ data }: { data: Record<string, unknown> }) => { saved = data; return { id: "decision" }; }),
    replace(prisma, "$transaction", async (cb: (t: unknown) => Promise<unknown>) => cb(tx)),
    replace(DecisionsService, "getById", async () => ({ id: "decision" })),
  ];
  try {
    await DecisionsService.create("TEST-P3", input);
    assert.equal(saved.academicYearId, "year-old"); assert.equal(saved.academicTermId, "term-old");
    assert.equal(saved.sTermId, "HK02"); assert.equal(saved.sYearStudy, "2025-2026");
    assert.deepEqual(saved.sourcePayload, input); assert.equal(saved.sFullText, input.fullText);
  } finally { undo.reverse().forEach(f => f()); }
});
