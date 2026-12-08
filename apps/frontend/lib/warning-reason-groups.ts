import { warningReasonRow, warningRuleCode, type ProfileWarningReason } from "./student-warning-view";

export type ReasonFigure = { label?: string; figure: string; threshold: string | null };
export type ReasonGroup = { key: string; kind: "term" | "debt" | "cumulative" | "single"; title: string; reasons: ProfileWarningReason[]; figures: ReasonFigure[] };

/** Rules proved by the same records. A fall between two terms is proved by its own table. */
function kindOf(code: string): ReasonGroup["kind"] {
  if (code.includes("DROP")) return "single";
  if (code.includes("ACCUMULATED_DEBT")) return "debt";
  if (code.includes("CUMULATIVE_GPA")) return "cumulative";
  return code.includes("CREDIT_RATIO") || code.includes("TERM_GPA") || code === "EARLY_EXAM_ABSENCE" ? "term" : "single";
}
const termFigureLabel = (code: string) => code === "EARLY_EXAM_ABSENCE" ? "Vắng thi" : code.includes("CREDIT_RATIO") ? "Tín chỉ không đạt" : "GPA kỳ";

/** One line for each body of evidence, in the order the rules came, so no list is shown twice. */
export function reasonGroups(reasons: ProfileWarningReason[], termLabel: string): ReasonGroup[] {
  const grouped = new Map<string, ProfileWarningReason[]>();
  for (const reason of reasons) {
    const kind = kindOf(warningRuleCode(reason));
    const key = kind === "single" ? reason.reasonCode : kind;
    grouped.set(key, [...(grouped.get(key) ?? []), reason]);
  }
  return [...grouped].map(([key, list]) => {
    const kind = kindOf(warningRuleCode(list[0]));
    const joined = list.length > 1;
    const rows = list.map((reason) => ({ code: warningRuleCode(reason), ...warningReasonRow(reason) }));
    const title = !joined ? rows[0].title : kind === "debt" ? "Nợ tín chỉ tích lũy" : kind === "cumulative" ? "GPA tích lũy" : `Kết quả học kỳ${termLabel && ` ${termLabel}`}`;
    // Rules about one figure, debt or cumulative GPA, show it once.
    const shown = kind === "term" ? rows : rows.slice(0, 1);
    const figures = shown.flatMap((row) => row.figure ? [{ ...(joined && kind === "term" ? { label: termFigureLabel(row.code) } : {}), figure: row.figure, threshold: row.threshold }] : []);
    return { key, kind, title, reasons: list, figures };
  });
}
