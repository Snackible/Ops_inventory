// Shared colour language for icon chips, badges and bars across the app.
// Mirrors the module hues BottomNav uses per section, so a page's icon chip,
// its list rows and its nav tab all read as the same colour.

export type Tone = "accent" | "ok" | "warn" | "danger" | "blue" | "violet" | "rose" | "teal" | "indigo";

export const toneText: Record<Tone, string> = {
  accent: "text-[var(--accent-soft-fg)]",
  ok: "text-[var(--ok)]",
  warn: "text-[var(--warn)]",
  danger: "text-[var(--danger)]",
  blue: "text-[var(--c-blue)]",
  violet: "text-[var(--c-violet)]",
  rose: "text-[var(--c-rose)]",
  teal: "text-[var(--c-teal)]",
  indigo: "text-[var(--c-indigo)]",
};

export const toneSoftBg: Record<Tone, string> = {
  accent: "bg-[var(--accent-soft-bg)] text-[var(--accent-soft-fg)]",
  ok: "bg-[var(--ok-soft-bg)] text-[var(--ok)]",
  warn: "bg-[var(--warn-soft-bg)] text-[var(--warn)]",
  danger: "bg-[var(--danger-soft-bg)] text-[var(--danger)]",
  blue: "bg-[var(--c-blue-soft)] text-[var(--c-blue)]",
  violet: "bg-[var(--c-violet-soft)] text-[var(--c-violet)]",
  rose: "bg-[var(--c-rose-soft)] text-[var(--c-rose)]",
  teal: "bg-[var(--c-teal-soft)] text-[var(--c-teal)]",
  indigo: "bg-[var(--c-indigo-soft)] text-[var(--c-indigo)]",
};

export const toneBar: Record<Tone, string> = {
  accent: "bg-[var(--accent)]",
  ok: "bg-[var(--ok)]",
  warn: "bg-[var(--warn)]",
  danger: "bg-[var(--danger)]",
  blue: "bg-[var(--c-blue)]",
  violet: "bg-[var(--c-violet)]",
  rose: "bg-[var(--c-rose)]",
  teal: "bg-[var(--c-teal)]",
  indigo: "bg-[var(--c-indigo)]",
};

// The raw custom-property name per tone (no "bg-"/"text-" wrapper), for places
// that need the color value itself — SVG stroke/fill, inline styles.
export const toneVarName: Record<Tone, string> = {
  accent: "--accent",
  ok: "--ok",
  warn: "--warn",
  danger: "--danger",
  blue: "--c-blue",
  violet: "--c-violet",
  rose: "--c-rose",
  teal: "--c-teal",
  indigo: "--c-indigo",
};
