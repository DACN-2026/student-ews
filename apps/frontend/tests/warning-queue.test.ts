import assert from "node:assert/strict";
import test from "node:test";
import { EMPTY_QUEUE_FILTERS, canMarkContact, classProgress, contactLine, queueApiQuery, queueFiltersFromSearch, queueFiltersToSearch } from "../lib/warning-queue";

test("the filters come back from the address after a reload", () => {
  const filters = { ...EMPTY_QUEUE_FILTERS, dismissal: "DECIDED" as const, businessStatus: "HIGH_RISK_OR_VERIFY", contacted: "false" as const, classId: "c1", search: "an", page: 3 };
  assert.deepEqual(queueFiltersFromSearch(queueFiltersToSearch(filters, "?tab=queue").toString()), filters);
  assert.equal(queueFiltersToSearch(filters, "?tab=queue").get("tab"), "queue");
});

test("only the filters in use are written to the address, and nonsense in it is ignored", () => {
  assert.equal(queueFiltersToSearch(EMPTY_QUEUE_FILTERS, "?tab=queue").toString(), "tab=queue");
  assert.deepEqual(queueFiltersFromSearch("?dismissal=NOPE&contacted=maybe&page=-4"), EMPTY_QUEUE_FILTERS);
});

test("the server is asked for the filters in use, for the term shown", () => {
  assert.equal(queueApiQuery(EMPTY_QUEUE_FILTERS, "t1", 20), "page=1&pageSize=20&academicTermId=t1");
  assert.equal(queueApiQuery({ ...EMPTY_QUEUE_FILTERS, dismissal: "ANY", contacted: "false", classId: "c1", search: " an ", page: 2 }, "", 20),
    "page=2&pageSize=20&classId=c1&dismissal=ANY&contacted=false&search=an");
});

test("the contact reads as who and when, and a class as a count", () => {
  assert.equal(contactLine({ contactedAt: null, contactedByName: null }), null);
  assert.equal(contactLine({ contactedAt: "2026-12-06T03:00:00.000Z", contactedByName: "Cô Lan" }), "Đã liên hệ 06/12 · Cô Lan");
  assert.equal(contactLine({ contactedAt: "2026-12-06T03:00:00.000Z", contactedByName: null }), "Đã liên hệ 06/12");
  assert.equal(classProgress(3, 12), "3/12");
});

test("only the class advisor and an administrator may tap contacted", () => {
  const can = () => true;
  assert.equal(canMarkContact("CLASS_ADVISOR", can), true);
  assert.equal(canMarkContact("SYSTEM_ADMIN", can), true);
  assert.equal(canMarkContact("FACULTY_BOARD", can), false);
  assert.equal(canMarkContact("CLASS_ADVISOR", () => false), false);
});
