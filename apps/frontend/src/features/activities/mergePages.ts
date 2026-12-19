// The School's lists come as one array or as pages of { total, data }.
export function mergePages(texts: string[]): unknown[] {
  const rows: unknown[] = [];
  const totals: number[] = [];
  for (const text of texts) {
    let value;
    try { value = JSON.parse(text); } catch { throw new Error("Không đọc được file JSON."); }
    const page = Array.isArray(value) ? value : value?.data;
    if (!Array.isArray(page)) throw new Error("Không đọc được file JSON.");
    if (typeof value?.total === "number") totals.push(value.total);
    for (const row of page) rows.push(row);
  }
  // An import replaces the terms it names, so a list with a page missing would wipe the rest.
  const total = totals.find((count) => count !== rows.length);
  if (total !== undefined) throw new Error(`Tệp chưa đủ: có ${rows.length}/${total} dòng. Chọn đủ các trang.`);
  return rows;
}
