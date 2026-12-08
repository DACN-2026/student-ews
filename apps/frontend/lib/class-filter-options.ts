/**
 * The class filter is a fixed label only for an advisor, or when exactly one class is
 * in reach. An empty list (still loading, or failed) keeps the ordinary filter.
 */
export function lockedClassName(isAdvisor: boolean, classes: Array<{ classId?: string; className?: string }>, ownClassName?: string | null): string | null {
  if (!isAdvisor && classes.length !== 1) return null;
  return classes[0]?.className || classes[0]?.classId || ownClassName || "Chưa được phân lớp";
}
