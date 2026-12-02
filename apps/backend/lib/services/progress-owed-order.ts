interface OwedItem {
  studentId: string;
  missingRequiredCredits: number;
  electiveCreditDeficit?: number;
}

/** Credits a student still owes before the milestone: required courses not passed plus elective credits still short. */
export function owedCredits(item: OwedItem): number {
  return (item.missingRequiredCredits ?? 0) + (item.electiveCreditDeficit ?? 0);
}

/** The student owing the most first; equal debts, and everyone owing nothing, follow student-code order. Returns a new list. */
export function orderByOwed<T extends OwedItem>(items: T[]): T[] {
  return [...items].sort((a, b) => owedCredits(b) - owedCredits(a) || a.studentId.localeCompare(b.studentId));
}
