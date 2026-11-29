import { shortTerm } from "./term-choice";

/** Only the warning flag is known here, so any other decision gets a neutral label. */
export const decisionKindLabel = (isAcademicWarning?: boolean) => isAcademicWarning ? "⚠️ Cảnh báo học vụ" : "Khác";
export const decisionTermLabel = (termId?: string | null, yearStudy?: string | null) => shortTerm(termId, yearStudy);

/** The text beside a decision's title; nothing when it would only repeat the title. */
export function decisionSummary(title?: string | null, text?: string | null) {
  const plain = (value?: string | null) => (value ?? "").replace(/\s+/g, "").toLocaleLowerCase("vi");
  return !plain(text) || plain(text) === plain(title) ? "" : text!.trim();
}
