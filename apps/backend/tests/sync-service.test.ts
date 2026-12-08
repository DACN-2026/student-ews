import assert from "node:assert/strict";
import test from "node:test";
import { latestPerScope, recalculate, recalculationScope, termsToRecalculate, type RecalculationSteps } from "../lib/sync/recalculate";
import { markStaleRuns, retryRecalculation, startSync, type SyncDeps, type SyncRunRow } from "../lib/sync/sync-service";
import { historyRows } from "../lib/sync/apply";
import type { Change } from "../lib/sync/diff";
import type { SyncPlan } from "../lib/sync/plan-sync";
import type { SourceData } from "../lib/sync/source-fetch";

const change = (table: Change["table"], key: string, after: Record<string, unknown> = {}): Change => ({ table, key, action: "update", id: "x", before: {}, after });
const plan = (changes: Change[], over: Partial<SyncPlan> = {}) => ({ changes, counts: {}, shrinking: [], emptiedClasses: [], emptied: [], ...over }) as unknown as SyncPlan;

function harness(options: { plan?: SyncPlan; fetchError?: Error; stepsOk?: boolean; hold?: Promise<void> } = {}) {
  const runs: SyncRunRow[] = [];
  const calls = { apply: 0, record: 0, recalculate: 0, remembered: [] as string[][] };
  const recorded = new Map<string, Change[]>();
  const deps: SyncDeps = {
    runs: {
      create: async data => {
        if (runs.some(run => run.status === "running")) throw Object.assign(new Error("unique"), { code: "P2002" });
        const row: SyncRunRow = { id: `run-${runs.length + 1}`, startedAt: new Date(), completedAt: null, error: null, ...data };
        runs.push(row);
        return row;
      },
      update: async (id, data) => { Object.assign(runs.find(run => run.id === id)!, data); },
      running: async () => runs.filter(run => run.status === "running"),
      claim: async (id, from, data) => {
        const row = runs.find(run => run.id === id && run.status === from);
        if (!row) return false;
        if (runs.some(run => run !== row && run.status === "running")) throw Object.assign(new Error("unique"), { code: "P2002" });
        Object.assign(row, data);
        return true;
      },
      // A copy, as a database read is: a later write must not change what was already read.
      get: async id => { const row = runs.find(run => run.id === id); return row ? { ...row } : null; },
      changesOf: async id => recorded.get(id) ?? [change("studentTermSummaries", "k", { academicTermId: "2025-2026|HK02" })],
    },
    fetch: async () => { await options.hold; if (options.fetchError) throw options.fetchError; return {} as SourceData; },
    plan: async () => options.plan ?? plan([change("students", "A")]),
    apply: async () => { calls.apply++; },
    recordChanges: async (stored, id) => { calls.record++; recorded.set(id, stored.changes); },
    recalculate: async () => { calls.recalculate++; return [{ step: "warnings", ok: options.stepsOk !== false }]; },
    rememberClasses: async codes => { calls.remembered.push(codes); },
  };
  return { deps, runs, calls };
}
const run = async (deps: SyncDeps, input: Parameters<typeof startSync>[0]) => { const started = await startSync(input, deps); await started.done; return started.runId; };

test("a source error fails the run before anything is applied", async () => {
  const { deps, runs, calls } = harness({ fetchError: new Error("offline postgres://u:p@h/db") });
  await run(deps, { actorId: null, mode: "apply" });
  assert.deepEqual([runs[0].status, calls.apply, calls.recalculate], ["failed", 0, 0]);
  assert.match(runs[0].error!, /offline/);
  assert.doesNotMatch(runs[0].error!, /u:p@h/);
});

test("the progress of a running update can be read at once", async () => {
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  const { deps, runs } = harness();
  deps.fetch = async progress => { progress("Đã lấy 50/600 sinh viên"); await hold; return {} as SourceData; };
  const started = await startSync({ actorId: null, mode: "preview" }, deps);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal((runs[0].summary as { progress?: string }).progress, "Đã lấy 50/600 sinh viên");
  release();
  await started.done;
});

test("a shrinking table, an emptied class or an emptied owner waits for confirmation", async () => {
  for (const waiting of [{ shrinking: [{ table: "students", before: 10, after: 5 }] }, { emptiedClasses: ["ITK49A"] },
    { emptied: [{ table: "studentCourseOfferings", owners: 1 }] }] as Partial<SyncPlan>[]) {
    const { deps, runs, calls } = harness({ plan: plan([{ ...change("students", "A"), action: "remove" }], waiting) });
    const first = await run(deps, { actorId: null, mode: "apply" });
    assert.deepEqual([runs[0].status, calls.apply, calls.record], ["needs_confirmation", 0, 1]);
    await run(deps, { actorId: null, mode: "apply", confirmRunId: first });
    assert.deepEqual([runs[1].status, calls.apply], ["completed", 1]);
  }
});

test("a confirmation covers only the removals that were shown", async () => {
  const gone = (key: string): Change => ({ ...change("students", key), action: "remove" });
  const waiting = { emptiedClasses: ["ITK49A"] } as Partial<SyncPlan>;
  const { deps, runs, calls } = harness({ plan: plan([gone("A"), gone("B")], waiting) });
  const first = await run(deps, { actorId: null, mode: "apply" });
  // The source changed between the two reads: one more row would be removed.
  deps.plan = async () => plan([gone("A"), gone("B"), gone("C")], waiting);
  const second = await run(deps, { actorId: null, mode: "apply", confirmRunId: first });
  assert.deepEqual([runs[1].status, calls.apply, (runs[1].summary as { unconfirmedRemovals: number }).unconfirmedRemovals], ["needs_confirmation", 0, 1]);
  // Fewer removals than shown are covered.
  deps.plan = async () => plan([gone("C")], waiting);
  await run(deps, { actorId: null, mode: "apply", confirmRunId: second });
  assert.deepEqual([runs[2].status, calls.apply], ["completed", 1]);
  for (const confirmRunId of ["unknown", runs[2].id]) {
    await assert.rejects(startSync({ actorId: null, mode: "apply", confirmRunId }, deps), (error: { code?: string }) => error.code === "SYNC_NOTHING_TO_CONFIRM");
  }
});

test("a preview keeps the list of changes and never writes data", async () => {
  const { deps, runs, calls } = harness();
  await run(deps, { actorId: null, mode: "preview" });
  assert.deepEqual([runs[0].status, calls.apply, calls.record, calls.recalculate], ["completed", 0, 1, 0]);
  assert.equal((runs[0].summary as { changes: number }).changes, 1);
});

test("a second start while one is running is refused", async () => {
  let release!: () => void;
  const { deps } = harness({ hold: new Promise<void>(resolve => { release = resolve; }) });
  const first = await startSync({ actorId: null, mode: "apply" }, deps);
  await assert.rejects(startSync({ actorId: null, mode: "apply" }, deps), (error: { code?: string; status?: number }) => error.code === "SYNC_ALREADY_RUNNING" && error.status === 409);
  release();
  await first.done;
});

test("a run left by a stopped server is marked failed once its heartbeat is old", async () => {
  const { deps, runs } = harness();
  runs.push({ id: "dead", mode: "apply", status: "running", actorId: null, startedAt: new Date(Date.now() - 600_000), completedAt: null, error: null,
    summary: { heartbeatAt: new Date(Date.now() - 300_000).toISOString() } });
  assert.equal(await markStaleRuns(deps), 1);
  assert.equal(runs[0].status, "failed");
  runs.push({ id: "fresh", mode: "apply", status: "running", actorId: null, startedAt: new Date(), completedAt: null, error: null,
    summary: { heartbeatAt: new Date().toISOString() } });
  assert.equal(await markStaleRuns(deps), 0, "another process that still reports in keeps its run");
  runs.pop();
  await run(deps, { actorId: null, mode: "preview" });
});

test("an update without changes still asks for a recalculation", async () => {
  const { deps, runs, calls } = harness({ plan: plan([]) });
  await run(deps, { actorId: null, mode: "apply" });
  assert.deepEqual([runs[0].status, calls.apply, calls.recalculate], ["completed", 1, 1]);
});

test("a failed recalculation keeps the data, says so and can be run again", async () => {
  const failing = harness({ stepsOk: false });
  const id = await run(failing.deps, { actorId: null, mode: "apply" });
  assert.deepEqual([failing.runs[0].status, failing.calls.apply], ["recalculation_failed", 1]);
  failing.deps.recalculate = async () => [{ step: "warnings", ok: true }];
  await (await retryRecalculation(id, null, failing.deps)).done;
  assert.deepEqual([failing.runs[0].status, failing.calls.apply], ["completed", 1]);
  await assert.rejects(retryRecalculation(id, null, failing.deps), (error: { code?: string }) => error.code === "SYNC_NOTHING_TO_RECALCULATE");
});

test("every recalculation step is tried even after one fails", async () => {
  const done: string[] = [];
  const steps: RecalculationSteps = {
    departures: async () => { done.push("departures"); throw new Error("departures broke"); },
    progress: async () => { done.push("progress"); },
    warnings: async () => { done.push("warnings"); },
  };
  const results = await recalculate({ terms: [], any: true }, null, steps, async () => false);
  assert.deepEqual(done, ["departures", "progress", "warnings"]);
  assert.deepEqual(results.map(item => item.ok), [false, true, true]);
});

const terms = [["2025-2026", 1, true], ["2025-2026", 2, true], ["2025-2026", 3, false], ["2026-2027", 1, false]].map(([year, order, finalized]) => ({
  id: `${year}|HK0${order}`, key: `${year}|HK0${order}`, isSummer: order === 3, finalized: finalized as boolean }));
const earlier = [{ id: "2024-2025|HK02", key: "2024-2025|HK02", isSummer: false, finalized: true }, ...terms];

test("a new row names its term through its references, in the plan and in the stored history", () => {
  const inserted: Change = { table: "studentTermSummaries", key: "SV|P|2025-2026|HK01", action: "insert", after: { gpa4: 3 },
    refs: { academicTermId: ["academicTerms", "2025-2026|HK01"] } };
  assert.deepEqual(recalculationScope([inserted]).terms, ["2025-2026|HK01"]);
  const [stored] = historyRows(plan([inserted]), "run");
  assert.deepEqual(recalculationScope([{ table: "studentTermSummaries", key: stored.naturalKey, after: stored.after as Record<string, unknown> }]).terms, ["2025-2026|HK01"]);
});

test("warnings are recalculated from the earliest affected finalized main term", () => {
  const scope = recalculationScope([change("studentCourseGrades", "SV|2025-2026|HK02|C|U|")]);
  assert.deepEqual(scope, { terms: ["2025-2026|HK02"], any: true });
  assert.deepEqual(termsToRecalculate(scope.terms, earlier), ["2025-2026|HK02"]);
  assert.deepEqual(termsToRecalculate(["2024-2025|HK02"], earlier), ["2024-2025|HK02", "2025-2026|HK01", "2025-2026|HK02"]);
});

test("a decision also reaches the term before the one it is recorded in; roster changes reach the latest finalized term", () => {
  const decision = recalculationScope([change("studentDecisions", "SV|1", { academicTermId: "2025-2026|HK02" })]);
  assert.deepEqual(termsToRecalculate(decision.terms, earlier, decision.fromPreviousOf), ["2025-2026|HK01", "2025-2026|HK02"]);
  const roster = recalculationScope([change("students", "SV")]);
  assert.deepEqual(roster.terms, []);
  assert.deepEqual(termsToRecalculate(roster.terms, earlier), ["2025-2026|HK02"]);
  assert.deepEqual(recalculationScope([]), { terms: [], any: false });
});

test("two retries at the same moment recalculate once", async () => {
  const failing = harness({ stepsOk: false });
  const id = await run(failing.deps, { actorId: null, mode: "apply" });
  const results = await Promise.allSettled([retryRecalculation(id, null, failing.deps), retryRecalculation(id, null, failing.deps)]);
  assert.deepEqual(results.map(item => item.status).sort(), ["fulfilled", "rejected"]);
  for (const item of results) if (item.status === "fulfilled") await item.value.done;
  assert.equal(failing.calls.recalculate, 2, "once for the update and once for the single retry");
});

test("each cohort and program keeps its latest run", () => {
  const row = (id: string, cohortId: string) => ({ id, cohortId, trainingProgramId: "P" });
  assert.deepEqual(latestPerScope([row("new", "K47"), row("other", "K48"), row("old", "K47")]).map(item => item.id).sort(), ["new", "other"]);
});

test("new classes are remembered only once their students are stored", async () => {
  const { deps, runs, calls } = harness({ plan: plan([change("students", "A")], { emptiedClasses: ["ITK46A"] }) });
  deps.fetch = async () => ({ newClasses: ["ITK50A"] }) as SourceData;
  await run(deps, { actorId: null, mode: "preview" });
  const waiting = await run(deps, { actorId: null, mode: "apply" });
  assert.deepEqual([runs[1].status, calls.remembered], ["needs_confirmation", []]);
  assert.deepEqual((runs[0].summary as { newClasses: string[] }).newClasses, ["ITK50A"]);
  await run(deps, { actorId: null, mode: "apply", confirmRunId: waiting });
  assert.deepEqual([runs[2].status, calls.remembered], ["completed", [["ITK50A"]]]);
});

test("an update that finds no new class records none", async () => {
  const { deps, runs, calls } = harness();
  deps.fetch = async () => ({ newClasses: [] as string[] }) as SourceData;
  await run(deps, { actorId: null, mode: "apply" });
  assert.deepEqual([calls.remembered, "newClasses" in (runs[0].summary as object)], [[], false]);
});

function recorded() {
  const ran: Array<[string, boolean]> = [];
  const step = (name: string) => async (scope: { latest?: true }) => { ran.push([name, Boolean(scope.latest)]); };
  return { ran, steps: { departures: step("departures"), progress: step("progress"), warnings: step("warnings") } as RecalculationSteps };
}

test("results left behind by changed rules are recalculated even when the update brought no change", async () => {
  const stale = recorded();
  await recalculate({ terms: [], any: false }, null, stale.steps, async () => true);
  assert.deepEqual(stale.ran, [["warnings", true]]);
  const fresh = recorded();
  assert.deepEqual(await recalculate({ terms: [], any: false }, null, fresh.steps, async () => false), []);
  assert.deepEqual(fresh.ran, []);
});

test("changes elsewhere still reach the latest finalized term while its results are outdated", async () => {
  const stale = recorded();
  await recalculate({ terms: ["2026-2027|HK01"], any: true }, null, stale.steps, async () => true);
  assert.deepEqual(stale.ran.at(-1), ["warnings", true]);
  const fresh = recorded();
  await recalculate({ terms: ["2026-2027|HK01"], any: true }, null, fresh.steps, async () => false);
  assert.deepEqual(fresh.ran.at(-1), ["warnings", false]);
});
