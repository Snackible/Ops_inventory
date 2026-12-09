import type { ReactNode } from "react";
import type { Icon } from "@phosphor-icons/react";
import { toneSoftBg, type Tone } from "@/lib/tone";

// A page's icon chip + title + description, in its module's colour — the same
// chip language the admin dashboard's stat cards already use, brought to the
// day-to-day work pages so each one reads in colour instead of plain text.
export default function PageHeader({
  title,
  description,
  tone,
  Icon,
  eyebrow,
  right,
}: {
  title: string;
  description?: ReactNode;
  tone: Tone;
  Icon: Icon;
  eyebrow?: ReactNode;
  right?: ReactNode;
}) {
  return (
    <header className="reveal flex items-start justify-between gap-3">
      <div className="flex items-start gap-3">
        <span
          className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] shadow-[var(--shadow-xs)] ${toneSoftBg[tone]}`}
        >
          <Icon size={20} weight="duotone" />
        </span>
        <div>
          {eyebrow}
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {description && (
            <p className="mt-1 text-sm text-[var(--text-muted)]">{description}</p>
          )}
        </div>
      </div>
      {right}
    </header>
  );
}
