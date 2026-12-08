/** Early signals that read the same figure as a threshold of Article 18. */
const SAME_FIGURE: Record<string, string> = {
  EARLY_LOW_TERM_GPA: "QD600_TERM_GPA",
  EARLY_LOW_CUMULATIVE_GPA: "QD600_CUMULATIVE_GPA_BY_YEAR",
  EARLY_FAILED_CREDIT_RATIO: "QD600_FAILED_CREDIT_RATIO",
};

type Reason = { reasonCode: string; details: unknown };
const fields = (value: unknown) => value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const ruleOf = (reason: Reason) => String(fields(reason.details).ruleCode || reason.reasonCode);
const figure = (rule: string, observed: unknown) => observed === null || observed === undefined ? null : `${rule}|${Number(observed)}`;

/**
 * The reasons of one result as they are listed: once a regulation threshold is breached, the early signal on the
 * same figure says nothing more. Stored reasons are untouched.
 */
export function withoutRepeatedSignals<T extends Reason>(reasons: T[]): T[] {
  const breached = new Set(reasons.flatMap(reason => {
    const details = fields(reason.details);
    if (details.sourceType !== "REGULATORY" || details.evaluationStatus !== "EVALUATED" || details.isThresholdBreached !== true) return [];
    return figure(ruleOf(reason), details.observedValue) ?? [];
  }));
  return reasons.filter(reason => {
    const regulation = SAME_FIGURE[ruleOf(reason)];
    const same = regulation ? figure(regulation, fields(reason.details).observedValue) : null;
    return !same || !breached.has(same);
  });
}

/** A reason saved before the dismissal threshold moved is marked with the one that applies now. */
export function withCurrentThreshold<T>(reasonCode: string, details: T, current: number | null): T {
  const saved = fields(details);
  return reasonCode === "ACADEMIC_WARNING_SEQUENCE_REVIEW" && current !== null && details && Number(saved.thresholdValue) !== current
    ? { ...saved, currentThresholdValue: current } as T : details;
}

/** A stored result's reason count, matching the reasons that are listed. */
export function shownReasonCount(storedCount: number, ruleResults: unknown) {
  const reasons = (Array.isArray(ruleResults) ? ruleResults : []).map(rule => ({ reasonCode: String(fields(rule).ruleCode), details: rule }))
    .filter(reason => fields(reason.details).isThresholdBreached || fields(reason.details).isNearThreshold);
  return storedCount - (reasons.length - withoutRepeatedSignals(reasons).length);
}
