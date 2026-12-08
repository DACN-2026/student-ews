/** The way back from a student profile to the warning list it was opened from, carried in the address. */
import type { ProfileTab } from "./student-profile";

/** Only the warning page is accepted, so an address from outside cannot lead anywhere else. */
export function warningReturnHref(search: string) {
  const from = new URLSearchParams(search).get("from") ?? "";
  return /^\/reports(\?|$)/.test(from) ? from : null;
}

export function profileLinkFromWarnings(studentId: string, listSearch: string, hasWarning: boolean) {
  const back = new URLSearchParams(listSearch);
  back.set("tab", "queue");
  const query = new URLSearchParams();
  // A warned student's reader wants the warnings; this term's signals are shown on the profile's first tab.
  if (hasWarning) query.set("tab", "warnings");
  query.set("from", `/reports?${back.toString()}`);
  return `/students/${encodeURIComponent(studentId)}?${query.toString()}`;
}

export function profileTabAddress(pathname: string, tab: ProfileTab, warningReturn: string | null) {
  const query = new URLSearchParams();
  if (tab !== "overview") query.set("tab", tab);
  if (warningReturn) query.set("from", warningReturn);
  return query.size ? `${pathname}?${query.toString()}` : pathname;
}
