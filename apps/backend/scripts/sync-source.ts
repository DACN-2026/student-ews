// Updates the School data in the database from the source. Previews unless --apply is given.
import fs from "node:fs";
import path from "node:path";

export function parseSyncArgs(argv: string[]): { mode: "preview" | "apply"; confirmShrink: boolean } {
  const unknown = argv.filter(item => item !== "--apply" && item !== "--confirm-shrink");
  if (unknown.length) throw new Error(`Tham số không hỗ trợ: ${unknown.join(" ")}. Chỉ dùng --apply và --confirm-shrink.`);
  const apply = argv.includes("--apply"), confirmShrink = argv.includes("--confirm-shrink");
  if (confirmShrink && !apply) throw new Error("--confirm-shrink chỉ dùng cùng --apply.");
  return { mode: apply ? "apply" : "preview", confirmShrink };
}

/** Values already in the environment stay; the files only fill what is missing. */
function loadEnvironment() {
  for (const name of [".env.local", ".env"]) {
    const file = path.resolve(__dirname, "..", name);
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const match = line.match(/^(DATABASE_URL|APIDOG_SOURCE_API_KEY|SOURCE_API_BASE_URL)=(.*)$/);
      if (match && !process.env[match[1]]) process.env[match[1]] = match[2].trim().replace(/^"|"$/g, "");
    }
  }
  if (!process.env.DATABASE_URL) throw new Error("Chưa cấu hình DATABASE_URL.");
}

async function main() {
  const input = parseSyncArgs(process.argv.slice(2));
  loadEnvironment();
  const target = new URL(process.env.DATABASE_URL!);
  console.log(`Cơ sở dữ liệu đích: ${target.host}${target.pathname}`);
  // Loaded only now: the database client reads the environment when it is created.
  const { startSync, getRun, pendingConfirmationId } = await import("../lib/sync/sync-service");
  const { prisma } = await import("../lib/prisma");
  try {
    console.log(input.mode === "apply" ? "Đang cập nhật dữ liệu…" : "Đang xem trước, không ghi dữ liệu học vụ…");
    const confirmRunId = input.confirmShrink ? await pendingConfirmationId() : null;
    if (input.confirmShrink && !confirmRunId) throw new Error("Không có lượt nào đang chờ xác nhận. Chạy --apply trước, xem danh sách thay đổi, rồi mới --confirm-shrink.");
    const { runId, done } = await startSync({ mode: input.mode, actorId: null, ...(confirmRunId ? { confirmRunId } : {}) });
    await done;
    const run = await getRun(runId);
    const summary = run.summary as { changes?: number; counts?: Record<string, Record<string, number>>; shrinking?: unknown[]; emptiedClasses?: string[];
      emptied?: unknown[]; unconfirmedRemovals?: number; recalculation?: unknown[] };
    console.log(`Lượt ${runId}: ${run.status}${run.error ? ` — ${run.error}` : ""}`);
    if (summary.changes !== undefined) console.log(`Tổng số thay đổi: ${summary.changes}`);
    for (const [table, counts] of Object.entries(summary.counts || {})) {
      if (Object.values(counts).some(Boolean)) console.log(`  ${table}: ${JSON.stringify(counts)}`);
    }
    if (summary.shrinking?.length) console.log(`Bảng co lại: ${JSON.stringify(summary.shrinking)}`);
    if (summary.emptiedClasses?.length) console.log(`Lớp nguồn không còn trả sinh viên: ${summary.emptiedClasses.join(", ")}`);
    if (summary.emptied?.length) console.log(`Mất toàn bộ dòng của một sinh viên hoặc lớp: ${JSON.stringify(summary.emptied)}`);
    if (summary.unconfirmedRemovals) console.log(`Nguồn đã đổi so với lượt chờ xác nhận: thêm ${summary.unconfirmedRemovals} dòng sẽ bị gỡ.`);
    if (summary.recalculation) console.log(`Tính lại: ${JSON.stringify(summary.recalculation)}`);
    if (run.status === "needs_confirmation") console.log("Chưa ghi gì. Kiểm tra danh sách thay đổi rồi chạy lại với --apply --confirm-shrink.");
    else if (input.mode === "preview" && run.status === "completed") console.log("Chưa ghi gì. Chạy lại với --apply để cập nhật.");
    if (run.status !== "completed") process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch(error => {
    console.error(String(error instanceof Error ? error.message : error).replace(/postgres(ql)?:\/\/\S+/g, "[url]"));
    process.exitCode = 1;
  });
}
