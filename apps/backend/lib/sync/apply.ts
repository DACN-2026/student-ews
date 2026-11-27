import { randomUUID, createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { TABLE_ORDER, type SyncTable } from "./dataset";
import { legacyAcademicWarningPolicyDefinition, qd600AcademicWarningPolicyDefinition } from "./default-policies";
import type { Change } from "./diff";
import { MODELS, type SyncDb } from "./load-existing";
import type { SyncPlan } from "./plan-sync";
import { TABLE_RULES } from "./table-rules";
import { sha256 } from "./values";

type Delegate = {
  createMany(query: { data: Record<string, unknown>[] }): Promise<unknown>;
  update(query: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<unknown>;
  updateMany(query: { where: Record<string, unknown>; data: Record<string, unknown> }): Promise<unknown>;
  deleteMany(query: { where: Record<string, unknown> }): Promise<unknown>;
};
const delegate = (db: SyncDb, table: SyncTable) => (db as unknown as Record<string, Delegate>)[MODELS[table].model];
const BATCHED: SyncTable[] = ["studentCourseOfferings", "studentCourseGrades", "unscopedGradeRecords", "studentTermSummaries", "studentCumulativeSummaries"];
const chunks = <T>(items: T[], size = 500) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));

/** History rows hold plain JSON. */
function toJson(value: unknown): unknown {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "bigint") return value.toString();
  if (typeof (value as { toNumber?: unknown }).toNumber === "function") return (value as { toNumber(): number }).toNumber();
  if (Array.isArray(value)) return value.map(toJson);
  if (typeof value === "object") return Object.fromEntries(Object.entries(value as object).map(([key, item]) => [key, toJson(item)]));
  return value;
}

async function ensureDefaultPolicies(tx: SyncDb) {
  const existing = await tx.academicWarningPolicy.findMany();
  let version = Math.max(0, ...existing.map(policy => policy.version));
  const missing = [
    !existing.some(policy => policy.status === "active") && { name: "Chính sách cảnh báo nội bộ legacy", status: "active", definition: legacyAcademicWarningPolicyDefinition() },
    !existing.some(policy => (policy.policyDefinition as { evaluationProfile?: string } | null)?.evaluationProfile === "QD600_ARTICLE_18")
      && { name: "QĐ600/QĐ-ĐHĐL - Điều 18 (chưa kích hoạt đánh giá)", status: "draft", definition: qd600AcademicWarningPolicyDefinition() },
  ];
  for (const policy of missing) {
    if (!policy) continue;
    await tx.academicWarningPolicy.create({ data: {
      name: policy.name, schemaVersion: policy.definition.schemaVersion, engineVersion: policy.definition.engineVersion, policyDefinition: policy.definition,
      definitionHash: createHash("sha256").update(JSON.stringify(policy.definition)).digest("hex"),
      termGpaThreshold: 2, cumulativeGpaThreshold: 2, conductScoreThreshold: 50, version: ++version, status: policy.status,
    } });
  }
}

async function write(tx: SyncDb, plan: SyncPlan, runId: string) {
  const ids = Object.fromEntries(TABLE_ORDER.map(table => [table, new Map(plan.ids[table])])) as SyncPlan["ids"];
  const resolve = (table: SyncTable, key: string) => {
    const id = ids[table].get(key);
    if (id === undefined) throw new Error(`Không có dòng ${table} ${key}`);
    return table === "decisionTypes" ? Number(id) : id;
  };
  const fees = new Set(plan.usedFeeObjectIds);

  const gradeChanges = plan.changes.filter(change => BATCHED.includes(change.table) && change.action !== "remove");
  const batchId = gradeChanges.length ? randomUUID() : null;
  if (batchId) {
    await tx.gradeImportBatch.create({ data: { id: batchId, sourceHash: sha256(gradeChanges.map(change => [change.table, change.key])), status: "completed",
      totalRows: gradeChanges.length, importedRows: gradeChanges.length, completedAt: new Date() } });
  }
  const values = (change: Change) => {
    const data: Record<string, unknown> = { ...change.after };
    for (const [field, [table, key]] of Object.entries(change.refs || {})) data[field] = resolve(table, key);
    if (batchId && BATCHED.includes(change.table)) data.gradeImportBatchId = batchId;
    return data;
  };

  // Parents first, so every reference already has an id.
  for (const table of TABLE_ORDER) {
    const changes = plan.changes.filter(change => change.table === table);
    const inserts: Record<string, unknown>[] = [];
    for (const change of changes.filter(item => item.action === "insert")) {
      const data = values(change);
      const { id } = MODELS[table];
      if (id === "id") data.id = randomUUID();
      if (table === "studentFeePolicies") {
        // Some source rows reuse FeeObjectID; the stored number must stay unique and the original remains in the payload.
        let number = BigInt(data.sFeeObjectId as bigint);
        while (fees.has(number.toString())) number += BigInt(1);
        fees.add(number.toString());
        data.sFeeObjectId = number;
      }
      ids[table].set(change.key, String(data[id]));
      inserts.push(data);
    }
    for (const batch of chunks(inserts)) await delegate(tx, table).createMany({ data: batch });
    for (const change of changes.filter(item => item.action === "update" || item.action === "revive")) {
      const pk = MODELS[table].id;
      await delegate(tx, table).update({ where: { [pk]: table === "decisionTypes" ? Number(change.id) : change.id },
        data: { ...values(change), ...(change.action === "revive" ? { deletedAt: null } : {}) } });
    }
  }
  // Children first when rows leave.
  for (const table of [...TABLE_ORDER].reverse()) {
    const gone = plan.changes.filter(change => change.table === table && change.action === "remove").map(change => change.id!);
    for (const batch of chunks(gone)) {
      const where = { [MODELS[table].id]: { in: batch } };
      if (TABLE_RULES[table].removal === "soft") await delegate(tx, table).updateMany({ where, data: { deletedAt: new Date() } });
      else await delegate(tx, table).deleteMany({ where });
    }
  }
  await ensureDefaultPolicies(tx);
  await recordChanges(tx, plan, runId);
}

/** One history row per change, readable without the plan: references are written as natural keys. */
export function historyRows(plan: Pick<SyncPlan, "changes">, runId: string) {
  return plan.changes.map(change => ({ id: randomUUID(), runId, tableName: change.table, naturalKey: change.key, action: change.action,
    ...(change.before ? { before: toJson(change.before) } : {}),
    ...(change.after ? { after: toJson({ ...change.after, ...Object.fromEntries(Object.entries(change.refs || {}).map(([field, [, key]]) => [field, key])) }) } : {}) }));
}

/** Stores the list of changes of a run; on its own it writes no school data. */
export async function recordChanges(db: SyncDb, plan: SyncPlan, runId: string) {
  for (const batch of chunks(historyRows(plan, runId))) await db.syncChange.createMany({ data: batch as never });
}

/** Writes a plan in one transaction: either every change and its history is stored, or nothing is. */
export async function applySync(db: SyncDb, plan: SyncPlan, runId: string) {
  await (db as PrismaClient).$transaction(tx => write(tx, plan, runId), { maxWait: 30_000, timeout: 600_000 });
}
