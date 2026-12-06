/** The words the standing rules write when a warning chain reaches the dismissal line. */
export const DISMISSAL_DECIDED_MARK = "Thuộc diện buộc thôi học, cần xét.";
export const DISMISSAL_EXPECTED_MARK = "Dự kiến thuộc diện buộc thôi học";

type Reason = { reasonCode: string; details: unknown };
const fields = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

/**
 * Whether a result's warning chain is at the dismissal line because of the School's decisions alone ("DECIDED"),
 * or only once the system's expected term is counted ("EXPECTED").
 */
export function dismissalStanding(reasons: Reason[]): "DECIDED" | "EXPECTED" | null {
  for (const reason of reasons) {
    if (reason.reasonCode !== "ACADEMIC_WARNING_SEQUENCE_REVIEW") continue;
    const text = String(fields(reason.details).explanation ?? "");
    if (text.includes(DISMISSAL_DECIDED_MARK)) return "DECIDED";
    if (text.includes(DISMISSAL_EXPECTED_MARK)) return "EXPECTED";
  }
  return null;
}
