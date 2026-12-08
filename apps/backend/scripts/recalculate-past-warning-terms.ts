import { prisma } from "../lib/prisma";
import { compareAcademicTerms } from "../lib/academic-terms";
import { AcademicWarningAutomationService } from "../lib/services/academic-warning-automation";

/**
 * Re-evaluates the main terms before the latest finalized one under the rules in use now, so the term-by-term
 * chart compares like with like. It saves results only: no support case is opened or changed (that is what
 * db:reconcile-academic-warnings does), and the latest term is left to "Tính lại". Running it twice adds nothing.
 */
async function main() {
  if (!process.argv.includes("--apply")) {
    throw new Error("Thêm --apply để xác nhận ghi kết quả đánh giá các học kỳ cũ.");
  }
  const latest = await AcademicWarningAutomationService.latestFinalizedMainTerm();
  if (!latest) throw new Error("Chưa có học kỳ chính nào đã chốt điểm.");
  const actor = await prisma.user.findFirst({ orderBy: { createdAt: "asc" }, select: { id: true } });
  const [terms, years] = await Promise.all([
    prisma.academicTerm.findMany({ where: { deletedAt: null, sIsSummer: false } }),
    prisma.academicYear.findMany({ where: { deletedAt: null }, select: { id: true, sYearCode: true } }),
  ]);
  const yearCodes = new Map(years.map((year) => [year.id, year.sYearCode]));
  const ordered = terms.map((term) => ({
    id: term.id, label: `${term.sTermCode} ${yearCodes.get(term.academicYearId) || ""}`.trim(),
    finalized: Boolean(term.gradesFinalizedAt) && !term.isCurrent,
    academicYearId: term.academicYearId, academicYearCode: yearCodes.get(term.academicYearId) || "",
    termOrder: term.sTermOrder, isSummer: term.sIsSummer, startDate: term.startDate, endDate: term.endDate,
  })).sort(compareAcademicTerms);
  const earlier = ordered.slice(0, ordered.findIndex((term) => term.id === latest.id)).filter((term) => term.finalized);

  let failed = 0;
  for (const term of earlier) {
    const result = await AcademicWarningAutomationService.runForFinalizedMainTerm({
      termId: term.id, actorId: actor?.id ?? null, syncInterventions: false,
    });
    failed += result.failed;
    console.log(`${term.label}: tính mới ${result.completed}, đã đúng quy tắc ${result.skipped}, lỗi ${result.failed}`);
    for (const item of result.results) if (item.status === "failed") console.log(`  ${item.programCode}: ${item.errorMessage}`);
  }
  console.log(`Xong ${earlier.length} học kỳ trước ${latest.label}.`);
  if (failed) process.exitCode = 1;
}

main()
  .catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
