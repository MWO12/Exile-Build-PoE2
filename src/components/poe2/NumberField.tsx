import { useEffect, useRef, useState } from "react";

interface NumberFieldProps {
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}

/** The number to store for a finished entry: whole and within the range, or undefined for no number. */
export function parseNumberEntry(text: string, min: number, max: number): number | undefined {
  const value = Number(text);
  if (!text.trim() || !Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, Math.round(value)));
}

/**
 * A number input that keeps what is typed until the entry is finished (Enter or leaving the field).
 * Limiting on every key press turned "15" into 35 for a range that starts at 3.
 * Values already in range, such as those from the arrows, are stored at once.
 */
export function NumberField({ min, max, value, onChange }: NumberFieldProps) {
  const [draft, setDraft] = useState(String(value));
  /** Typed but not finished: a value from outside must not replace it, and only then is there one to store. */
  const typing = useRef(false);

  useEffect(() => {
    if (!typing.current) setDraft(String(value));
  }, [value]);

  function finish() {
    if (!typing.current) return;
    typing.current = false;
    const next = parseNumberEntry(draft, min, max) ?? value;
    setDraft(String(next));
    if (next !== value) onChange(next);
  }

  return (
    <input
      max={max}
      min={min}
      onBlur={finish}
      onChange={(event) => {
        const text = event.target.value;
        typing.current = true;
        setDraft(text);
        const next = parseNumberEntry(text, min, max);
        if (next !== undefined && String(next) === text && next !== value) onChange(next);
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") finish();
      }}
      type="number"
      value={draft}
    />
  );
}
