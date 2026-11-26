// Sets student_decisions.is_academic_warning from the shared classifier.
// Dry run by default: node scripts/backfill-warning-flags.cjs [--apply]
const fs = require("node:fs");
const path = require("node:path");
const { PrismaClient } = require("@prisma/client");
const { isOfficialWarningDecision } = require("../lib/academic-decision-classifier.cjs");

/**
 * @param {Array<{id: string, sDecisionNumber: string, sSignDate: Date|null, sDecisionName: string, sFullText: string,
 *   typeName: string, sourcePayload: unknown, isAcademicWarning: boolean}>} rows
 */
function planWarningFlagChanges(rows) {
  /** @type {{set: string[], clear: string[]}} */
  const plan = { set: [], clear: [] };
  for (const row of rows) {
    const payload = /** @type {{academicStandingReview?: {effect?: string}}|null} */ (row.sourcePayload);
    const wanted = isOfficialWarningDecision({ number: row.sDecisionNumber, signedAt: row.sSignDate ? row.sSignDate.toISOString() : null,
      name: row.sDecisionName, typeName: row.typeName, fullText: row.sFullText, review: payload?.academicStandingReview });
    if (wanted !== row.isAcademicWarning) (wanted ? plan.set : plan.clear).push(row.id);
  }
  return plan;
}

/** An explicitly provided DATABASE_URL wins over the project's env files. */
function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return;
  for (const name of [".env", ".env.local"]) {
    const file = path.resolve(__dirname, "..", name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const match = line.match(/^DATABASE_URL=(.*)$/);
      if (match) process.env.DATABASE_URL = match[1].trim().replace(/^"|"$/g, "");
    }
  }
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not configured");
}

async function main() {
  const apply = process.argv.includes("--apply");
  loadDatabaseUrl();
  const prisma = new PrismaClient();
  try {
    const target = /** @type {unknown[]} */ (await prisma.$queryRaw`SELECT current_database() AS database, inet_server_port() AS port`);
    console.log("Cơ sở dữ liệu:", JSON.stringify(target[0]));
    const [rows, types] = await Promise.all([
      prisma.studentDecision.findMany({ where: { deletedAt: null }, select: { id: true, decisionTypeId: true, sDecisionNumber: true,
        sSignDate: true, sDecisionName: true, sFullText: true, sourcePayload: true, isAcademicWarning: true } }),
      prisma.decisionType.findMany({ select: { decisionTypeId: true, decisionName: true } }),
    ]);
    const typeNames = new Map(types.map((type) => [type.decisionTypeId, type.decisionName]));
    const plan = planWarningFlagChanges(rows.map((row) => ({ ...row, typeName: typeNames.get(row.decisionTypeId) || "" })));
    if (apply) {
      // Raw updates touch only the flag; updated_at stays as the record of source changes.
      await prisma.$transaction([
        prisma.$executeRaw`UPDATE student_decisions SET is_academic_warning = true WHERE id = ANY(${plan.set}::uuid[])`,
        prisma.$executeRaw`UPDATE student_decisions SET is_academic_warning = false WHERE id = ANY(${plan.clear}::uuid[])`,
      ]);
    }
    console.log(`Đặt cờ: ${plan.set.length} · Bỏ cờ: ${plan.clear.length} (${apply ? "đã ghi" : "chạy thử, chưa ghi"})`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error?.stack || error);
    process.exitCode = 1;
  });
}

module.exports = { planWarningFlagChanges };
