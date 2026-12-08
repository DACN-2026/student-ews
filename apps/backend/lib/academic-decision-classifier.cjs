// One reading of the School's decision records, shared by the importer and the backend.

/** @param {string} value */
function normalizeDecisionText(value) {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase().trim().replace(/\s+/g, " ");
}

/** @param {{name?: string, typeName?: string, fullText?: string}} decision */
function isRevokedDecision(decision) {
  const text = normalizeDecisionText(decision.fullText || "");
  // A separate cancellation instrument is not itself a withdrawn instrument.
  // Its effect still requires an explicit verified review; do not infer RETURNED.
  const cancellation = [decision.name, decision.typeName].some(name => normalizeDecisionText(name || "") === "thu hoi quyet dinh");
  if (cancellation && /^thu hoi quyet dinh\b/.test(text)) return false;
  return /^\[?(?:xoa|huy|thu hoi)\s+quyet dinh\b/.test(text);
}

/** @type {Array<[string, string[]]>} */
const NAME_RULES = [
  ["RETURNED", ["tiep nhan nghi hoc tam thoi", "tiep nhan sinh vien tro lai hoc", "tro lai hoc", "tiep tuc hoc"]],
  ["LEFT_PROGRAM", ["thoi hoc", "buoc thoi hoc", "chuyen truong", "chuyen truong di", "chuyen di", "xoa ten"]],
  ["APPROVED_LEAVE", ["nghi hoc tam thoi", "tam hoan chuong trinh", "bao luu ket qua hoc tap"]],
  ["ACADEMIC_WARNING", ["canh bao hoc tap", "canh bao ket qua hoc tap", "canh bao hoc vu"]],
  ["REPRIEVE", ["cuu xet hoc vu", "chap thuan cuu xet hoc vu"]],
];
// Titles that may stand alone when the source files the decision under a generic type.
// Leave and return are deliberately read from the type or name only.
/** @type {Array<[string, string[]]>} */
const TITLE_RULES = [NAME_RULES[1], NAME_RULES[3], NAME_RULES[4],
  ["TRANSFER_IN", ["chuyen truong den"]],
  ["CLASS_CHANGE", ["chuyen lop"]],
  ["MAJOR_CHANGE", ["chuyen nganh"]],
  ["ADMISSION", ["trung tuyen"]],
  ["DISCIPLINE", ["ky luat"]],
];

/** An appeal-only record carries a warning title but names no warned semester before "cứu xét".
 * @param {string} text */
function isAppealOnly(text) {
  const appeal = text.indexOf("cuu xet");
  return appeal >= 0 && !/\bhk\s*(?:iii|ii|i|[1-3])\b/.test(text.slice(0, appeal));
}

/** @typedef {"ACADEMIC_WARNING"|"REPRIEVE"|"APPROVED_LEAVE"|"RETURNED"|"LEFT_PROGRAM"|"TRANSFER_IN"|"CLASS_CHANGE"|"MAJOR_CHANGE"|"ADMISSION"|"DISCIPLINE"|"REVOKED"|"OTHER"} DecisionCategory */

/**
 * Category of a source decision, from its type, name and the anchored title of its full text.
 * @param {{name?: string, typeName?: string, fullText?: string}} decision
 * @returns {DecisionCategory}
 */
function classifyDecision(decision) {
  if (isRevokedDecision(decision)) return "REVOKED";
  const names = [decision.typeName, decision.name].map(name => normalizeDecisionText(name || ""));
  const text = normalizeDecisionText(decision.fullText || "");
  if (names.includes("tiep nhan chuyen truong") || /^tiep nhan chuyen truong\b/.test(text)) return "TRANSFER_IN";
  const title = text.split("(")[0].trim();
  const match = NAME_RULES.find(([, values]) => names.some(name => values.includes(name)))
    || TITLE_RULES.find(([, values]) => values.includes(title));
  const category = match ? match[0] : names.includes("ky luat") ? "DISCIPLINE" : "OTHER";
  return /** @type {DecisionCategory} */ (category === "ACADEMIC_WARNING" && isAppealOnly(text) ? "REPRIEVE" : category);
}

/**
 * A live, numbered and signed warning that is not just the record of an appeal.
 * @param {{number?: string|null, signedAt?: string|null, name?: string, typeName?: string, fullText?: string, review?: {effect?: string}|null}} decision
 */
function isOfficialWarningDecision(decision) {
  if (isRevokedDecision(decision) || !String(decision.number || "").trim()
    || !decision.signedAt || !Number.isFinite(Date.parse(decision.signedAt))) return false;
  if (decision.review?.effect) return decision.review.effect === "ACADEMIC_WARNING";
  return classifyDecision(decision) === "ACADEMIC_WARNING";
}

module.exports = { normalizeDecisionText, isRevokedDecision, classifyDecision, isOfficialWarningDecision };
