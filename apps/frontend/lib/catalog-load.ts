import { fetchAllApiItems } from "./api-data";

/** Loads each filter list on its own, so a failed one is named rather than shown as having no choices. */
export async function loadCatalogs<K extends string>(sources: Record<K, [path: string, label: string]>) {
  const keys = Object.keys(sources) as K[];
  const results = await Promise.allSettled(keys.map(key => fetchAllApiItems<ApiData>(sources[key][0])));
  const data: Partial<Record<K, ApiData[]>> = {};
  const failed: string[] = [];
  results.forEach((result, index) => {
    if (result.status === "fulfilled") data[keys[index]] = result.value;
    else failed.push(sources[keys[index]][1]);
  });
  return { data, message: failed.length ? `Chưa tải được danh sách: ${failed.join(", ")}. Bộ lọc có thể thiếu lựa chọn.` : "" };
}
