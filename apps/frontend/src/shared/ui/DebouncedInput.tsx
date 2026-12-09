import { Input } from "antd";
import type { InputProps } from "antd";
import { useEffect, useRef, useState } from "react";

type DebouncedInputProps = Omit<InputProps, "value" | "defaultValue" | "onChange"> & {
  /** Committed value, usually read from the URL. */
  value: string;
  /** Called with the typed text after the user pauses. */
  onValueChange: (value: string) => void;
  delay?: number;
};

/**
 * Text box for filters that live in the URL.
 *
 * Binding the box straight to the URL makes it re-render late, so keystrokes that
 * Vietnamese keyboards send as "delete, then retype" (Unikey, EVKey in Telex mode)
 * land on stale text. The typed text stays in local state and is committed after a pause.
 */
export function DebouncedInput({ value, onValueChange, delay = 300, onFocus, onBlur, ...rest }: DebouncedInputProps) {
  const [text, setText] = useState(value);
  const committed = useRef(value);
  const focused = useRef(false);
  const latest = useRef(onValueChange);
  latest.current = onValueChange;

  // Follow outside changes (back button, "clear filters") but never overwrite what is being typed.
  useEffect(() => {
    if (value === committed.current) return;
    committed.current = value;
    if (!focused.current) setText(value);
  }, [value]);

  useEffect(() => {
    if (text === committed.current) return undefined;
    const timer = setTimeout(() => {
      committed.current = text;
      latest.current(text);
    }, delay);
    return () => clearTimeout(timer);
  }, [text, delay]);

  return (
    <Input
      {...rest}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onFocus={(event) => { focused.current = true; onFocus?.(event); }}
      onBlur={(event) => { focused.current = false; onBlur?.(event); }}
    />
  );
}
