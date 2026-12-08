import { prisma } from "@/lib/prisma";
import { studentScopeWhere } from "../auth/data-scope";
import type { Actor } from "../auth/types";
import { monitoredStudentWhere } from "../student-monitoring-scope";

/** Classes with monitored students in the actor's scope that nobody is assigned to. */
export async function loadClassesWithoutAdvisor(actor: Actor) {
  const students = await prisma.student.findMany({ where: { AND: [monitoredStudentWhere(), await studentScopeWhere(actor)] },
    select: { sClassStudentId: true } });
  const counts = new Map<string, number>();
  for (const { sClassStudentId } of students) if (sClassStudentId) counts.set(sClassStudentId, (counts.get(sClassStudentId) || 0) + 1);
  if (!counts.size) return [];
  const classes = await prisma.class.findMany({ where: { classId: { in: [...counts.keys()] }, deletedAt: null }, select: { id: true, classId: true } });
  const advised = await loadClassAdvisorNames(classes.map(item => item.id));
  return classes.filter(item => !advised.has(item.id)).map(item => ({ classCode: item.classId, studentCount: counts.get(item.classId)! }))
    .sort((a, b) => a.classCode.localeCompare(b.classCode, "vi", { numeric: true }));
}

/** The advisor responsible for each class now: the newest assignment still in force. */
export async function loadClassAdvisorNames(classIds: string[]) {
  const names = new Map<string, string>();
  if (!classIds.length) return names;
  const assignments = await prisma.classAdvisorAssignment.findMany({
    where: { classId: { in: classIds }, status: "active", revokedAt: null },
    orderBy: { assignedAt: "desc" }, select: { classId: true, userId: true },
  });
  if (!assignments.length) return names;
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(assignments.map(item => item.userId))] }, deletedAt: null },
    select: { id: true, fullName: true } });
  const byId = new Map(users.map(user => [user.id, user.fullName]));
  for (const assignment of assignments) {
    const name = byId.get(assignment.userId);
    if (name && !names.has(assignment.classId)) names.set(assignment.classId, name);
  }
  return names;
}
