/** One mark of "contacted" is an event; the newest mark for the term being assessed decides. */
export const CONTACT_EVENT_TYPES = ["CONTACTED", "CONTACT_UNDONE"] as const;

type ContactEvent = { eventType: string; createdAt: Date; actorUserId: string | null; details: unknown };

const fields = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/**
 * Who contacted the student and when, for the assessment term the case is on now. A contact made for an
 * earlier term does not count, so a new term starts every student again; a rerun of the same term keeps it.
 */
export function currentContact(events: ContactEvent[], assessmentTermId: string | null) {
  const marks = events.filter(event => (CONTACT_EVENT_TYPES as readonly string[]).includes(event.eventType))
    .filter(event => fields(event.details).assessmentAcademicTermId === assessmentTermId)
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime());
  const newest = marks[0];
  return newest?.eventType === "CONTACTED" ? { contactedAt: newest.createdAt, contactedBy: newest.actorUserId } : null;
}
