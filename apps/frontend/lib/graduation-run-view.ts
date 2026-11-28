import { studyTimeline } from "./academic-timeline";

type RunPeriod = { cohortCode?: string | null; assessmentAcademicYear?: string | null; assessmentTermCode?: string | null };

/** Runs of cohorts in their final year, or past it, at the term each run assessed. */
export function finalCohortRuns<T extends RunPeriod>(runs: T[]): T[] {
  return runs.filter(run => studyTimeline(run.cohortCode, run.assessmentAcademicYear, run.assessmentTermCode)?.isOngoing === false);
}

/** The run to show for a chosen class: the current one while it holds the class, else the first that does. */
export function runForClass<T extends { id: string }>(runs: T[], classes: Array<{ classId: string | null; evaluationId: string }>,
  classId: string, current: T | null): T | null {
  const holders = new Set(classes.filter(item => item.classId === classId).map(item => item.evaluationId));
  if (current && holders.has(current.id)) return current;
  return runs.find(run => holders.has(run.id)) ?? current;
}

/** The run whose figures may be shown: the selected one, only while the list on screen contains it. */
export function runOnScreen<T extends { id: string }>(selected: T | null, listed: T[]): T | null {
  return selected && listed.some(run => run.id === selected.id) ? selected : null;
}
