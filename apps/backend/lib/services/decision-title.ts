/** The source names many decisions only "Quyết định khác"; their short text says what they are. */
export function decisionTitle(name?: string | null, fullText?: string | null) {
  const own = name?.trim() || "Quyết định";
  const text = fullText?.trim() ?? "";
  if (own !== "Quyết định khác" || !text || text.length > 80 || /[\r\n]/.test(text)) return own;
  return text.replace(/(\S)\(/g, "$1 (");
}
