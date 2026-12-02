type ProgressListItem = {
  progressStatus?: "ON_TRACK" | "BEHIND" | "UNKNOWN";
  earnedCredits: number;
  expectedCredits: number;
  missingRequiredCoursesCount: number;
  missingRequiredCredits: number;
  electiveCreditDeficit?: number;
  benchmarkLabel: string;
  cohortCode?: string | null;
  studyCohortCode?: string | null;
};

const NO_FIGURE = "—";

/** A student whose status cannot be concluded has no figures to compare, so nothing is shown that looks like zero. */
const hasFigures = (item: ProgressListItem) => item.progressStatus !== "UNKNOWN";

/** Required courses still owed before the milestone: how many, and how many credits they carry. */
export function owedRequiredText(item: ProgressListItem): string {
  if (!hasFigures(item)) return NO_FIGURE;
  return item.missingRequiredCoursesCount > 0 ? `${item.missingRequiredCoursesCount} môn · ${item.missingRequiredCredits} TC` : "0";
}

/** Elective credits still short in blocks whose deadline has passed. */
export function electiveShortText(item: ProgressListItem): string {
  if (!hasFigures(item)) return NO_FIGURE;
  const short = item.electiveCreditDeficit ?? 0;
  return short > 0 ? `${short} TC` : "0";
}

export function earnedVersusPlanText(item: ProgressListItem): string {
  return hasFigures(item) ? `${item.earnedCredits} / ${item.expectedCredits} TC` : NO_FIGURE;
}

/** The milestone most students on the page share; it is named once above the table instead of on every row. */
export function commonMilestone(items: ProgressListItem[]): string {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.benchmarkLabel, (counts.get(item.benchmarkLabel) ?? 0) + 1);
  let best = "";
  let bestCount = 0;
  for (const [label, count] of counts) if (count > bestCount) { best = label; bestCount = count; }
  return best;
}

/** What a row says about itself only when it differs from the rest: another cohort's schedule, or another milestone. */
export function rowNotes(item: ProgressListItem, common: string): string[] {
  const notes: string[] = [];
  if (item.studyCohortCode && item.studyCohortCode !== item.cohortCode) notes.push(`Học theo lịch khóa ${item.studyCohortCode}`);
  if (item.benchmarkLabel !== common) notes.push(`Mốc đánh giá: ${item.benchmarkLabel}`);
  return notes;
}
