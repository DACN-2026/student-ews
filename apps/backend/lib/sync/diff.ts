import type { SourceDataset, SourceRow, SyncTable } from "./dataset";
import { TABLE_RULES } from "./table-rules";

/** `anchored`: the system's own records hang on the row, so it stays in force whatever the source says. */
export type ExistingRow = { id: string; key: string; data: Record<string, unknown>; deletedAt: Date | null; anchored?: boolean };
export type Change = {
  table: SyncTable; key: string; action: "insert" | "update" | "revive" | "remove"; id?: string;
  before?: Record<string, unknown>; after?: Record<string, unknown>; refs?: SourceRow["refs"];
};

const isDecimal = (value: unknown): value is { toNumber(): number } => Boolean(value) && typeof (value as { toNumber?: unknown }).toNumber === "function";
const object = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;

/** One spelling for values that the database and the source hold in different shapes. */
function canonical(value: unknown): string {
  if (value == null) return "null";
  // Every synced date column is a calendar date.
  if (value instanceof Date) return JSON.stringify(value.toISOString().slice(0, 10));
  if (typeof value === "bigint") return JSON.stringify(value.toString());
  if (isDecimal(value)) return JSON.stringify(value.toNumber());
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  const record = object(value);
  if (record) return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonical(record[key])}`).join(",")}}`;
  return JSON.stringify(value);
}

const same = (stored: unknown, incoming: unknown) => isDecimal(stored) && typeof incoming === "number"
  // Decimal columns keep two places.
  ? Math.abs(stored.toNumber() - Math.round(incoming * 100 + Math.sign(incoming) * 1e-9) / 100) < 1e-9
  : canonical(stored) === canonical(incoming);

function compare(table: SyncTable, stored: Record<string, unknown>, row: SourceRow) {
  const incoming: Record<string, unknown> = { ...row.data };
  for (const [field, [, key]] of Object.entries(row.refs)) incoming[field] = key;
  const before: Record<string, unknown> = {}, after: Record<string, unknown> = {};
  let changed = false;
  for (const [field, value] of Object.entries(incoming)) {
    if (TABLE_RULES[table].preserve.includes(field)) continue;
    let old = stored[field], next = value;
    for (const path of TABLE_RULES[table].preserve) {
      const [parent, child] = path.split(".");
      const kept = object(old);
      if (parent !== field || !child || !kept || !(child in kept)) continue;
      const rest = { ...kept };
      delete rest[child];
      old = rest;
      // The system's own entry travels with the new source content.
      next = { ...object(next), [child]: kept[child] };
    }
    const withoutKept = next === value ? value : (() => { const copy = { ...object(next) }; for (const path of TABLE_RULES[table].preserve) delete copy[path.split(".")[1]]; return copy; })();
    if (!same(old, withoutKept)) changed = true;
    before[field] = stored[field] ?? null;
    after[field] = next;
  }
  return { changed, before, after };
}

/** Differences between the stored rows of a table and what the source now says. */
export function diffTable(table: SyncTable, existing: ExistingRow[], incoming: SourceRow[]): Change[] {
  const removable = TABLE_RULES[table].removal !== "never";
  const stored = new Map<string, ExistingRow>();
  const changes: Change[] = [];
  for (const row of [...existing].sort((a, b) => Number(Boolean(a.deletedAt)) - Number(Boolean(b.deletedAt)))) {
    if (!stored.has(row.key)) stored.set(row.key, row);
    else if (removable && !row.deletedAt) changes.push({ table, key: row.key, action: "remove", id: row.id, before: row.data });
  }
  const present = new Set<string>();
  for (const row of incoming) {
    present.add(row.key);
    const old = stored.get(row.key);
    if (!old) {
      changes.push({ table, key: row.key, action: "insert", after: row.data, refs: row.refs });
      continue;
    }
    const result = compare(table, old.data, row);
    if (old.deletedAt) changes.push({ table, key: row.key, action: "revive", id: old.id, before: result.before, after: result.after, refs: row.refs });
    else if (result.changed) changes.push({ table, key: row.key, action: "update", id: old.id, before: result.before, after: result.after, refs: row.refs });
  }
  if (removable) {
    for (const old of stored.values()) {
      if (present.has(old.key)) continue;
      if (old.anchored) {
        if (old.deletedAt) changes.push({ table, key: old.key, action: "revive", id: old.id, before: {}, after: {}, refs: {} });
      } else if (!old.deletedAt) changes.push({ table, key: old.key, action: "remove", id: old.id, before: old.data });
    }
  }
  return changes.sort((a, b) => a.key.localeCompare(b.key));
}

/** Tables the source now answers with clearly fewer rows than are in force. */
export function shrinkingTables(active: Record<SyncTable, number>, incoming: Record<SyncTable, number>, tolerance = 0.05) {
  return (Object.keys(active) as SyncTable[])
    .filter(table => TABLE_RULES[table].removal !== "never" && active[table] > 0 && (incoming[table] ?? 0) < active[table] * (1 - tolerance))
    .map(table => ({ table, before: active[table], after: incoming[table] ?? 0 }));
}

/** Classes with students in force that the source now answers with nobody: a small class would not move the 5% rule. */
export function emptiedClasses(existing: ExistingRow[], incoming: SourceRow[]) {
  const answered = new Set(incoming.map(row => row.data.sClassStudentId));
  return [...new Set(existing.filter(row => !row.deletedAt).map(row => row.data.sClassStudentId))]
    .filter((code): code is string => typeof code === "string" && !answered.has(code)).sort();
}

const byStudent = (key: string) => key.split("|")[0];
/** Rows the source answers for one owner at a time: a student, a student's term of study, a class's term of conduct. */
const OWNED: Array<{ table: SyncTable; owner(key: string, data: Record<string, unknown>): string; asked: "students" | "classes" }> = [
  { table: "studentCourseOfferings", owner: key => key.split("|").slice(0, 3).join("|"), asked: "students" },
  { table: "studentConductRecords", owner: (key, data) => `${data.sClassStudentId}|${data.academicTermId}`, asked: "classes" },
  { table: "studentDecisions", owner: byStudent, asked: "students" },
  { table: "studentFeePolicies", owner: byStudent, asked: "students" },
];

/**
 * Owners that held rows and now get none, although the source still lists them. One empty answer
 * hardly moves a table, so neither the 95% rule nor the emptied classes would notice it.
 */
export function emptiedOwners(existing: Record<SyncTable, ExistingRow[]>, incoming: SourceDataset) {
  const asked = {
    students: new Set(incoming.students.map(row => row.key)),
    classes: new Set(incoming.students.map(row => String(row.data.sClassStudentId))),
  };
  return OWNED.flatMap(({ table, owner, asked: by }) => {
    const ownerOfIncoming = (row: SourceRow) => owner(row.key, { ...row.data, ...Object.fromEntries(Object.entries(row.refs).map(([field, [, key]]) => [field, key])) });
    const answered = new Set(incoming[table].map(ownerOfIncoming));
    const gone = new Set(existing[table].filter(row => !row.deletedAt).map(row => owner(row.key, row.data))
      .filter(name => !answered.has(name) && asked[by].has(name.split("|")[0])));
    return gone.size ? [{ table, owners: gone.size }] : [];
  });
}
