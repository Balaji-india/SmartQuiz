"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useLoad } from "@/lib/use-load";
import { AuthedPage } from "@/components/shell";
import { Button, ChainBadge, Check, ErrorBox, ExplorerLink, Hash, Label, PageGhost, Words } from "@/components/ui";
import { PageLink, SourceProvider } from "@/components/facts";
import { createQuiz, getTextbook, registerDocument } from "@/lib/api";
import { cx, plural } from "@/lib/format";
import type { FactOut, SectionOut, TextbookOut } from "@/lib/types";

const STICKY = "top-[101px]"; // running head (56) + volume line (44) + its rule

function countFacts(s: SectionOut): number {
  return s.facts.length + s.children.reduce((n, c) => n + countFacts(c), 0);
}

/** Highlights every match of `q` in `text` (case-insensitive). */
function Marked({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig"));
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <mark key={i} className="bg-mark-soft px-0.5 text-ink">
            {p}
          </mark>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </>
  );
}

/** The sidenote for the selected fact: what it is about, where it was found, what to do with it. */
function Sidenote({ f, docId }: { f: FactOut; docId: string }) {
  return (
    <aside className="border-l border-mark pl-4 text-[13.5px] leading-snug animate-note">
      <p className="font-mono text-[11.5px] text-mark">F{f.idx}</p>
      <p className="mt-1.5 font-serif text-[18px] leading-tight text-ink">{f.concept}</p>
      <p className="mt-2 text-graphite">
        Found word for word on <PageLink page={f.page} className="text-ink" /> of the original, then confirmed by an independent model.
      </p>
      <Link href={`/documents/${docId}/chat?q=${encodeURIComponent(`Explain: ${f.concept}`)}`} className="mt-3 inline-block font-medium text-ink">
        <span className="ink-link">Ask about this</span> →
      </Link>
    </aside>
  );
}

function FactPara({ f, docId, selected, onSelect, q }: { f: FactOut; docId: string; selected: boolean; onSelect: () => void; q: string }) {
  return (
    <li id={`fact-${f.idx}`} className="grid scroll-mt-48 grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 xl:grid-cols-[3.5rem_minmax(0,40rem)_16rem] xl:gap-x-10">
      <span className={cx("num pt-[7px] text-right font-mono text-[11.5px] transition-colors duration-200", selected ? "text-mark" : "text-ash")} aria-hidden>
        {f.idx}
      </span>
      <button
        onClick={onSelect}
        aria-expanded={selected}
        aria-label={`Fact ${f.idx}: ${f.text}`}
        className={cx(
          "block self-start py-1 text-left font-serif text-[20px] leading-[1.55] text-ink transition-[background-color,box-shadow] duration-200 [font-variation-settings:'opsz'_16]",
          selected ? "bg-mark-soft/70 shadow-[-8px_0_0_var(--mark-soft),8px_0_0_var(--mark-soft)]" : "hover:bg-paper-2/70",
        )}
      >
        <Marked text={f.text} q={q} />
      </button>
      {/* Wide screens: the note sits in the right margin, level with its fact. Narrow: under it. */}
      {/* xl: the note takes no height, so the text keeps its rhythm and the note hangs in the empty margin. */}
      <div className="relative z-10 col-start-2 xl:col-start-3 xl:h-0">
        <div className="disclose xl:block xl:opacity-100" data-open={selected}>
          <div>{selected && <div className="pb-3 pt-2 xl:pt-1.5"><Sidenote f={f} docId={docId} /></div>}</div>
        </div>
      </div>
    </li>
  );
}

function Chapter({
  s,
  n,
  docId,
  selected,
  onSelect,
  q,
  visible,
}: {
  s: SectionOut;
  n: number | null;
  docId: string;
  selected: number | null;
  onSelect: (idx: number) => void;
  q: string;
  visible: (f: FactOut) => boolean;
}) {
  const facts = s.facts.filter(visible);
  const has = (x: SectionOut): boolean => x.facts.some(visible) || x.children.some(has);
  if (q && !has(s)) return null;
  const top = n !== null;
  return (
    <section
      id={`section-${s.id}`}
      data-section={s.id}
      data-heading={s.heading}
      className={cx("scroll-mt-48", top ? "pt-20 first:pt-6 [contain-intrinsic-size:auto_1200px] [content-visibility:auto]" : "pt-10")}
    >
      {top ? (
        <header className="mb-8 grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 border-t border-rule-strong pt-6 xl:grid-cols-[3.5rem_minmax(0,40rem)_16rem] xl:gap-x-10">
          <span className="num text-right font-serif text-[15px] italic text-ash">{s.page_start}</span>
          <div>
            <p className="num font-serif text-[88px] font-light leading-[0.8] tracking-[-0.04em] text-mark [font-variation-settings:'opsz'_72]">{n}</p>
            <h2 className="mt-4 font-serif text-[40px] leading-[1.02] tracking-[-0.025em] text-ink [font-variation-settings:'opsz'_60]">{s.heading}</h2>
            <p className="mt-3 text-[13px] text-ash">
              {plural(countFacts(s), "fact")} · {s.page_end !== s.page_start ? `pages ${s.page_start}–${s.page_end}` : `page ${s.page_start}`}
            </p>
          </div>
        </header>
      ) : (
        <header className="mb-3 grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 xl:grid-cols-[3.5rem_minmax(0,40rem)_16rem] xl:gap-x-10">
          <span className="num pt-2 text-right font-mono text-[11px] text-ash">p.{s.page_start}</span>
          <h3 className="font-serif text-[25px] italic leading-tight tracking-[-0.01em] text-ink">{s.heading}</h3>
        </header>
      )}
      {facts.length > 0 && (
        <ol className="space-y-1">
          {facts.map((f) => (
            <FactPara key={f.idx} f={f} docId={docId} selected={selected === f.idx} onSelect={() => onSelect(f.idx)} q={q} />
          ))}
        </ol>
      )}
      {s.children.map((c) => (
        <Chapter key={c.id} s={c} n={null} docId={docId} selected={selected} onSelect={onSelect} q={q} visible={visible} />
      ))}
    </section>
  );
}

function Textbook() {
  const { id } = useParams<{ id: string }>();
  const focus = useSearchParams().get("section");
  const router = useRouter();
  const { data: book, error, reload, setData: setBook } = useLoad<TextbookOut>(() => getTextbook(id), id, "textbook");
  const [selected, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState<string>("");
  const [starting, setStarting] = useState(false);
  const [registering, setRegistering] = useState(false);
  const [withShort, setWithShort] = useState(true); // SPEC 9.7: 2 of the 10 questions are short answers
  const [actionError, setActionError] = useState<string | null>(null);
  const reading = useRef<HTMLDivElement>(null);

  const q = query.trim();
  const visible = useMemo(() => {
    const needle = q.toLowerCase();
    return (f: FactOut) => !needle || f.text.toLowerCase().includes(needle) || f.concept.toLowerCase().includes(needle) || `f${f.idx}` === needle || String(f.idx) === needle;
  }, [q]);
  const matches = useMemo(() => {
    if (!book || !q) return 0;
    const walk = (l: SectionOut[]): number => l.reduce((n, s) => n + s.facts.filter(visible).length + walk(s.children), 0);
    return walk(book.sections);
  }, [book, q, visible]);

  const jump = (sid: number) => document.getElementById(`section-${sid}`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  useEffect(() => {
    if (!book || !focus) return;
    const t = setTimeout(() => document.getElementById(`section-${focus}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    return () => clearTimeout(t);
  }, [book, focus]);

  // The reading bar names the section being read: the last heading above the upper third of the screen.
  useEffect(() => {
    if (!book) return;
    const nodes = Array.from(reading.current?.querySelectorAll<HTMLElement>("[data-section]") ?? []);
    const obs = new IntersectionObserver(
      (entries) => {
        const top = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setCurrent((top.target as HTMLElement).dataset.heading ?? "");
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    nodes.forEach((n) => obs.observe(n));
    return () => obs.disconnect();
  }, [book, q]);

  const start = async () => {
    setStarting(true);
    setActionError(null);
    try {
      const quiz = await createQuiz(id, 10, 600, "practice", withShort ? 2 : 0);
      router.push(`/quiz/${quiz.id}`);
    } catch (e) {
      setActionError((e as Error).message);
      setStarting(false);
    }
  };

  const retryRegister = async () => {
    setRegistering(true);
    setActionError(null);
    try {
      const doc = await registerDocument(id);
      if (book) setBook({ ...book, document: doc });
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setRegistering(false);
    }
  };

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!book) return <PageGhost label="Opening the volume…" />;
  const doc = book.document;

  return (
    <SourceProvider documentId={id}>
      {/* Title page */}
      <header className="grid gap-10 pb-16 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-16">
        <div>
          <Label>Volume · textbook</Label>
          <h1 className="mt-5 break-words font-serif text-[52px] leading-[0.92] tracking-[-0.035em] [font-variation-settings:'opsz'_72] sm:text-[96px]">
            <Words>{doc.filename}</Words>
          </h1>
          <p className="mt-7 max-w-[38rem] font-serif text-[21px] leading-[1.45] text-graphite animate-enter [animation-delay:200ms]">
            <span className="text-ink">{plural(doc.fact_count, "verified fact")}</span> in {plural(doc.sections_count, "section")}. {doc.facts_dropped} quotations could not
            be found on their page and {doc.facts_unfaithful} facts did not match their quotation; all were left out.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4 animate-enter [animation-delay:280ms]">
            <Button size="lg" onClick={start} busy={starting}>
              {starting ? "Setting a verified examination…" : "Sit an examination →"}
            </Button>
            <Check checked={withShort} onChange={setWithShort}>
              With two short answers
            </Check>
          </div>
          {actionError && (
            <div className="mt-5">
              <ErrorBox message={actionError} />
            </div>
          )}
        </div>
        <aside className="self-end border-t border-rule-strong pt-4 text-[13px] animate-enter [animation-delay:340ms]">
          <Label>Imprint</Label>
          <dl className="mt-3 space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-graphite">Fact root</dt>
              <dd className="min-w-0">{doc.fact_root ? <Hash value={doc.fact_root} /> : "—"}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-graphite">Registered</dt>
              <dd>
                <ChainBadge status={doc.chain_status} />
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-graphite">Transaction</dt>
              <dd>
                {doc.explorer_url ? (
                  <ExplorerLink url={doc.explorer_url}>Polygon Amoy</ExplorerLink>
                ) : doc.chain_status === "offline" ? (
                  <Button variant="text" size="sm" onClick={retryRegister} busy={registering}>
                    {registering ? "Registering…" : "Retry registration"}
                  </Button>
                ) : (
                  "—"
                )}
              </dd>
            </div>
          </dl>
        </aside>
      </header>

      {/* Contents, set with leader dots and folios. */}
      <section aria-labelledby="contents" className="border-t-[3px] border-double border-rule-strong pt-6">
        <h2 id="contents" className="font-serif text-[30px] italic leading-none">
          Contents
        </h2>
        <ol className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-1 md:grid-cols-2">
          {book.sections.map((s, i) => (
            <li key={s.id}>
              <button onClick={() => jump(s.id)} className="group flex w-full items-baseline py-1.5 text-left">
                <span className="num w-8 shrink-0 font-serif text-[15px] text-mark">{i + 1}</span>
                <span className="min-w-0 truncate font-serif text-[18px] text-ink group-hover:underline group-hover:underline-offset-4">{s.heading}</span>
                <span className="leader" aria-hidden />
                <span className="num shrink-0 font-mono text-[12px] text-ash">{s.page_start}</span>
              </button>
            </li>
          ))}
        </ol>
      </section>

      {/* The reading bar: where you are, and search. */}
      <div className={cx("sticky z-20 mt-16 border-y border-rule bg-paper", STICKY)}>
        <div className="flex items-center gap-6 py-2.5">
          <p className="hidden min-w-0 flex-1 truncate font-serif text-[16px] italic text-graphite sm:block" aria-live="off">
            {current || "Reading"}
          </p>
          <label className="relative block w-full sm:w-80">
            <span className="sr-only">Search this volume</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${doc.fact_count} facts or a number…`}
              autoComplete="off"
              className="h-9 w-full border-0 bg-transparent pr-24 text-[14px] outline-none placeholder:text-ash"
            />
            {q && (
              <span className="absolute right-0 top-1/2 flex -translate-y-1/2 items-baseline gap-3 text-[12.5px]">
                <span className="num text-graphite">{plural(matches, "match", "matches")}</span>
                <button onClick={() => setQuery("")} className="press font-medium text-ink">
                  Clear
                </button>
              </span>
            )}
          </label>
        </div>
      </div>

      <article ref={reading} className="pb-8">
        {q && matches === 0 ? (
          <p className="py-20 text-center font-serif text-[26px] italic text-graphite">No fact in this volume mentions “{q}”.</p>
        ) : (
          book.sections.map((s, i) => (
            <Chapter key={s.id} s={s} n={i + 1} docId={id} selected={selected} onSelect={(idx) => setSelected(selected === idx ? null : idx)} q={q} visible={visible} />
          ))
        )}
        <p className="mt-20 border-t border-rule-strong pt-4 text-center font-serif text-[16px] italic text-ash">
          End of volume · {plural(doc.fact_count, "fact")}, each one hashed into the fact root
        </p>
      </article>
    </SourceProvider>
  );
}

export function DocumentView() {
  return (
    <AuthedPage>
      <Textbook />
    </AuthedPage>
  );
}
