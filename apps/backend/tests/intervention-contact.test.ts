import assert from "node:assert/strict";
import test from "node:test";
import { currentContact } from "../lib/services/intervention-contact";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 6, 8, minute));
const event = (eventType: string, minute: number, term = "HK2", actorUserId = "gvcn") => ({ eventType, createdAt: at(minute), actorUserId, details: { assessmentAcademicTermId: term } });

test("a student is contacted once the newest mark is a contact in the term being assessed", () => {
  assert.deepEqual(currentContact([event("CONTACTED", 1)], "HK2"), { contactedAt: at(1), contactedBy: "gvcn" });
  assert.equal(currentContact([], "HK2"), null);
});

test("undoing the contact, or a contact made for an earlier term, leaves the student to be contacted", () => {
  assert.equal(currentContact([event("CONTACTED", 1), event("CONTACT_UNDONE", 2)], "HK2"), null);
  assert.equal(currentContact([event("CONTACTED", 1, "HK1")], "HK2"), null);
  assert.deepEqual(currentContact([event("CONTACTED", 1), event("CONTACT_UNDONE", 2), event("CONTACTED", 3, "HK2", "admin")], "HK2"), { contactedAt: at(3), contactedBy: "admin" });
});

test("events in any order and unrelated events are read by time", () => {
  assert.equal(currentContact([event("CONTACT_UNDONE", 5), event("CONTACTED", 1), { ...event("STATUS_CHANGED", 9), details: {} }], "HK2"), null);
});
