type NamedClass = { classId?: string | null; classCode?: string | null; className?: string | null };

/**
 * One option per class, whichever list named it. The value is the class code when
 * there is one: the server filters by code or by id, and not every list has the id.
 */
export function classFilterOptions(rows: NamedClass[]) {
  const options = new Map<string, string>();
  for (const row of rows) {
    const value = row.classCode || row.classId;
    if (value) options.set(value, row.classCode || row.className || value);
  }
  return [...options]
    .map(([value, label]) => ({ value, label }))
    .sort((left, right) => left.label.localeCompare(right.label, "vi"));
}

/**
 * The class filter is a fixed label only for an advisor, or when exactly one class is
 * in reach. An empty list (still loading, or failed) keeps the ordinary filter.
 */
export function lockedClassName(isAdvisor: boolean, classes: Array<{ classId?: string; className?: string }>, ownClassName?: string | null): string | null {
  if (!isAdvisor && classes.length !== 1) return null;
  return classes[0]?.className || classes[0]?.classId || ownClassName || "Chưa được phân lớp";
}
