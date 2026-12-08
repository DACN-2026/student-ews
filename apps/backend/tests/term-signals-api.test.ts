import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest } from "next/server";
import { prisma } from "../lib/prisma";
import { signAccessToken } from "../lib/auth/jwt";
import type { Actor } from "../lib/auth/types";
import { canViewStudentPhones, loadStudentPhones } from "../lib/services/student-contact";
import { clearSignalSnapshotCache, selectSignalPage, type StudentSignals } from "../lib/services/term-signals";
import { signalLevel, type SignalCode, type SignalLevel } from "../lib/academic-timeline/term-signals";
import { GET as listSignals } from "../app/api/v1/academic-warnings/signals/route";
import { GET as studentSignals } from "../app/api/v1/academic-warnings/students/[studentId]/signals/route";
import { requiredPermission } from "../proxy";

const LEVELS: Partial<Record<SignalCode, SignalLevel>> = { CHAIN_DISMISSAL: "URGENT", CHAIN_ATTENTION: "ATTENTION", NO_REGISTRATION: "ATTENTION", DEBT_NOT_REGISTERED: "NOTE" };
function row(id: string, classId: string, ...codes: SignalCode[]): StudentSignals {
  const signals = codes.map(code => ({ code, level: LEVELS[code]!, text: code }));
  return { studentId: id, studentCode: `SV-${id}`, fullName: `Người ${id}`, classId: `id-${classId}`, classCode: classId, level: signalLevel(signals), signals, forecast: null };
}
const rows = [row("note", "CTK1", "DEBT_NOT_REGISTERED"), row("attention", "CTK1", "CHAIN_ATTENTION", "DEBT_NOT_REGISTERED"),
  row("urgent", "CTK2", "CHAIN_DISMISSAL"), row("absent", "CTK2", "NO_REGISTRATION"), row("quiet", "CTK1")];
const ids = (page: { items: StudentSignals[] }) => page.items.map(item => item.studentId);
const base = { page: 1, pageSize: 20 };

test("the signal page hides notes by default and filters by level, kind, class and search", () => {
  const all = selectSignalPage(rows, base);
  assert.deepEqual(ids(all), ["urgent", "attention", "absent"]);
  assert.deepEqual(all.counts, { URGENT: 1, ATTENTION: 2, NOTE: 1 });
  assert.deepEqual(all.codeCounts, { CHAIN_DISMISSAL: 1, CHAIN_ATTENTION: 1, NO_REGISTRATION: 1, DEBT_NOT_REGISTERED: 2 });
  assert.equal(all.total, 3);

  const retakes = selectSignalPage(rows, { ...base, code: "DEBT_NOT_REGISTERED" });
  assert.deepEqual(ids(retakes), ["attention", "note"]);
  assert.equal(retakes.items[0].signals.length, 2);
  assert.deepEqual(ids(selectSignalPage(rows, { ...base, code: "CHAIN" })), ["urgent", "attention"]);

  const notes = selectSignalPage(rows, { ...base, level: "NOTE" });
  assert.deepEqual(ids(notes), ["note"]);
  assert.deepEqual(notes.counts, all.counts);
  assert.deepEqual(ids(selectSignalPage(rows, { ...base, level: "ALL" })), ["urgent", "attention", "absent", "note"]);

  assert.deepEqual(ids(selectSignalPage(rows, { ...base, classId: "CTK2" })), ["urgent", "absent"]);
  assert.deepEqual(selectSignalPage(rows, { ...base, classId: "id-CTK1" }).counts, { URGENT: 0, ATTENTION: 1, NOTE: 1 });
  assert.deepEqual(ids(selectSignalPage(rows, { ...base, search: "sv-ATTEN" })), ["attention"]);
  const second = selectSignalPage(rows, { page: 2, pageSize: 2 });
  assert.deepEqual([ids(second), second.total, second.totalPages, second.page], [["absent"], 3, 2, 2]);
});

const actorOf = (role: string, scope: string): Actor => ({ userId: "22222222-2222-4222-8222-222222222222", username: role, fullName: role,
  grants: [{ role, scope, permission: "academic_warning.read" }] });

type Cleanup = { after: (fn: () => void) => void };
function mockOn(t: Cleanup) {
  return (target: object, key: string, replacement: (query: never) => unknown) => {
    const record = target as Record<string, unknown>, old = record[key];
    record[key] = async (query: never) => replacement(query);
    t.after(() => { record[key] = old; });
  };
}

function fakeContacts(t: Cleanup, assignments: Array<{ classId: string; status: string; revokedAt: Date | null }>) {
  const mock = mockOn(t);
  const state = { summaryReads: 0 };
  mock(prisma.classAdvisorAssignment, "findMany", (query: { where: { status: string; revokedAt: null } }) =>
    assignments.filter(item => item.status === query.where.status && item.revokedAt === query.where.revokedAt));
  mock(prisma.academicTerm, "findMany", () => [{ id: "t1", academicYearId: "y", sTermOrder: 1 }, { id: "t2", academicYearId: "y", sTermOrder: 2 }]);
  mock(prisma.academicYear, "findMany", () => [{ id: "y", sYearCode: "2025-2026" }]);
  mock(prisma.studentTermSummary, "findMany", (query: { where: { studentId: { in: string[] } } }) => {
    state.summaryReads++;
    return [{ studentId: "own", academicTermId: "t2", sourcePayload: { MobilePhone: " 0900000002 " } }, { studentId: "own", academicTermId: "t1", sourcePayload: { MobilePhone: "0900000001" } },
      { studentId: "other", academicTermId: "t2", sourcePayload: { MobilePhone: "0900000003" } }, { studentId: "blank", academicTermId: "t2", sourcePayload: { MobilePhone: "" } }]
      .filter(item => query.where.studentId.in.includes(item.studentId));
  });
  return state;
}
const targets = [{ studentId: "own", classId: "class-own" }, { studentId: "other", classId: "class-other" }, { studentId: "blank", classId: "class-own" }];

test("phone numbers reach the administrator and the advisor of that class only", async t => {
  const assignments = [{ classId: "class-own", status: "active", revokedAt: null }, { classId: "class-other", status: "revoked", revokedAt: new Date() }];
  const state = fakeContacts(t, assignments);
  const admin = actorOf("admin", "system"), advisor = actorOf("class_advisor", "assigned_classes"), faculty = actorOf("faculty_manager", "faculty");
  assert.deepEqual([...await loadStudentPhones(admin, targets)].sort(), [["other", "0900000003"], ["own", "0900000002"]]);
  assert.deepEqual([...await loadStudentPhones(advisor, targets)], [["own", "0900000002"]]);
  const reads = state.summaryReads;
  assert.equal((await loadStudentPhones(faculty, targets)).size, 0);
  assert.equal(state.summaryReads, reads);
  assert.deepEqual([admin, advisor, faculty].map(canViewStudentPhones), [true, true, false]);
});

/** The faculty-wide snapshot holds both classes; the advisor owns one of them. */
function fakeSignalDatabase(t: Cleanup, actor: Actor) {
  const mock = mockOn(t);
  mock(prisma, "$queryRaw", () => actor.grants.map(grant => ({ id: actor.userId, username: actor.username, full_name: actor.fullName,
    role_code: grant.role, data_scope: grant.scope, permission_code: grant.permission })));
  const students = [["own", "CTK1"], ["other", "CTK2"]].map(([id, classCode]) => ({ id, sStudentId: `SV-${id}`, sFullName: `Người ${id}`, sClassStudentId: classCode,
    sStudyProgramId: null, progressCohortCode: null, progressCohortFromYear: null }));
  const classes = [{ id: "class-own", classId: "CTK1", cohortId: null }, { id: "class-other", classId: "CTK2", cohortId: null }];
  const isAdvisor = actor.grants.some(grant => grant.scope === "assigned_classes");
  // The only filters the fake needs: ids, and whether the advisor scope (CTK1) is part of the query.
  const visible = (query: unknown) => isAdvisor && JSON.stringify(query).includes("CTK1") ? students.slice(0, 1) : students;
  mock(prisma.student, "findMany", (query: { where: { id?: { in: string[] } } }) =>
    query.where.id ? students.filter(item => query.where.id!.in.includes(item.id)) : visible(query));
  mock(prisma.student, "findFirst", (query: unknown) => {
    const asked = JSON.stringify(query).includes("other") ? "other" : "own";
    return visible(query).find(item => item.id === asked) ?? null;
  });
  mock(prisma.classAdvisorAssignment, "findMany", () => [{ classId: "class-own", userId: actor.userId }]);
  mock(prisma.user, "findMany", () => [{ id: actor.userId, fullName: "Cố vấn A" }]);
  mock(prisma.class, "findMany", (query: { where: { id?: unknown } }) => query.where.id ? classes.slice(0, 1) : classes);
  mock(prisma.academicTerm, "findMany", () => [{ id: "t", academicYearId: "y", sTermCode: "HK01", sTermOrder: 1, sIsSummer: false, startDate: null, endDate: null, isCurrent: true }]);
  mock(prisma.academicTerm, "findFirst", () => ({ id: "t" }));
  mock(prisma.academicYear, "findMany", () => [{ id: "y", sYearCode: "2026-2027" }]);
  mock(prisma.studentDecision, "findMany", () => []);
  mock(prisma.studentDecision, "aggregate", () => ({ _max: { updatedAt: null } }));
  mock(prisma.studentStudySuspension, "findMany", () => []);
  mock(prisma.studentStudySuspension, "aggregate", () => ({ _max: { updatedAt: null } }));
  mock(prisma.studentTermSummary, "findMany", (query: { distinct?: unknown }) => query.distinct ? [] : [{ studentId: "own", academicTermId: "t", sourcePayload: { MobilePhone: "0900000002" } }]);
  mock(prisma.academicWarningRun, "findMany", () => []);
  mock(prisma.academicWarningRun, "findFirst", () => null);
  mock(prisma.academicWarningPolicy, "findMany", () => []);
  mock(prisma.academicWarningPolicy, "findFirst", () => null);
  mock(prisma.syncRun, "findFirst", () => null);
  mock(prisma.studentCourseOffering, "findMany", () => []);
  mock(prisma.studentCourseOffering, "findFirst", () => ({ id: "any" }));
  mock(prisma.studentConductRecord, "findMany", () => []);
  mock(prisma.trainingProgram, "findMany", () => []);
  clearSignalSnapshotCache();
  t.after(clearSignalSnapshotCache);
}

async function request(actor: Actor, path: string) {
  const signed = await signAccessToken(actor.userId, actor.username, actor);
  return new NextRequest(`http://backend:3001${path}`, { headers: { cookie: `sms_access_token=${signed.token}` } });
}

test("signal routes require sign-in, keep the advisor inside the assigned class and check filters", async t => {
  const advisor = actorOf("class_advisor", "assigned_classes");
  fakeSignalDatabase(t, advisor);
  const path = "/api/v1/academic-warnings/signals";
  const studentPath = (id: string) => `/api/v1/academic-warnings/students/${id}/signals`;
  const params = (studentId: string) => ({ params: Promise.resolve({ studentId }) });
  assert.equal((await listSignals(new NextRequest(`http://backend:3001${path}`))).status, 401);
  assert.equal((await studentSignals(new NextRequest(`http://backend:3001${studentPath("own")}`), params("own"))).status, 401);

  const response = await listSignals(await request(advisor, path));
  assert.equal(response.status, 200);
  const body = await response.json();
  const data = body.data ?? body;
  assert.deepEqual(data.items.map((item: StudentSignals & { phone?: string }) => [item.studentId, item.phone]), [["own", "0900000002"]]);
  assert.deepEqual([data.total, data.canViewPhone, data.term.label], [1, true, "HK01 2026-2027"]);
  assert.equal(data.items[0].advisorName, "Cố vấn A");

  const one = await studentSignals(await request(advisor, studentPath("own")), params("own"));
  const detail = await one.json();
  assert.deepEqual([(detail.data ?? detail).watched, (detail.data ?? detail).phone], [true, "0900000002"]);
  assert.equal((await studentSignals(await request(advisor, studentPath("other")), params("other"))).status, 404);

  for (const bad of ["level=x", "code=x"]) {
    const answer = await listSignals(await request(advisor, `${path}?${bad}`));
    assert.equal(answer.status, 400, bad);
    assert.equal(JSON.stringify(await answer.json()).includes("INVALID_FILTER"), true);
  }
  assert.equal(requiredPermission(path, "GET"), "academic_warning.read");
  assert.equal(requiredPermission(studentPath("own"), "GET"), "academic_warning.read");
});
