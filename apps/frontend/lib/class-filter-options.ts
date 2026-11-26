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
