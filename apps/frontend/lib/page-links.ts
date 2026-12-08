const ACADEMICS_TABS = ["years", "terms", "courses", "programs", "cohorts", "classes", "plans"] as const;
export type AcademicsTab = (typeof ACADEMICS_TABS)[number];

/** The tab named in the address, so a link can open it directly. */
export function academicsTab(search: string): AcademicsTab | null {
  const tab = new URLSearchParams(search).get("tab");
  return ACADEMICS_TABS.find(item => item === tab) ?? null;
}

/** Path segments without a page of their own lead to the place that lists them. */
const BREADCRUMB_TARGETS: Record<string, string> = {
  "/academics/training-programs": "/academics?tab=programs",
};

export function breadcrumbHref(path: string) {
  return BREADCRUMB_TARGETS[path] ?? path;
}
