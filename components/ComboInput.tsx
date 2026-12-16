"use client";

import { useMemo, useRef, useState, useEffect } from "react";

// A free-text input with a searchable suggestion list — the replacement for
// <input list> + <datalist>. iOS Safari renders a datalist as a native picker
// above the keyboard that shows only the raw option values (SKU ids with no
// names) and doesn't filter by name, so it was unusable on iPhones. This one
// filters on label + id, shows both, and still lets you type anything that
// isn't in the list (RTO returns can be for products outside the catalog).

export interface ComboOption {
  /** What lands in the input when picked. */
  value: string;
  /** What the row shows; defaults to `value`. */
  label?: string;
  /** Extra text the query matches against. */
  searchText?: string;
}

export default function ComboInput({
  value,
  onChange,
  options,
  className = "field",
  placeholder,
  required,
  id,
  upper,
}: {
  value: string;
  onChange: (value: string) => void;
  options: ComboOption[];
  className?: string;
  placeholder?: string;
  required?: boolean;
  id?: string;
  /** Upper-case what's typed (flavour codes). */
  upper?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const filtered = useMemo(() => {
    const q = value.trim().toLowerCase();
    const list = !q
      ? options
      : options.filter((o) =>
          `${o.value} ${o.label ?? ""} ${o.searchText ?? ""}`.toLowerCase().includes(q),
        );
    return list.slice(0, 50);
  }, [options, value]);

  useEffect(() => {
    function onOutside(e: MouseEvent | TouchEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
    };
  }, []);

  // An exact match needs no suggestions — it's already chosen.
  const exact = options.some((o) => o.value === value);
  const show = open && filtered.length > 0 && !exact;

  function pick(v: string) {
    onChange(v);
    setOpen(false);
  }

  return (
    <div className="relative" ref={containerRef}>
      <input
        id={id}
        className={className}
        value={value}
        placeholder={placeholder}
        required={required}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        role="combobox"
        aria-expanded={show}
        onFocus={() => {
          setOpen(true);
          setHighlighted(0);
        }}
        onChange={(e) => {
          onChange(upper ? e.target.value.toUpperCase() : e.target.value);
          setOpen(true);
          setHighlighted(0);
        }}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setHighlighted((h) => Math.min(h + 1, filtered.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlighted((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            const pickRow = filtered[highlighted];
            if (pickRow) pick(pickRow.value);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {show && (
        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] py-1 shadow-[var(--shadow-md)]">
          {filtered.map((o, i) => (
            <li
              key={o.value}
              className={`cursor-pointer px-3 py-1.5 text-sm ${
                i === highlighted ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-fg)]" : ""
              }`}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(o.value);
              }}
              onMouseEnter={() => setHighlighted(i)}
            >
              {o.label ?? o.value}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
