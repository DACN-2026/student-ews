import { createHash } from "node:crypto";

/** Reading of raw source values, shared by the fetch, mapping and apply steps. */
export const clean = (value: unknown) => (value == null ? "" : String(value).trim());
export const nullable = (value: unknown) => clean(value) || null;
export const validYear = (value: unknown) => /^\d{4}-\d{4}$/.test(clean(value));

export function normalizeTerm(value: unknown) {
  const text = clean(value).toUpperCase();
  const match = text.match(/^(?:HK)?0?(\d)$/);
  if (!match) throw new Error(`Học kỳ không hợp lệ: ${text}`);
  return `HK0${Number(match[1])}`;
}

export function parseDate(value: unknown) {
  const text = clean(value);
  if (!text) return null;
  const vietnamese = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (vietnamese) {
    const [, day, month, year] = vietnamese;
    return new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  }
  const parsed = new Date(text);
  if (Number.isNaN(parsed.getTime())) throw new Error(`Ngày không hợp lệ: ${text}`);
  return parsed;
}

export function parseNumber(value: unknown, min = -Infinity, max = Infinity) {
  const text = clean(value).replace(",", ".");
  if (!text) return null;
  const parsed = Number(text);
  return Number.isFinite(parsed) && parsed >= min && parsed <= max ? parsed : null;
}

export function parseInteger(value: unknown, fallback = 0) {
  const parsed = Number.parseInt(clean(value), 10);
  return Number.isInteger(parsed) ? parsed : fallback;
}

export function marker(value: unknown) {
  if (typeof value === "boolean") return value;
  return ["x", "1", "true", "yes"].includes(clean(value).toLowerCase());
}

/** JSON with sorted keys, so the database and the source spell the same content the same way. */
export const canonicalJson = (value: unknown): string => value && typeof value === "object" && !Array.isArray(value)
  ? `{${Object.keys(value as object).sort().map(key => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`).join(",")}}`
  : Array.isArray(value) ? `[${value.map(canonicalJson).join(",")}]` : JSON.stringify(value) ?? "null";
export const sha256 = (value: unknown) => createHash("sha256").update(canonicalJson(value)).digest("hex");
