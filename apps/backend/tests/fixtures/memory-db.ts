import type { SyncDb } from "../../lib/sync/load-existing";

type Row = Record<string, unknown>;
const primaryKeys: Record<string, string> = { studentCourseGrade: "offeringId", decisionType: "decisionTypeId", feePolicyType: "feeObjectDicId" };

/** The few Prisma calls the sync makes, over plain arrays. */
export function memoryDb() {
  const tables = new Map<string, Row[]>();
  const log: Array<{ op: string; model: string }> = [];
  let failing = "";
  const rows = (model: string) => { if (!tables.has(model)) tables.set(model, []); return tables.get(model)!; };
  const matches = (row: Row, where: Row = {}) => Object.entries(where).every(([field, expected]) =>
    expected && typeof expected === "object" && "in" in expected ? (expected as { in: unknown[] }).in.includes(row[field])
      : expected && typeof expected === "object" && "not" in expected ? row[field] !== (expected as { not: unknown }).not : row[field] === expected);
  const delegate = (model: string) => {
    const write = (op: string) => { log.push({ op, model }); if (failing === model) throw new Error("write failed"); };
    const key = primaryKeys[model] || "id";
    return {
      findMany: async ({ where }: { where?: Row } = {}) => rows(model).filter(row => matches(row, where)).map(row => ({ ...row })),
      create: async ({ data }: { data: Row }) => { write("create"); rows(model).push({ [key]: `${model}-${rows(model).length}`, ...data }); return data; },
      createMany: async ({ data }: { data: Row[] }) => { write("createMany"); rows(model).push(...data.map(row => ({ deletedAt: null, ...row }))); return { count: data.length }; },
      update: async ({ where, data }: { where: Row; data: Row }) => { write("update"); const row = rows(model).find(item => matches(item, where)); if (!row) throw new Error(`${model} row missing`); Object.assign(row, data); return row; },
      updateMany: async ({ where, data }: { where: Row; data: Row }) => { write("updateMany"); const found = rows(model).filter(row => matches(row, where)); found.forEach(row => Object.assign(row, data)); return { count: found.length }; },
      deleteMany: async ({ where }: { where: Row }) => { write("deleteMany"); const kept = rows(model).filter(row => !matches(row, where)); const count = rows(model).length - kept.length; tables.set(model, kept); return { count }; },
    };
  };
  const client = new Proxy({} as Record<string, unknown>, {
    get: (_, name: string) => name === "$transaction" ? async (work: (tx: unknown) => Promise<unknown>) => work(client) : name === "then" ? undefined : delegate(name),
  }) as unknown as SyncDb;
  return {
    client, log, rows,
    order: (op: string, model: string) => { const index = log.findIndex(entry => entry.op === op && entry.model === model); if (index < 0) throw new Error(`${op} ${model} never happened`); return index; },
    failOn: (model: string) => { failing = model; },
  };
}
