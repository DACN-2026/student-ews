"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { apiFetch, invalidateApiCache } from "./api-client";
import { canLoadPage, parseTermParam, formatTermParam, resolveTermChoice, type TermOption, type TermState } from "./term-choice";

/** The shared term selector's state. Pages using it must sit inside a Suspense boundary. */
export function useTermChoice() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = params.get("term");
  const [options, setOptions] = useState<TermOption[]>([]);
  const [state, setState] = useState<TermState>("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await apiFetch("/api/v1/academic-context");
        if (!response.ok) throw new Error(String(response.status));
        const body = await response.json();
        if (!active) return;
        setOptions(body?.terms ?? []);
        setState("ready");
      } catch {
        if (active) setState("failed");
      }
    })();
    return () => { active = false; };
  }, [attempt]);

  const selected = useMemo(() => resolveTermChoice(raw, options), [raw, options]);
  const retry = useCallback(() => {
    invalidateApiCache();
    setState("loading");
    setAttempt(value => value + 1);
  }, []);
  const select = useCallback((value: string) => {
    const next = new URLSearchParams(params.toString());
    if (parseTermParam(value)) next.set("term", value); else next.delete("term");
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [params, pathname, router]);

  return { options, value: selected ? formatTermParam(selected) : "", selected, state, ready: canLoadPage(raw, state), select, retry };
}
