export type AdvisorAccount = { id: string; username: string; fullName: string; classCodes: string[] };
export type AdvisorClass = { classId: string; classCode: string; studentCount: number; advisorUserId: string | null; advisorName: string | null };
export type AdvisorAssignments = { classes: AdvisorClass[]; advisors: AdvisorAccount[] };

/** An account looks after one class per term, so one that already has another class cannot be chosen again. */
export function accountOption(account: AdvisorAccount, classCode: string) {
  const elsewhere = account.classCodes.filter(code => code !== classCode);
  return {
    label: `${account.fullName} (${account.username})${elsewhere.length ? ` · đang phụ trách ${elsewhere.join(", ")}` : ""}`,
    disabled: elsewhere.length > 0,
  };
}

/** Taking a class away from someone is asked first; filling an empty class is not. */
export function replaceConfirmText(current: AdvisorAssignments, classId: string, userId: string | null) {
  const target = current.classes.find(item => item.classId === classId);
  if (!target?.advisorUserId || target.advisorUserId === userId) return null;
  const old = target.advisorName ?? "cố vấn hiện tại";
  const next = current.advisors.find(item => item.id === userId)?.fullName;
  return next ? `Thay ${old} bằng ${next} cho lớp ${target.classCode}?` : `Bỏ ${old} khỏi lớp ${target.classCode}?`;
}

/** The lists as they stand once the class has `userId` (or no one) as its advisor. */
export function replaceAdvisor(current: AdvisorAssignments, classId: string, userId: string | null): AdvisorAssignments {
  const target = current.classes.find(item => item.classId === classId);
  if (!target) return current;
  const chosen = current.advisors.find(item => item.id === userId);
  return {
    classes: current.classes.map(item => item.classId === classId ? { ...item, advisorUserId: chosen?.id ?? null, advisorName: chosen?.fullName ?? null } : item),
    advisors: current.advisors.map(item => {
      const without = item.classCodes.filter(code => code !== target.classCode);
      return { ...item, classCodes: item.id === chosen?.id ? [...without, target.classCode] : without };
    }),
  };
}
