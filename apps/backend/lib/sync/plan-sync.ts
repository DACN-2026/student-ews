import { TABLE_ORDER, type SourceDataset, type SyncTable } from "./dataset";
import { diffTable, emptiedClasses, emptiedOwners, shrinkingTables, type Change } from "./diff";
import type { ExistingData } from "./load-existing";

export type SyncCounts = Record<SyncTable, Record<Change["action"], number>>;
export type SyncPlan = {
  changes: Change[];
  shrinking: ReturnType<typeof shrinkingTables>;
  emptiedClasses: string[];
  emptied: ReturnType<typeof emptiedOwners>;
  counts: SyncCounts;
  /** Ids of the stored row behind each natural key, preferring the live one. */
  ids: Record<SyncTable, Map<string, string>>;
  /** Free-standing fee object numbers already taken. */
  usedFeeObjectIds: Set<string>;
};

export function planSync(existing: ExistingData, dataset: SourceDataset): SyncPlan {
  const changes = TABLE_ORDER.flatMap(table => diffTable(table, existing[table], dataset[table]));
  // A year or term the source no longer mentions must not stay "current" beside the source's one.
  for (const table of ["academicYears", "academicTerms"] as const) {
    const incoming = new Set(dataset[table].map(row => row.key));
    for (const row of existing[table]) {
      if (row.data.isCurrent && !incoming.has(row.key)) changes.push({ table, key: row.key, action: "update", id: row.id, before: { isCurrent: true }, after: { isCurrent: false }, refs: {} });
    }
  }
  const counts = Object.fromEntries(TABLE_ORDER.map(table => [table, { insert: 0, update: 0, revive: 0, remove: 0 }])) as SyncCounts;
  for (const change of changes) counts[change.table][change.action]++;
  // A row kept for the system's own records says nothing about how much the source answers with.
  const active = Object.fromEntries(TABLE_ORDER.map(table => {
    const answered = new Set(dataset[table].map(row => row.key));
    return [table, existing[table].filter(row => !row.deletedAt && !(row.anchored && !answered.has(row.key))).length];
  })) as Record<SyncTable, number>;
  const incoming = Object.fromEntries(TABLE_ORDER.map(table => [table, dataset[table].length])) as Record<SyncTable, number>;
  const ids = Object.fromEntries(TABLE_ORDER.map(table => {
    const byKey = new Map<string, string>();
    for (const row of [...existing[table]].sort((a, b) => Number(Boolean(a.deletedAt)) - Number(Boolean(b.deletedAt)))) if (!byKey.has(row.key)) byKey.set(row.key, row.id);
    return [table, byKey];
  })) as SyncPlan["ids"];
  return {
    changes, counts, ids,
    shrinking: shrinkingTables(active, incoming),
    emptiedClasses: emptiedClasses(existing.students, dataset.students),
    emptied: emptiedOwners(existing, dataset),
    usedFeeObjectIds: new Set(existing.studentFeePolicies.map(row => String(row.data.sFeeObjectId))),
  };
}
