"use client";

import { useEffect, type RefObject } from "react";
import { toast } from "@/components/ui/Toast";
import { blocksClick, dimOutside } from "@/lib/unsaved-lock";

export const UNSAVED_LOCK_MESSAGE = "Bạn có thay đổi chưa lưu. Bấm “Lưu cấu hình” hoặc “Hủy thay đổi” trước.";

/** While `locked`, only the area and its messages answer clicks. Closing or reloading the tab asks first. */
export function useUnsavedLock(locked: boolean, area: RefObject<Element | null>) {
  useEffect(() => {
    if (!locked) return;
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    let reminded = 0;
    const click = (event: MouseEvent) => {
      if (!(event.target instanceof Element) || !blocksClick(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      // A toast stays 3.5 s: no pile of them, and one is still on screen after every click.
      if (Date.now() - reminded < 2000) return;
      reminded = Date.now();
      toast.warning(UNSAVED_LOCK_MESSAGE);
    };
    const release = area.current ? dimOutside(area.current) : undefined;
    window.addEventListener("beforeunload", unload);
    // On the window, so the click is stopped before any link or button sees it.
    window.addEventListener("click", click, true);
    return () => {
      release?.();
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("click", click, true);
    };
  }, [locked, area]);
}
