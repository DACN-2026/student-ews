/** Rounding must not turn "almost all" into all, or "a few" into none. */
export function percentLabel(part: number, total: number) {
  if (total <= 0 || part <= 0) return "0%";
  if (part >= total) return "100%";
  const rounded = Math.round((part / total) * 100);
  return rounded >= 100 ? ">99%" : rounded <= 0 ? "<1%" : `${rounded}%`;
}
