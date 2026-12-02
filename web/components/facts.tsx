"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getSourceUrl } from "@/lib/api";
import { cx } from "@/lib/format";
import type { FactOut, SectionOut, SourceOut } from "@/lib/types";
import { Portal, Spinner } from "./ui";

export type FactRef = FactOut & { section: string };

/** idx -> fact with its section heading, from the textbook tree. */
export function factIndex(sections: SectionOut[]): Map<number, FactRef> {
  const out = new Map<number, FactRef>();
  const walk = (list: SectionOut[]) => {
    for (const s of list) {
      for (const f of s.facts) out.set(f.idx, { ...f, section: s.heading });
      walk(s.children);
    }
  };
  walk(sections);
  return out;
}

// ---------------------------------------------------------------- The original page
// The uploaded file opened at a fact's page in a side sheet. One object URL per document per tab.
const sourceUrls = new Map<string, Promise<string>>();
const SourceContext = createContext<{ open: (page: number) => void } | null>(null);

export function SourceProvider({ documentId, children }: { documentId: string; children: ReactNode }) {
  const [page, setPage] = useState<number | null>(null);
  const open = useCallback((p: number) => setPage(p), []);
  return (
    <SourceContext.Provider value={{ open }}>
      {children}
      {page !== null && <SourceSheet documentId={documentId} page={page} onClose={() => setPage(null)} />}
    </SourceContext.Provider>
  );
}

function SourceSheet({ documentId, page, onClose }: { documentId: string; page: number; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);

  useEffect(() => {
    let alive = true;
    if (!sourceUrls.has(documentId)) sourceUrls.set(documentId, getSourceUrl(documentId));
    sourceUrls.get(documentId)!.then(
      (u) => alive && setUrl(u),
      (e: Error & { status?: number }) => {
        sourceUrls.delete(documentId); // a later upload may store it
        if (alive) setError({ status: e.status ?? 0, message: e.message });
      },
    );
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [documentId, onClose]);

  return (
    <Portal>
      <div className="fixed inset-0 z-50 overscroll-contain" role="dialog" aria-modal="true" aria-label={`Original document, page ${page}`}>
        <div className="absolute inset-0 bg-black/40 animate-fade" onClick={onClose} aria-hidden />
        <div className="absolute inset-y-0 right-0 flex w-full max-w-[780px] flex-col border-l border-rule-strong bg-sheet shadow-float [animation:source-in_320ms_var(--ease-drawer)_both]">
          <div className="flex items-baseline justify-between gap-4 border-b border-rule-strong px-6 py-4">
            <p className="font-serif text-[22px] leading-none">
              The original <span className="italic text-graphite">— page {page}</span>
            </p>
            <div className="flex items-baseline gap-5 text-[13px]">
              {url && (
                <a href={`${url}#page=${page}`} target="_blank" rel="noreferrer" className="ink-link text-graphite hover:text-ink">
                  New tab ↗
                </a>
              )}
              <button onClick={onClose} className="press font-medium text-ink" aria-label="Close">
                Close
              </button>
            </div>
          </div>
          <div className="relative flex-1 bg-paper-2">
            {!url && !error && (
              <p className="flex h-full items-center justify-center gap-2 text-[14px] text-graphite">
                <Spinner /> Opening the original…
              </p>
            )}
            {error && (
              <div className="mx-auto mt-20 max-w-sm px-6">
                <p className="font-serif text-[26px] italic leading-tight">
                  {error.status === 404 ? "The original isn’t on file for this volume." : "The original could not be opened."}
                </p>
                <p className="mt-3 text-[14px] text-graphite">
                  {error.status === 404
                    ? "It was uploaded before SmartQuiz kept originals. Upload the same file again from the Library: the textbook stays as it is and its pages open here."
                    : error.message}
                </p>
              </div>
            )}
            {url && <iframe key={page} title={`Original document, page ${page}`} src={`${url}#page=${page}`} className="absolute inset-0 h-full w-full" />}
          </div>
        </div>
        <style>{`@keyframes source-in{from{transform:translateX(100%)}}`}</style>
      </div>
    </Portal>
  );
}

/** "p. 37" — opens the original at that page when a SourceProvider is present, plain text otherwise. */
export function PageLink({ page, className = "" }: { page: number; className?: string }) {
  const ctx = useContext(SourceContext);
  if (!ctx) return <span className={cx("num", className)}>p.&nbsp;{page}</span>;
  return (
    <button onClick={() => ctx.open(page)} className={cx("num ink-link", className)} title={`Open page ${page} of the original`}>
      p.&nbsp;{page}
    </button>
  );
}

// ---------------------------------------------------------------- Citations
type Tone = "mark" | "seal" | "ink";

/** The citation marker: the fact's number in mono, set like a reference in running text. */
export function FactMark({ idx, active = false, tone = "mark" }: { idx: number; active?: boolean; tone?: Tone }) {
  const color = { mark: "text-mark", seal: "text-seal", ink: "text-ink" }[tone];
  return (
    <span
      translate="no"
      className={cx(
        "inline-flex items-baseline font-mono text-[11.5px] leading-none tracking-tight transition-colors duration-150",
        color,
        active ? "underline decoration-current decoration-[1.5px] underline-offset-[3px]" : "hover:underline hover:underline-offset-[3px]",
      )}
    >
      F{idx}
    </span>
  );
}

/** A quoted fact with its provenance: the serif text, then the fact number, page and section in the margin's voice. */
export function Evidence({ s, tone = "ink", className = "" }: { s: SourceOut; tone?: Tone; className?: string }) {
  const rule = { mark: "border-mark", seal: "border-seal", ink: "border-rule-strong" }[tone];
  return (
    <figure className={cx("border-l pl-5", rule, className)}>
      <blockquote className="font-serif text-[19px] leading-[1.45] text-ink">{s.text}</blockquote>
      <figcaption className="mt-1.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1 text-[12.5px] text-ash">
        <FactMark idx={s.idx} tone={tone === "ink" ? "ink" : tone} />
        <PageLink page={s.page} />
        <span className="min-w-0 truncate">{s.section}</span>
      </figcaption>
    </figure>
  );
}

/** Numbered footnotes under a passage: 1, 2, 3 — each a quoted fact with its page. */
export function Footnotes({ items, tone = "ink", start = 1, highlight }: { items: SourceOut[]; tone?: Tone; start?: number; highlight?: number | null }) {
  if (items.length === 0) return null;
  return (
    <ol className="space-y-3 border-t border-rule pt-4">
      {items.map((s, i) => (
        <li key={s.idx} id={`fn-${s.idx}`} className={cx("grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-1 transition-colors duration-300", highlight === s.idx && "bg-mark-soft/60")}>
          <span className="num pt-[3px] font-mono text-[11.5px] text-ash">{start + i}</span>
          <Evidence s={s} tone={tone} className="border-l-0 pl-0" />
        </li>
      ))}
    </ol>
  );
}

/** Citation markers in a row; one opens its quoted fact right underneath (height and opacity, 280ms). */
export function FactChips({ idxs, facts, label = "Sources", tone = "mark" }: { idxs: number[]; facts: Map<number, SourceOut> | null; label?: string; tone?: Tone }) {
  const [open, setOpen] = useState<number | null>(null);
  const [last, setLast] = useState<number | null>(null);
  if (idxs.length === 0) return null;
  const shownIdx = open ?? last;
  const shown = shownIdx === null ? null : facts?.get(shownIdx);
  const toggle = (idx: number) => {
    setLast(idx);
    setOpen(open === idx ? null : idx);
  };
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[12.5px] text-ash">{label}</span>
        {idxs.map((idx) => (
          <button key={idx} onClick={() => toggle(idx)} aria-expanded={open === idx} className="press" aria-label={`Fact ${idx}`}>
            <FactMark idx={idx} active={open === idx} tone={tone} />
          </button>
        ))}
      </div>
      <div className="disclose" data-open={open !== null}>
        <div>
          <div className="pt-3">
            {shown ? <Evidence s={shown} tone={tone} /> : shownIdx !== null && <p className="text-[13px] text-ash">Fact F{shownIdx} is not in the loaded textbook.</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
