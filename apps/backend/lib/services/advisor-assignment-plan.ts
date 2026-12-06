export type ActiveAdvisorAssignment = { id: string; userId: string; academicTermId: string };

/**
 * What to change so a class has exactly one advisor in force. Every other assignment of the class is
 * ended: an advisor keeps seeing the class for as long as any assignment of theirs stays active.
 */
export function planAdvisorChange(
  active: ActiveAdvisorAssignment[],
  target: { userId: string | null; academicTermId: string },
) {
  if (target.userId === null) return { revokeIds: active.map(item => item.id), upsert: false };
  const keep = active.find(item => item.userId === target.userId && item.academicTermId === target.academicTermId);
  return { revokeIds: active.filter(item => item !== keep).map(item => item.id), upsert: !keep };
}
