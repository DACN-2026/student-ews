import type { Actor } from "@/lib/auth/types";
import { AcademicWarningAutomationService } from "@/lib/services/academic-warning-automation";

/** The term whose results use older rules, within the viewer's faculty. The page still opens when this check fails. */
export async function outdatedResultsFor(actor: Actor) {
  try {
    return await AcademicWarningAutomationService.outdatedResultsTerm(await AcademicWarningAutomationService.actorFacultyCode(actor));
  } catch (error) {
    console.error("Could not tell whether warning results use older rules", error);
    return null;
  }
}
