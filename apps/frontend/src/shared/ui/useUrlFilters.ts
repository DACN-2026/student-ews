import { useLocation, useSearchParams } from "react-router";

// Filters kept in the address, so going back to a list shows it as it was left.
// Every change returns to the first page unless it says which page it wants.
export function useUrlFilters() {
  const [params, setParams] = useSearchParams();
  const { state } = useLocation();
  const read = (key: string) => params.get(key) ?? "";
  const update = (changes: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "") next.delete(key); else next.set(key, String(value));
    }
    setParams(next, { replace: true, state });
  };
  return [read, update] as const;
}
