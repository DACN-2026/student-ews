/** The run whose figures may be shown: the selected one, only while the list on screen contains it. */
export function runOnScreen<T extends { id: string }>(selected: T | null, listed: T[]): T | null {
  return selected && listed.some(run => run.id === selected.id) ? selected : null;
}
