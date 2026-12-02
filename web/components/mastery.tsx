"use client";

import type { MasteryStatus } from "@/lib/types";

/**
 * Mastery is shown as ink density, not traffic lights: untested is bare paper, learning deepens with the
 * probability, mastered is full ink. Only "weak" takes the vermilion mark, because it asks for attention.
 */
export const STATUS: Record<MasteryStatus, { label: string; hint: string }> = {
  weak: { label: "Weak", hint: "below 40%" },
  learning: { label: "Learning", hint: "40–95%" },
  untested: { label: "Untested", hint: "not answered yet" },
  mastered: { label: "Mastered", hint: "95% or more" },
};
export const ORDER: MasteryStatus[] = ["mastered", "learning", "weak", "untested"];

/** The fill for one concept, as an inline style (density is continuous, so it cannot be a fixed class). */
export function inkFor(status: MasteryStatus, p: number): React.CSSProperties {
  if (status === "untested") return { background: "var(--paper-2)", boxShadow: "inset 0 0 0 1px var(--rule)" };
  if (status === "weak") return { background: "var(--mark)" };
  if (status === "mastered") return { background: "var(--ink)" };
  // learning: 25%–80% ink as p goes from 0.4 to 0.95
  const t = Math.max(0, Math.min(1, (p - 0.4) / 0.55));
  return { background: `color-mix(in oklab, var(--ink) ${Math.round(25 + t * 55)}%, var(--paper))` };
}

/** One 100% bar of every concept by state: mastered first so progress reads left to right; thin seams. */
export function MasteryBar({ summary, className = "", height = "h-2" }: { summary: Record<MasteryStatus, number>; className?: string; height?: string }) {
  const total = ORDER.reduce((n, s) => n + summary[s], 0);
  const label = ORDER.map((s) => `${summary[s]} ${STATUS[s].label.toLowerCase()}`).join(", ");
  const fill = (s: MasteryStatus) => (s === "learning" ? inkFor("learning", 0.65) : inkFor(s, 1));
  return (
    <div className={`flex w-full gap-px ${height} ${className}`} role="img" aria-label={`Concepts: ${label}`}>
      {total === 0 ? (
        <div className="h-full w-full" style={inkFor("untested", 0)} />
      ) : (
        ORDER.filter((s) => summary[s] > 0).map((s) => (
          <div
            key={s}
            className="h-full transition-[flex-grow] duration-700 ease-[var(--ease-out)]"
            style={{ flexGrow: summary[s], flexBasis: 2, minWidth: 2, ...fill(s) }}
            title={`${STATUS[s].label}: ${summary[s]}`}
          />
        ))
      )}
    </div>
  );
}

/** The legend as data: a swatch, the state and its count. */
export function MasteryLegend({ summary, className = "" }: { summary: Record<MasteryStatus, number>; className?: string }) {
  return (
    <ul className={`flex flex-wrap gap-x-6 gap-y-1.5 text-[13px] ${className}`}>
      {ORDER.map((s) => (
        <li key={s} className="flex items-baseline gap-2">
          <span className="inline-block h-2.5 w-2.5 translate-y-px" style={s === "learning" ? inkFor("learning", 0.65) : inkFor(s, 1)} aria-hidden />
          <span className="text-graphite">{STATUS[s].label}</span>
          <span className="num text-ink">{summary[s].toLocaleString()}</span>
        </li>
      ))}
    </ul>
  );
}
