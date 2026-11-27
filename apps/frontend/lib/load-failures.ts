import { loadIssueSummary } from "./api-data";

/** Lists that failed to load, each with the reason. A list that is absent here loaded fine or was not asked for. */
export type LoadFailures = Partial<Record<string, string>>;

/** Records the latest attempt: a reason marks the list as failed, none clears it. */
export function recordLoad(failures: LoadFailures, key: string, reason = ""): LoadFailures {
  const next = { ...failures };
  if (reason) next[key] = reason;
  else delete next[key];
  return next;
}

/** The lists the academic page shows for one tab, including those its plan form needs. */
export function academicListsInView(tab: string, editorOpen: boolean): string[] {
  const lists = [tab === "terms" ? "years" : tab];
  if (tab === "terms") lists.push("terms");
  if (tab === "classes") lists.push("cohorts");
  if (tab === "plans" || editorOpen) lists.push("years", "programs", "cohorts");
  if (editorOpen) lists.push("terms");
  return [...new Set(lists)];
}

/** One sentence for the failed lists on screen; empty when they all loaded. */
export function failureText(failures: LoadFailures, keys: string[]) {
  const reasons = keys.flatMap(key => failures[key] ?? []);
  return reasons.length ? loadIssueSummary(reasons) : "";
}
