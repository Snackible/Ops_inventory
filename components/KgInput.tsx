"use client";

import { useEffect, useRef, useState } from "react";

type Unit = "kg" | "g" | "pcs";

function round(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

/** Converts a stored kg string into what the input should display in `unit`. */
function kgToDisplay(kgStr: string, unit: Unit): string {
  if (kgStr === "") return "";
  const n = Number(kgStr);
  if (!Number.isFinite(n)) return kgStr;
  if (unit === "pcs") return kgStr;
  return String(round(unit === "g" ? n * 1000 : n));
}

/** Converts what the user typed (in `unit`) back into the kg string the form state holds. */
function displayToKg(raw: string, unit: Unit): string {
  if (raw === "") return "";
  const n = Number(raw);
  if (!Number.isFinite(n)) return raw;
  if (unit === "pcs") return raw;
  return String(round(unit === "g" ? n / 1000 : n));
}

/**
 * A quantity input whose form state always stays in kg, with a kg/g toggle so
 * small amounts can be typed in grams instead of doing the decimal math by
 * hand. Keeps its own text buffer so a mid-edit decimal point ("12.") doesn't
 * get stripped by the kg<->display round-trip on every keystroke.
 */
export default function KgInput({
  value,
  onChange,
  className = "field",
  min = "0",
  max,
  placeholder,
  required,
  disabled,
  id,
  allowPcs,
  onPcsChange,
  initialUnit = "kg",
}: {
  /** The quantity in kg, as a string — same shape the rest of the form state uses. */
  value: string;
  /** Called with the new quantity in kg, whatever unit the user is typing in. */
  onChange: (kgValue: string) => void;
  className?: string;
  min?: string;
  /** Upper bound, in kg — converted to the active display unit for the native input. */
  max?: string | number;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  /** Adds a "pcs" option for stock that's counted, not weighed. In pcs mode the
   *  value is the piece count itself (not kg) — the parent hears about it via
   *  `onPcsChange` and must store the unit alongside. */
  allowPcs?: boolean;
  onPcsChange?: (isPcs: boolean) => void;
  /** Starting unit; remount (change `key`) to apply a new one from outside. */
  initialUnit?: Unit;
}) {
  const [unit, setUnit] = useState<Unit>(initialUnit);
  const [raw, setRaw] = useState(() => kgToDisplay(value, unit));
  const lastEmitted = useRef(value);

  useEffect(() => {
    // Only resync the visible text when `value` changed from outside (e.g. the
    // form reset after submit) — not when it's just the echo of our own onChange.
    if (value !== lastEmitted.current) {
      setRaw(kgToDisplay(value, unit));
      lastEmitted.current = value;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function handleRawChange(next: string) {
    setRaw(next);
    const kg = displayToKg(next, unit);
    lastEmitted.current = kg;
    onChange(kg);
  }

  function toggleUnit(next: Unit) {
    if (next === unit) return;
    if (next === "pcs" || unit === "pcs") {
      // Pieces aren't a weight: keep the typed number, just change what it means.
      setUnit(next);
      const emitted = displayToKg(raw, next);
      lastEmitted.current = emitted;
      onChange(emitted);
      onPcsChange?.(next === "pcs");
      return;
    }
    setUnit(next);
    setRaw(kgToDisplay(value, next));
  }

  return (
    <div className="relative">
      <input
        id={id}
        type="number"
        min={min}
        max={max !== undefined ? kgToDisplay(String(max), unit) : undefined}
        step={unit === "pcs" ? "1" : "any"}
        inputMode={unit === "pcs" ? "numeric" : "decimal"}
        className={`${className} ${allowPcs ? "pr-[4.5rem]" : "pr-11"}`}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        value={raw}
        onChange={(e) => handleRawChange(e.target.value)}
      />
      <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 overflow-hidden rounded-[6px] border border-[var(--panel-border-strong)] text-[10px] font-semibold">
        <button
          type="button"
          tabIndex={-1}
          onClick={() => toggleUnit("kg")}
          className={`px-1.5 py-0.5 transition-colors ${
            unit === "kg" ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "bg-[var(--input-bg)] text-[var(--text-muted)]"
          }`}
        >
          kg
        </button>
        <button
          type="button"
          tabIndex={-1}
          onClick={() => toggleUnit("g")}
          className={`px-1.5 py-0.5 transition-colors ${
            unit === "g" ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "bg-[var(--input-bg)] text-[var(--text-muted)]"
          }`}
        >
          g
        </button>
        {allowPcs && (
          <button
            type="button"
            tabIndex={-1}
            onClick={() => toggleUnit("pcs")}
            className={`px-1.5 py-0.5 transition-colors ${
              unit === "pcs" ? "bg-[var(--accent)] text-[var(--accent-fg)]" : "bg-[var(--input-bg)] text-[var(--text-muted)]"
            }`}
          >
            pcs
          </button>
        )}
      </div>
    </div>
  );
}
