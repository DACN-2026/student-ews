/** The term a page is read at travels in the address as `?term=2025-2026-HK02`. */
export type TermAnchor = { academicTermId: string; academicYear: string; termCode: string; label: string };
/** One entry of GET /api/v1/academic-context `terms`. */
export type TermOption = { id: string; academicYear: string; termCode: string; isSummer: boolean; isCurrent: boolean; anchor: TermAnchor | null };
export type TermState = "loading" | "ready" | "failed";

const TERM_PAGES = ["/dashboard", "/training-progress", "/reports"];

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

/** "HK02 2025-2026", the one short form of a term. A bare number is the term's order in its year. */
export function shortTerm(term?: string | number | null, year?: string | null, missing = "—") {
  const code = /^\d$/.test(String(term ?? "")) ? `HK0${term}` : term;
  return [code, year].filter(Boolean).join(" ") || missing;
}

/** "HK2 • 2025-2026", as the student transcript writes a term. */
export const termDot = (termCode: string, academicYear: string) => `HK${Number(termCode.slice(-1))} • ${academicYear}`;

/** "Học kỳ 2 · 2025–2026"; HK03 is the summer term. */
export const termName = (term: Pick<TermOption, "academicYear" | "termCode">) =>
  `${term.termCode === "HK03" ? "Học kỳ hè" : `Học kỳ ${Number(term.termCode.slice(-1))}`} · ${term.academicYear.replace("-", "–")}`;

/** The selector's first option names the term behind the figures on screen, when it is known. */
export function latestOptionLabel(shown: Pick<TermOption, "academicYear" | "termCode"> | null | undefined, before = false) {
  return shown ? `Mới nhất · ${before ? "trước " : ""}${termName(shown)}` : "Mới nhất";
}

/**
 * Progress at a past term counts that whole term. Otherwise the courses asked for stop before the
 * current term while every result recorded so far counts, which the dashboard card does not do.
 */
export function progressPeriodLabel(selected: TermOption | null, options: TermOption[]) {
  if (selected && !selected.isCurrent) return `Tính đến hết ${termTitle(selected)}`;
  const current = options.find(option => option.isCurrent);
  return current ? `Yêu cầu học phần đến trước ${termTitle(current)} (kỳ đang học); kết quả tính đến hôm nay.` : "";
}

/** What the selector holds: a term from the address keeps its name even when the list fails to load. */
export function shownTermValue(raw: string | null, selected: TermOption | null, state: TermState) {
  if (selected) return formatTermParam(selected);
  return state === "failed" && parseTermParam(raw) ? raw! : "";
}
