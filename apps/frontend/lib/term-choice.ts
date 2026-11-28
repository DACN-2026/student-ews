/** The term a page is read at travels in the address as `?term=2025-2026-HK02`. */
export type TermAnchor = { academicTermId: string; academicYear: string; termCode: string; label: string };
/** One entry of GET /api/v1/academic-context `terms`. */
export type TermOption = { id: string; academicYear: string; termCode: string; isSummer: boolean; isCurrent: boolean; anchor: TermAnchor | null };
export type TermState = "loading" | "ready" | "failed";

const TERM_PAGES = ["/dashboard", "/training-progress", "/graduation-forecast", "/reports"];

export const formatTermParam = (term: Pick<TermOption, "academicYear" | "termCode">) => `${term.academicYear}-${term.termCode}`;

export function parseTermParam(value: string | null) {
  const match = value?.match(/^(\d{4}-\d{4})-(HK0[1-3])$/);
  return match ? { academicYear: match[1], termCode: match[2] } : null;
}

/** A term that is malformed or not listed (a future one) means the page keeps its default. */
export function resolveTermChoice(value: string | null, options: TermOption[]): TermOption | null {
  return options.find(option => formatTermParam(option) === value) ?? null;
}

/** A page asking for a named term must not show default figures while that term is still unknown. */
export function canLoadPage(value: string | null, state: TermState) {
  return !parseTermParam(value) || state === "ready";
}

export function withTerm(href: string, value: string | null) {
  const [path, query] = href.split("?");
  if (!value || !parseTermParam(value) || !TERM_PAGES.includes(path)) return href;
  const params = new URLSearchParams(query);
  params.set("term", value);
  return `${path}?${params}`;
}

export const termTitle = (term: Pick<TermOption, "academicYear" | "termCode">) => `${term.termCode} ${term.academicYear}`;

/** Progress at a past term counts that whole term; without one it stops before the current term. */
export function progressPeriodLabel(selected: TermOption | null, options: TermOption[]) {
  if (selected && !selected.isCurrent) return `Tính đến hết ${termTitle(selected)}`;
  const current = options.find(option => option.isCurrent);
  return current ? `Trước ${termTitle(current)} (kỳ đang học)` : "";
}
