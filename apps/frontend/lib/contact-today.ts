import { canMarkContact } from "./warning-queue";

/** The students the dashboard counts, and the screen that shows them in full. */
export const CONTACT_PENDING_PATH = "/api/v1/academic-warnings/interventions?contacted=false&pageSize=1";
export const CONTACT_PENDING_LINK = "/reports?tab=queue&contacted=false";

type Viewer = { role?: string; className?: string | null } | null | undefined;

/** Only for people who contact students themselves; an advisor without a class has nobody to contact. */
export function canSeeContactToday(user: Viewer, can: (permission: string | string[]) => boolean) {
  if (!user || (user.role === "CLASS_ADVISOR" && !user.className)) return false;
  return can("academic_warning.read") && canMarkContact(user.role, can);
}
