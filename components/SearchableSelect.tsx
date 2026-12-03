"use client";

import { useEffect, useMemo, useRef, useState } from "react";

// A text-searchable dropdown for lists too long to scroll through (vendors,
// flavours, POs) — type to filter instead of scanning a native <select>.
// Options are filtered client-side by `searchText`; `extra` rows (Show all,
// + Add new…) are pinned at the bottom and always shown regardless of query.

export interface SearchableOption {
  value: string;
  label: string;
  /** What the query matches against; defaults to `label`. */
  searchText?: string;
}

const field =
  "rounded-lg border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-sm";

export default function SearchableSelect({
  value,
  options,
  extra = [],
  placeholder,
  onSelect,
  disabled,
  className,
}: {
  value: string;
  options: SearchableOption[];
  extra?: SearchableOption[];
  placeholder: string;
  onSelect: (value: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => (o.searchText ?? o.label).toLowerCase().includes(q));
  }, [options, query]);

  const rows = useMemo(() => [...filtered, ...extra], [filtered, extra]);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  useEffect(() => {
    setHighlighted(0);
  }, [query, open]);

  function choose(v: string) {
    onSelect(v);
    setOpen(false);
    setQuery("");
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "Enter") {
        e.preventDefault();
        setOpen(true);
      }
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, rows.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const pick = rows[highlighted];
      if (pick) choose(pick.value);
    } else if (e.key === "Escape") {
      setOpen(false);
      setQuery("");
    }
  }

  return (
    <div className="relative" ref={containerRef}>
      <input
        className={className ?? field}
        value={open ? query : selected?.label ?? ""}
        placeholder={disabled ? placeholder : selected ? undefined : placeholder}
        disabled={disabled}
        autoComplete="off"
        role="combobox"
        aria-expanded={open}
        onFocus={() => {
          setOpen(true);
          setQuery("");
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-lg border border-[var(--panel-border)] bg-[var(--panel-bg)] py-1 shadow-[var(--shadow-md)]">
          {rows.length === 0 && (
            <li className="px-3 py-2 text-sm text-[var(--text-muted)]">No matches</li>
          )}
          {filtered.map((o, i) => (
            <li
              key={o.value}
              className={`cursor-pointer px-3 py-1.5 text-sm ${
                i === highlighted ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-fg)]" : ""
              }`}
              onMouseDown={(e) => {
                e.preventDefault();
                choose(o.value);
              }}
              onMouseEnter={() => setHighlighted(i)}
            >
              {o.label}
            </li>
          ))}
          {extra.map((o, i) => {
            const idx = filtered.length + i;
            return (
              <li
                key={o.value}
                className={`cursor-pointer border-t border-[var(--panel-border)] px-3 py-1.5 text-sm text-[var(--text-muted)] ${
                  idx === highlighted ? "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-fg)]" : ""
                }`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(o.value);
                }}
                onMouseEnter={() => setHighlighted(idx)}
              >
                {o.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
