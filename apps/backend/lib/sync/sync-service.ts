import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/utils/api-error";
import { applySync, recordChanges } from "./apply";
import type { Change } from "./diff";
import { loadExisting } from "./load-existing";
import { mapSource } from "./map-source";
import { planSync, type SyncPlan } from "./plan-sync";
import { recalculate, recalculationScope, type RecalculationResult, type RecalculationScope } from "./recalculate";
import { createSourceCall, sourceConfig } from "./source-client";
import { fetchSourceData, type SourceData } from "./source-fetch";

export type SyncStatus = "running" | "completed" | "failed" | "needs_confirmation" | "recalculation_failed";
export type SyncRunRow = { id: string; mode: "preview" | "apply"; status: SyncStatus; actorId: string | null; startedAt: Date; completedAt: Date | null; error: string | null; summary: Record<string, unknown> };
export type SyncRunStore = {
  /** Rejects with code P2002 while another run is running. */
  create(data: Pick<SyncRunRow, "mode" | "status" | "actorId" | "summary">): Promise<SyncRunRow>;
  update(id: string, data: Partial<SyncRunRow>): Promise<void>;
  running(): Promise<SyncRunRow[]>;
  /** Writes only while the run still has the expected status; false when someone else got there first. */
  claim(id: string, from: SyncStatus, data: Partial<SyncRunRow>): Promise<boolean>;
  get(id: string): Promise<SyncRunRow | null>;
  changesOf(id: string): Promise<Array<Pick<Change, "table" | "key" | "action" | "before" | "after">>>;
};
export type SyncDeps = {
  runs: SyncRunStore;
  fetch(progress: (message: string) => void): Promise<SourceData>;
  plan(data: SourceData): Promise<SyncPlan>;
  apply(plan: SyncPlan, runId: string): Promise<void>;
  recordChanges(plan: SyncPlan, runId: string): Promise<void>;
  recalculate(scope: RecalculationScope, actorId: string | null): Promise<RecalculationResult[]>;
};

/** A run reports in while it works; one silent this long and not ours was left by a stopped process. */
const HEARTBEAT_MS = 30_000;
const STALE_MS = 120_000;
const activeRuns = new Set<string>();

const safeMessage = (error: unknown) => {
  let text = error instanceof Error ? error.message : String(error);
  const key = process.env.APIDOG_SOURCE_API_KEY;
  if (key) text = text.split(key).join("***");
  return text.replace(/postgres(ql)?:\/\/\S+/g, "[url]").slice(0, 1000);
};

export function defaultDeps(): SyncDeps {
  return {
    runs: {
      create: data => prisma.syncRun.create({ data: { ...data, summary: data.summary as Prisma.InputJsonObject } }) as unknown as Promise<SyncRunRow>,
      update: async (id, data) => { await prisma.syncRun.update({ where: { id }, data: data as Prisma.SyncRunUpdateInput }); },
      running: () => prisma.syncRun.findMany({ where: { status: "running" } }) as unknown as Promise<SyncRunRow[]>,
      claim: async (id, from, data) => (await prisma.syncRun.updateMany({ where: { id, status: from }, data: data as Prisma.SyncRunUpdateManyMutationInput })).count === 1,
      get: id => prisma.syncRun.findUnique({ where: { id } }) as unknown as Promise<SyncRunRow | null>,
      changesOf: async id => (await prisma.syncChange.findMany({ where: { runId: id }, select: { tableName: true, naturalKey: true, action: true, before: true, after: true } }))
        .map(row => ({ table: row.tableName as Change["table"], key: row.naturalKey, action: row.action as Change["action"],
          before: (row.before ?? undefined) as Change["before"], after: (row.after ?? undefined) as Change["after"] })),
    },
    fetch: async progress => {
      const call = createSourceCall(sourceConfig(process.env));
      const classes = await prisma.syncClass.findMany({ where: { isActive: true }, orderBy: { classCode: "asc" } });
      if (!classes.length) throw new ApiError("Chưa cấu hình lớp nào để cập nhật.", "SYNC_NO_CLASSES", 422);
      return fetchSourceData(call, classes.map(item => item.classCode), progress);
    },
    plan: async data => planSync(await loadExisting(prisma), mapSource(data)),
    apply: (plan, runId) => applySync(prisma, plan, runId),
    recordChanges: (plan, runId) => recordChanges(prisma, plan, runId),
    recalculate: (scope, actorId) => recalculate(scope, actorId),
  };
}

export async function markStaleRuns(deps: SyncDeps = defaultDeps()) {
  let marked = 0;
  for (const run of await deps.runs.running()) {
    const beat = Date.parse(String(run.summary?.heartbeatAt ?? "")) || run.startedAt.getTime();
    if (activeRuns.has(run.id) || Date.now() - beat < STALE_MS) continue;
    // Data already written stays written; only the recalculation is then pending.
    await deps.runs.update(run.id, { status: run.summary?.applied ? "recalculation_failed" : "failed", completedAt: new Date(), error: "Máy chủ dừng khi đang cập nhật." });
    marked++;
  }
  return marked;
}

const alreadyRunning = () => new ApiError("Đang có một lượt cập nhật khác chạy.", "SYNC_ALREADY_RUNNING", 409);
const isConflict = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";

/** Keeps a running row alive, writing its summary in order, and finishes it exactly once. */
async function tracked(runId: string, summary: Record<string, unknown>, deps: SyncDeps, work: (report: () => void) => Promise<SyncStatus>) {
  activeRuns.add(runId);
  let queue: Promise<unknown> = Promise.resolve();
  const save = (data: Partial<SyncRunRow>) => (queue = queue.catch(() => {}).then(() => deps.runs.update(runId, data)));
  const report = () => { save({ summary: { ...summary, heartbeatAt: new Date().toISOString() } }).catch(() => {}); };
  const heartbeat = setInterval(report, HEARTBEAT_MS);
  heartbeat.unref?.();
  try {
    let status: SyncStatus, error: string | null = null;
    try {
      status = await work(report);
    } catch (failure) {
      status = summary.applied ? "recalculation_failed" : "failed";
      error = safeMessage(failure);
    }
    clearInterval(heartbeat);
    await save({ status, error, completedAt: new Date(), summary: { ...summary } });
  } finally {
    clearInterval(heartbeat);
    activeRuns.delete(runId);
  }
}

async function recalculateInto(summary: Record<string, unknown>, scope: RecalculationScope, actorId: string | null, deps: SyncDeps): Promise<SyncStatus> {
  const results = await deps.recalculate(scope, actorId);
  summary.recalculation = results;
  return results.every(item => item.ok) ? "completed" : "recalculation_failed";
}

/** Starts an update in the background. `done` settles when the run has been recorded. */
export async function startSync(input: { actorId: string | null; mode: "preview" | "apply"; confirmRunId?: string }, deps: SyncDeps = defaultDeps()) {
  await markStaleRuns(deps);
  if (input.confirmRunId && (await deps.runs.get(input.confirmRunId))?.status !== "needs_confirmation") {
    throw new ApiError("Lượt cần xác nhận không còn hiệu lực. Hãy cập nhật lại để xem danh sách mới.", "SYNC_NOTHING_TO_CONFIRM", 409);
  }
  const summary: Record<string, unknown> = { heartbeatAt: new Date().toISOString(), ...(input.confirmRunId ? { confirmedRunId: input.confirmRunId } : {}) };
  let run: SyncRunRow;
  try {
    run = await deps.runs.create({ mode: input.mode, status: "running", actorId: input.actorId, summary: { ...summary } });
  } catch (error) {
    if (isConflict(error)) throw alreadyRunning();
    throw error;
  }
  const done = tracked(run.id, summary, deps, async report => {
    const data = await deps.fetch(message => { summary.progress = message; report(); });
    const plan = await deps.plan(data);
    delete summary.progress;
    Object.assign(summary, { changes: plan.changes.length, counts: plan.counts, shrinking: plan.shrinking, emptiedClasses: plan.emptiedClasses, emptied: plan.emptied });
    let needsConfirmation = plan.shrinking.length > 0 || plan.emptiedClasses.length > 0 || plan.emptied.length > 0;
    if (needsConfirmation && input.confirmRunId) {
      // A confirmation covers what was shown: the source is read again, and a removal nobody saw asks again.
      const shown = new Set((await deps.runs.changesOf(input.confirmRunId)).filter(item => item.action === "remove").map(item => `${item.table}|${item.key}`));
      const unseen = plan.changes.filter(item => item.action === "remove" && !shown.has(`${item.table}|${item.key}`)).length;
      if (unseen) summary.unconfirmedRemovals = unseen;
      needsConfirmation = unseen > 0;
    }
    if (input.mode === "preview" || needsConfirmation) {
      await deps.recordChanges(plan, run.id);
      return input.mode === "preview" ? "completed" : "needs_confirmation";
    }
    await deps.apply(plan, run.id);
    summary.applied = true;
    await deps.runs.update(run.id, { summary: { ...summary, heartbeatAt: new Date().toISOString() } });
    return plan.changes.length ? recalculateInto(summary, recalculationScope(plan.changes), input.actorId, deps) : "completed";
  });
  return { runId: run.id, done };
}

/** Repeats only the recalculation of a run whose data is already stored. */
export async function retryRecalculation(runId: string, actorId: string | null, deps: SyncDeps = defaultDeps()) {
  await markStaleRuns(deps);
  const run = await deps.runs.get(runId);
  const nothing = () => new ApiError("Lượt này không còn phần tính lại đang chờ.", "SYNC_NOTHING_TO_RECALCULATE", 409);
  if (!run || run.status !== "recalculation_failed") throw nothing();
  const summary: Record<string, unknown> = { ...run.summary, applied: true, heartbeatAt: new Date().toISOString() };
  let claimed: boolean;
  try {
    claimed = await deps.runs.claim(runId, "recalculation_failed", { status: "running", completedAt: null, error: null, summary: { ...summary } });
  } catch (error) {
    if (isConflict(error)) throw alreadyRunning();
    throw error;
  }
  if (!claimed) throw nothing();
  const done = tracked(runId, summary, deps, async () => recalculateInto(summary, recalculationScope(await deps.runs.changesOf(runId)), actorId, deps));
  return { runId, done };
}

export async function syncStatus() {
  await markStaleRuns();
  const [applied, running] = await Promise.all([
    prisma.syncRun.findFirst({ where: { mode: "apply", status: { in: ["completed", "recalculation_failed"] } }, orderBy: { completedAt: "desc" }, select: { status: true, completedAt: true } }),
    prisma.syncRun.count({ where: { status: "running" } }),
  ]);
  return { lastCompletedAt: applied?.completedAt?.toISOString() ?? null, running: running > 0, recalculationPending: applied?.status === "recalculation_failed" };
}

async function withActorNames<T extends { actorId: string | null }>(runs: T[]) {
  const ids = [...new Set(runs.map(run => run.actorId).filter((id): id is string => Boolean(id)))];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, fullName: true } }) : [];
  const names = new Map(users.map(user => [user.id, user.fullName]));
  return runs.map(run => ({ ...run, actorName: run.actorId ? names.get(run.actorId) ?? null : null }));
}

export async function listRuns() {
  await markStaleRuns();
  return withActorNames(await prisma.syncRun.findMany({ orderBy: { startedAt: "desc" }, take: 20 }));
}

const notFound = () => new ApiError("Không tìm thấy lượt cập nhật.", "NOT_FOUND", 404);

export async function getRun(runId: string) {
  await markStaleRuns();
  const run = await prisma.syncRun.findUnique({ where: { id: runId } });
  if (!run) throw notFound();
  return (await withActorNames([run]))[0];
}

export async function listChanges(runId: string, filter: { table?: string | null; page: number; pageSize: number }) {
  if (!await prisma.syncRun.findUnique({ where: { id: runId }, select: { id: true } })) throw notFound();
  const where = { runId, ...(filter.table ? { tableName: filter.table } : {}) };
  const [data, total] = await Promise.all([
    prisma.syncChange.findMany({ where, orderBy: [{ tableName: "asc" }, { naturalKey: "asc" }, { id: "asc" }], skip: (filter.page - 1) * filter.pageSize, take: filter.pageSize }),
    prisma.syncChange.count({ where }),
  ]);
  return { data, total, page: filter.page, pageSize: filter.pageSize, totalPages: Math.ceil(total / filter.pageSize) };
}

/** The run a command-line confirmation refers to: the latest update, when it is still waiting. */
export async function pendingConfirmationId() {
  const latest = await prisma.syncRun.findFirst({ where: { mode: "apply" }, orderBy: { startedAt: "desc" }, select: { id: true, status: true } });
  return latest?.status === "needs_confirmation" ? latest.id : null;
}

export const listClasses = () => prisma.syncClass.findMany({ orderBy: { classCode: "asc" }, select: { classCode: true, isActive: true } });

/** Classes are switched on and off, never removed: the list records what the update has ever read. */
export async function saveClasses(classes: Array<{ classCode: string; isActive: boolean }>) {
  await prisma.$transaction(classes.map(item => prisma.syncClass.upsert({ where: { classCode: item.classCode }, create: item, update: { isActive: item.isActive } })));
  return listClasses();
}

export function parseSyncClasses(body: unknown) {
  const classes = (body as { classes?: unknown } | null)?.classes;
  if (!Array.isArray(classes) || !classes.length || classes.some(item => !item || typeof item.classCode !== "string" || !/^[A-Z0-9]{3,16}$/.test(item.classCode)
    || !/K\d{2}/.test(item.classCode) || typeof item.isActive !== "boolean") || !classes.some(item => item.isActive)) {
    throw new ApiError("Danh sách lớp không hợp lệ: mã lớp gồm chữ in và số, có khoá (ví dụ ITK50A), và cần ít nhất một lớp đang bật.", "INVALID_REQUEST", 422);
  }
  return classes.map(item => ({ classCode: item.classCode as string, isActive: item.isActive as boolean }));
}
