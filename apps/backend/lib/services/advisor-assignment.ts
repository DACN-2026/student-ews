import { prisma } from "@/lib/prisma";
import { studentScopeWhere } from "@/lib/auth/data-scope";
import { hasPermission, type Actor } from "@/lib/auth/types";
import { ApiError } from "@/lib/utils/api-error";
import { monitoredStudentWhere } from "../student-monitoring-scope";
import { loadClassAdvisorNames } from "./class-advisors";
import { planAdvisorChange } from "./advisor-assignment-plan";

const actorHasRole = (actor: Actor, role: string) => actor.grants.some(grant => grant.role === role);
const actorHasScope = (actor: Actor, scope: string) => actor.grants.some(grant => grant.scope === scope);

/** Active accounts holding the class-advisor role. */
async function advisorAccounts() {
  const role = await prisma.role.findUnique({ where: { code: "class_advisor", isActive: true, deletedAt: null }, select: { id: true } });
  if (!role) return [];
  const members = await prisma.userRole.findMany({ where: { roleId: role.id }, select: { userId: true } });
  return prisma.user.findMany({
    where: { id: { in: members.map(item => item.userId) }, isActive: true, deletedAt: null },
    select: { id: true, username: true, fullName: true },
    orderBy: { fullName: "asc" },
  });
}

/** The Faculty board and administrators choose which account looks after each class. */
function assertMayAssign(actor: Actor) {
  const allowed = hasPermission(actor, "academic_warning.case.assign") &&
    (actorHasRole(actor, "admin") || actorHasScope(actor, "system") ||
      (actorHasRole(actor, "faculty_manager") && actorHasScope(actor, "faculty")));
  if (!allowed) throw new ApiError("Bạn không có quyền phân công cố vấn học tập.", "FORBIDDEN", 403);
}

async function classesInScope(actor: Actor) {
  const students = await prisma.student.findMany({
    where: { AND: [monitoredStudentWhere(), await studentScopeWhere(actor)] },
    select: { sClassStudentId: true },
  });
  const counts = new Map<string, number>();
  for (const { sClassStudentId } of students) if (sClassStudentId) counts.set(sClassStudentId, (counts.get(sClassStudentId) || 0) + 1);
  if (!counts.size) return [];
  const classes = await prisma.class.findMany({
    where: { classId: { in: [...counts.keys()] }, deletedAt: null },
    select: { id: true, classId: true },
  });
  return classes.map(item => ({ id: item.id, classCode: item.classId, studentCount: counts.get(item.classId) ?? 0 }));
}

/** Classes with the advisor each has now, and the advisor accounts that can be chosen. */
export async function listAdvisorAssignments(actor: Actor) {
  assertMayAssign(actor);
  const classes = await classesInScope(actor);
  const names = await loadClassAdvisorNames(classes.map(item => item.id));
  const active = await prisma.classAdvisorAssignment.findMany({
    where: { status: "active", revokedAt: null },
    orderBy: { assignedAt: "desc" },
    select: { classId: true, userId: true },
  });
  const advisorByClass = new Map<string, string>();
  for (const item of active) if (!advisorByClass.has(item.classId)) advisorByClass.set(item.classId, item.userId);
  const codeById = new Map(classes.map(item => [item.id, item.classCode]));
  const accounts = await advisorAccounts();
  const classesOf = new Map<string, string[]>();
  for (const item of active) {
    const code = codeById.get(item.classId);
    if (code) classesOf.set(item.userId, [...(classesOf.get(item.userId) ?? []), code]);
  }
  return {
    classes: classes
      .map(item => ({ classId: item.id, classCode: item.classCode, studentCount: item.studentCount,
        advisorUserId: advisorByClass.get(item.id) ?? null, advisorName: names.get(item.id) ?? null }))
      .sort((a, b) => a.classCode.localeCompare(b.classCode, "vi", { numeric: true })),
    advisors: accounts.map(account => ({ id: account.id, username: account.username, fullName: account.fullName, classCodes: classesOf.get(account.id) ?? [] })),
  };
}

/** Makes `userId` the only advisor in force of the class from `academicTermId`; null leaves it without one. */
export async function setClassAdvisor(actor: Actor, input: { classId: string; userId: string | null; academicTermId: string }) {
  assertMayAssign(actor);
  const inScope = (await classesInScope(actor)).find(item => item.id === input.classId);
  if (!inScope) throw new ApiError("Không tìm thấy lớp trong phạm vi của bạn.", "NOT_FOUND", 404);
  const term = await prisma.academicTerm.findUnique({ where: { id: input.academicTermId }, select: { id: true } });
  if (!term) throw new ApiError("Học kỳ không tồn tại.", "INVALID_REFERENCE", 400);
  if (input.userId !== null) {
    const account = (await advisorAccounts()).find(item => item.id === input.userId);
    if (!account) throw new ApiError("Tài khoản được chọn không phải cố vấn học tập đang hoạt động.", "INVALID_ASSIGNEE", 400);
  }
  return prisma.$transaction(async (tx) => {
    const active = await tx.classAdvisorAssignment.findMany({
      where: { classId: input.classId, status: "active", revokedAt: null },
      select: { id: true, userId: true, academicTermId: true },
    });
    const plan = planAdvisorChange(active, { userId: input.userId, academicTermId: input.academicTermId });
    if (plan.revokeIds.length) {
      await tx.classAdvisorAssignment.updateMany({
        where: { id: { in: plan.revokeIds } },
        data: { status: "revoked", revokedAt: new Date(), revokedById: actor.userId },
      });
    }
    if (plan.upsert && input.userId !== null) {
      // An account looks after one class per term.
      const held = await tx.classAdvisorAssignment.findUnique({
        where: { userId_academicTermId: { userId: input.userId, academicTermId: input.academicTermId } },
        select: { id: true, classId: true, status: true },
      });
      if (held && held.classId !== input.classId) {
        const other = await tx.class.findUnique({ where: { id: held.classId }, select: { classId: true } });
        if (held.status === "active") {
          throw new ApiError(`Tài khoản này đang phụ trách lớp ${other?.classId ?? "khác"} trong học kỳ này. Gỡ khỏi lớp đó trước.`, "ADVISOR_BUSY", 409);
        }
        await tx.classAdvisorAssignment.delete({ where: { id: held.id } });
      }
      await tx.classAdvisorAssignment.upsert({
        where: { classId_academicTermId: { classId: input.classId, academicTermId: input.academicTermId } },
        create: { userId: input.userId, classId: input.classId, academicTermId: input.academicTermId, assignedById: actor.userId },
        update: { userId: input.userId, status: "active", assignedAt: new Date(), assignedById: actor.userId, revokedAt: null, revokedById: null },
      });
    }
    return { classId: input.classId, classCode: inScope.classCode, advisorUserId: input.userId, revoked: plan.revokeIds.length };
  });
}
