import { shortTerm } from "./term-choice";

type DecisionSource = { title?: string | null; fullText?: string | null; decisionTypeName?: string | null };

/**
 * The warning flag, then what the School wrote: a withdrawal note, an appeal, or a named decision type.
 * Anything else stays neutral.
 */
export function decisionKindLabel(isAcademicWarning?: boolean, source: DecisionSource = {}) {
  const text = [source.title, source.fullText].filter(Boolean).join(" ").normalize("NFC").toLocaleLowerCase("vi");
  if (/\[\s*xóa quyết định/.test(text)) return "Xóa quyết định";
  const appeal = text.includes("cứu xét");
  if (isAcademicWarning) return appeal ? "Cảnh báo học vụ, có cứu xét" : "Cảnh báo học vụ";
  if (appeal) return "Cứu xét";
  const type = source.decisionTypeName?.trim();
  return type && type !== "Quyết định khác" ? type : "Khác";
}
export const decisionTermLabel = (termId?: string | null, yearStudy?: string | null) => shortTerm(termId, yearStudy);

/** The text beside a decision's title; nothing when it would only repeat the title. */
export function decisionSummary(title?: string | null, text?: string | null) {
  const plain = (value?: string | null) => (value ?? "").replace(/\s+/g, "").toLocaleLowerCase("vi");
  return !plain(text) || plain(text) === plain(title) ? "" : text!.trim();
}
