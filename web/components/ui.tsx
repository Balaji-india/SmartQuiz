"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cx } from "@/lib/format";
import type { ChainStatus } from "@/lib/types";

// ---------------------------------------------------------------- Actions
// Square, typeset buttons. Ink is the default action, vermilion the one that matters most on a page.
type Variant = "ink" | "mark" | "line" | "text" | "quiet" | "danger";
type Size = "md" | "sm" | "lg";

const VARIANT: Record<Variant, string> = {
  ink: "bg-ink text-paper hover:bg-graphite",
  mark: "bg-mark text-mark-ink hover:brightness-110",
  line: "border border-rule-strong text-ink hover:bg-ink hover:text-paper",
  text: "text-ink underline decoration-rule underline-offset-[5px] hover:decoration-ink",
  quiet: "text-graphite hover:text-ink",
  danger: "border border-mark text-mark hover:bg-mark hover:text-mark-ink",
};
const SIZE: Record<Size, string> = {
  sm: "h-8 px-3 text-[13px] gap-1.5",
  md: "h-10 px-4 text-[14px] gap-2",
  lg: "h-12 px-6 text-[15px] gap-2.5",
};

export function buttonClass(variant: Variant = "ink", size: Size = "md", className = "") {
  const flush = variant === "text" || variant === "quiet";
  return cx(
    "press inline-flex shrink-0 items-center justify-center whitespace-nowrap font-medium tracking-[-0.005em]",
    "disabled:cursor-not-allowed disabled:opacity-40",
    VARIANT[variant],
    flush ? cx(SIZE[size].split(" ").filter((c) => !c.startsWith("px-")).join(" "), "px-0") : SIZE[size],
    className,
  );
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size; busy?: boolean };

export function Button({ variant = "ink", size = "md", busy = false, className = "", children, disabled, ...props }: ButtonProps) {
  return (
    <button {...props} disabled={disabled || busy} aria-busy={busy || undefined} className={buttonClass(variant, size, className)}>
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function ButtonLink({ href, variant = "ink", size = "md", children, className = "" }: { href: string; variant?: Variant; size?: Size; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

/** A text link with an arrow, the house way to move somewhere. */
export function Go({ href, children, className = "" }: { href: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} className={cx("group inline-flex items-baseline gap-1.5 text-[14px] font-medium text-ink", className)}>
      <span className="ink-link">{children}</span>
      <span className="transition-transform duration-200 ease-[var(--ease-out)] group-hover:translate-x-0.5" aria-hidden>
        →
      </span>
    </Link>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return <span className={cx("inline-block h-3 w-3 animate-spin border-[1.5px] border-current border-t-transparent", className)} aria-hidden />;
}

// ---------------------------------------------------------------- Type
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A headline that sets itself word by word (28ms apart). Strings only; other children render as they are. */
export function Words({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  if (typeof children !== "string") return <span className={className}>{children}</span>;
  const words = children.split(" ");
  return (
    <span className={className} aria-label={children} role="text">
      {words.map((w, i) => (
        <span key={i} aria-hidden className="inline-block max-w-full animate-word whitespace-pre-wrap [overflow-wrap:anywhere]" style={{ animationDelay: `${Math.min(delay + i * 28, 520)}ms` }}>
          {w}
          {i < words.length - 1 ? " " : ""}
        </span>
      ))}
    </span>
  );
}

/** Counts up to `value` once, in 700ms with an ease-out; the value at once under reduced motion. */
export function CountUp({ value, className = "" }: { value: number; className?: string }) {
  const [shown, setShown] = useState<number | null>(null);
  useEffect(() => {
    let raf = 0;
    if (reducedMotion() || value <= 0) {
      raf = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(raf);
    }
    const start = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / 700);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return (
    <span className={cx("num", className)} aria-label={String(value)}>
      {shown ?? 0}
    </span>
  );
}

/** Margin label: small capitals in ash. Used in margins and table heads only. */
export function Label({ children, className = "", as: Tag = "p", id }: { children: ReactNode; className?: string; as?: "p" | "span" | "h2" | "h3" | "dt"; id?: string }) {
  return (
    <Tag id={id} className={cx("smallcaps text-ash", className)}>
      {children}
    </Tag>
  );
}

export function Rule({ strong = false, className = "" }: { strong?: boolean; className?: string }) {
  return <hr className={cx("border-0 border-t", strong ? "border-rule-strong" : "border-rule", className)} />;
}

/** The journal's section opener: a heavy rule over a hairline. */
export function DoubleRule({ className = "" }: { className?: string }) {
  return (
    <div className={cx("space-y-[3px]", className)} aria-hidden>
      <div className="h-[2px] bg-rule-strong" />
      <div className="h-px bg-rule-strong" />
    </div>
  );
}

/**
 * The page's masthead: a catalogue path as the kicker, the title set large in Newsreader word by word,
 * and a standfirst in the serif. `size` scales the title for the page's purpose.
 */
export function PageHead({
  path,
  title,
  dek,
  aside,
  size = "lg",
}: {
  path?: ReactNode;
  title: string;
  dek?: ReactNode;
  aside?: ReactNode;
  size?: "md" | "lg" | "xl";
}) {
  const sizes = {
    md: "text-[40px] sm:text-[56px]",
    lg: "text-[48px] sm:text-[76px]",
    xl: "text-[56px] sm:text-[108px]",
  };
  return (
    <header className="pb-10 pt-2 sm:pb-14">
      {path && <div className="mb-6 text-[13px] text-ash">{path}</div>}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <h1 className={cx("min-w-0 font-serif font-normal leading-[0.94] tracking-[-0.03em] text-ink [font-variation-settings:'opsz'_72]", sizes[size])}>
          <Words>{title}</Words>
        </h1>
        {aside && <div className="flex shrink-0 flex-wrap items-center gap-3 lg:pb-2">{aside}</div>}
      </div>
      {dek && <div className="mt-6 max-w-[44rem] font-serif text-[20px] leading-[1.4] text-graphite animate-enter [animation-delay:180ms] sm:text-[22px]">{dek}</div>}
    </header>
  );
}

/** A spread row: a margin column for labels and marginalia, then the content. */
export function Spread({ margin, children, className = "", id }: { margin?: ReactNode; children: ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={cx("grid gap-x-10 gap-y-3 md:grid-cols-[180px_minmax(0,1fr)]", className)}>
      <div className="min-w-0 md:pt-1">{margin}</div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

// ---------------------------------------------------------------- States
/** Loading: grey lines in the shape of a page (path, title, standfirst, paragraphs). */
export function PageGhost({ label = "Loading…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="animate-fade pt-2">
      <span className="sr-only">{label}</span>
      <div className="ghost h-3 w-40" />
      <div className="ghost mt-7 h-16 w-[min(36rem,100%)]" />
      <div className="ghost mt-5 h-5 w-[min(28rem,90%)]" />
      <div className="mt-14 h-px bg-rule" />
      <div className="mt-8 space-y-3">
        {[92, 84, 88, 60].map((w, i) => (
          <div key={i} className="ghost h-3" style={{ width: `${w}%` }} />
        ))}
      </div>
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p className="flex items-center gap-2.5 py-3 text-[14px] text-graphite" role="status">
      <Spinner />
      {label}
    </p>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 border-l-2 border-mark py-1 pl-4 text-[14px] text-ink animate-fade" role="alert">
      <span className="pt-px font-mono text-[11px] text-mark" aria-hidden>
        ERR
      </span>
      <div className="min-w-0">
        <p className="break-words">{message}</p>
        {onRetry && (
          <button onClick={onRetry} className="mt-1 text-[13px] font-medium text-mark underline underline-offset-4">
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

const TONE = {
  neutral: "border-rule-strong",
  seal: "border-seal",
  amber: "border-amber",
  mark: "border-mark",
} as const;
type Tone = keyof typeof TONE;

/** A note set off by a vertical rule in its tone — a marginal remark, not a coloured box. */
export function Notice({ tone = "neutral", title, children }: { tone?: Tone; title?: ReactNode; children?: ReactNode }) {
  return (
    <div className={cx("border-l-2 py-1 pl-4 text-[14px] text-ink animate-enter", TONE[tone])} role={tone === "mark" ? "alert" : "status"}>
      {title && <p className="font-medium">{title}</p>}
      {children && <div className={cx(Boolean(title) && "mt-0.5", "text-graphite")}>{children}</div>}
    </div>
  );
}

export function Empty({ title, children, action }: { title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="border-y border-rule py-12">
      <p className="font-serif text-[30px] italic leading-tight text-ink">{title}</p>
      {children && <div className="mt-3 max-w-xl text-[15px] text-graphite">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- Status and record
const DOT = { seal: "bg-seal", amber: "bg-amber", mark: "bg-mark", neutral: "bg-ash" } as const;
const TEXT = { neutral: "text-graphite", seal: "text-seal", amber: "text-amber", mark: "text-mark" } as const;

/** Status as a word with a dot, in the colour of its meaning. No pills. */
export function Status({ tone = "neutral", children, className = "" }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cx("inline-flex flex-none items-center gap-1.5 whitespace-nowrap text-[13px]", TEXT[tone], className)}>
      <span className={cx("h-[6px] w-[6px] rounded-full", DOT[tone])} aria-hidden />
      {children}
    </span>
  );
}

/** Visible wherever chain data is shown. Offline is never shown as a failure. */
export function ChainBadge({ status }: { status: ChainStatus }) {
  if (status === "confirmed") return <Status tone="seal">On Polygon</Status>;
  if (status === "pending") return <Status>Chain pending</Status>;
  return (
    <span title="The chain could not be reached, or this item is not on chain yet">
      <Status tone="amber">Chain offline</Status>
    </span>
  );
}

export function shortHash(value: string, head = 6, tail = 4): string {
  return value.length > head + tail + 1 ? `${value.slice(0, head)}…${value.slice(-tail)}` : value;
}

/** A hash or address in mono, shortened, with a "copy" word; the full value is in the title. */
export function Hash({ value, label, long = false, className = "" }: { value: string; label?: string; long?: boolean; className?: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      timer.current = setTimeout(() => setCopied(false), 1400);
    } catch {
      // Clipboard blocked: the full value stays in the title tooltip.
    }
  };
  return (
    <span className={cx("inline-flex max-w-full min-w-0 items-baseline gap-2", className)}>
      {label && <span className="shrink-0 text-[13px] text-ash">{label}</span>}
      <code title={value} translate="no" className="truncate font-mono text-[12.5px] text-current">
        {long ? shortHash(value, 10, 8) : shortHash(value)}
      </code>
      <button
        onClick={copy}
        className="press shrink-0 font-mono text-[11px] opacity-60 underline-offset-2 hover:underline hover:opacity-100"
        aria-label={copied ? "Copied" : `Copy ${label ?? "value"}`}
      >
        {copied ? "copied" : "copy"}
      </button>
    </span>
  );
}

/** A record line: label, leader dots, value — the shape of a table of contents or a certificate. */
export function Row({ k, children, className = "" }: { k: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cx("flex min-w-0 items-baseline", className)}>
      <span className="shrink-0 text-[13.5px] text-graphite">{k}</span>
      <span className="leader" aria-hidden />
      <span className="flex min-w-0 shrink items-baseline justify-end gap-2 text-right text-[14px] text-ink">{children}</span>
    </div>
  );
}

export function ExplorerLink({ url, children = "Polygon" }: { url: string | null; children?: ReactNode }) {
  if (!url) return null;
  return (
    <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-baseline gap-1 text-[13px] text-current">
      <span className="ink-link">{children}</span>
      <span aria-hidden>↗</span>
    </a>
  );
}

/** A figure set as display numerals, with a caption under it. */
export function Figure({ value, label, unit, className = "" }: { value: ReactNode; label: ReactNode; unit?: ReactNode; className?: string }) {
  return (
    <div className={cx("min-w-0", className)}>
      <p className="num font-serif text-[48px] leading-none tracking-[-0.03em] text-ink [font-variation-settings:'opsz'_72]">
        {value}
        {unit && <span className="ml-1 text-[20px] tracking-normal text-ash">{unit}</span>}
      </p>
      <p className="mt-2 text-[13px] text-graphite">{label}</p>
    </div>
  );
}

/** A hairline track with an ink, vermilion or seal fill. */
export function Bar({ value, tone = "ink", label, className = "" }: { value: number; tone?: "ink" | "mark" | "seal" | "graphite"; label?: string; className?: string }) {
  const fill = { ink: "bg-ink", mark: "bg-mark", seal: "bg-seal", graphite: "bg-graphite" }[tone];
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className={cx("h-[3px] bg-rule", className)} role="meter" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <div className={cx("h-full origin-left transition-transform duration-700 ease-[var(--ease-out)]", fill)} style={{ transform: `scaleX(${v / 100})` }} />
    </div>
  );
}

// ---------------------------------------------------------------- Tabs: a contents line
export function Tabs<T extends string>({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: readonly { id: T; label: ReactNode; count?: number }[];
  active: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <div className="-mx-1 overflow-x-auto scrollbar-thin">
      <div className="flex min-w-max gap-7 border-b border-rule px-1" role="tablist" aria-label={label}>
        {tabs.map((t) => {
          const on = t.id === active;
          return (
            <button
              key={t.id}
              role="tab"
              aria-selected={on}
              onClick={() => onChange(t.id)}
              className={cx("relative -mb-px flex h-11 items-baseline gap-1.5 pt-3 text-[14px] transition-colors", on ? "text-ink" : "text-ash hover:text-ink")}
            >
              {t.label}
              {t.count !== undefined && <span className="num font-mono text-[11.5px] text-ash">{t.count}</span>}
              <span
                className={cx("absolute inset-x-0 bottom-0 h-[2px] origin-left bg-mark transition-transform duration-300 ease-[var(--ease-out)]", on ? "scale-x-100" : "scale-x-0")}
                aria-hidden
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A square check box with its label: the switch, typeset. */
export function Check({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer select-none items-center gap-2.5 text-[14px] text-ink">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span
        className={cx(
          "grid h-[17px] w-[17px] shrink-0 place-items-center border transition-colors duration-150 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-mark",
          checked ? "border-ink bg-ink text-paper" : "border-rule-strong",
        )}
        aria-hidden
      >
        <svg viewBox="0 0 12 12" className={cx("h-2.5 w-2.5 transition-transform duration-150", checked ? "scale-100" : "scale-0")}>
          <path d="M2 6.5 4.8 9 10 3" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      </span>
      {children}
    </label>
  );
}

// ---------------------------------------------------------------- Overlays
/** Renders into <body>, so fixed overlays are never trapped by a transformed ancestor. Nothing on the server. */
export function Portal({ children }: { children: ReactNode }) {
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return mounted ? createPortal(children, document.body) : null;
}

/** A small confirmation set like a printed slip. Escape and the backdrop close it; focus starts on the safe action. */
export function Dialog({ open, title, children, onClose, actions }: { open: boolean; title: ReactNode; children?: ReactNode; onClose: () => void; actions: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    box.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <Portal>
      <div className="fixed inset-0 z-50 grid place-items-center overscroll-contain p-4" role="presentation">
        <div className="absolute inset-0 bg-black/40 animate-fade" onClick={onClose} aria-hidden />
        <div
          ref={box}
          role="dialog"
          aria-modal="true"
          aria-label={typeof title === "string" ? title : undefined}
          className="relative w-full max-w-md border border-rule-strong bg-sheet p-7 shadow-float [animation:slip-in_240ms_var(--ease-out)_both]"
        >
          <h2 className="font-serif text-[30px] leading-[1.05] tracking-[-0.01em]">{title}</h2>
          {children && <div className="mt-3 text-[15px] text-graphite">{children}</div>}
          <div className="mt-7 flex flex-wrap justify-end gap-3">{actions}</div>
        </div>
        <style>{`@keyframes slip-in{from{opacity:0;transform:translateY(10px)}}`}</style>
      </div>
    </Portal>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="border border-rule px-1.5 py-px font-mono text-[11px] text-graphite">{children}</kbd>;
}
