/** Reading of raw source values, shared by the fetch and mapping steps. */
export const clean = (value: unknown) => (value == null ? "" : String(value).trim());
export const nullable = (value: unknown) => clean(value) || null;
export const validYear = (value: unknown) => /^\d{4}-\d{4}$/.test(clean(value));

export function normalizeTerm(value: unknown) {
  const text = clean(value).toUpperCase();
  const match = text.match(/^(?:HK)?0?(\d)$/);
  if (!match) throw new Error(`Invalid academic term: ${text}`);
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
  if (Number.isNaN(parsed.getTime())) throw new Error(`Invalid date: ${text}`);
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
