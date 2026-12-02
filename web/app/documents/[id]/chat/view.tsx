"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AuthedPage } from "@/components/shell";
import { Button, ErrorBox, Label, PageHead, Spinner } from "@/components/ui";
import { Footnotes, SourceProvider, factIndex } from "@/components/facts";
import { getMastery, getTextbook, sendChat } from "@/lib/api";
import { cx } from "@/lib/format";
import { useLoad } from "@/lib/use-load";
import type { ChatOut, MasteryOut, SourceOut, TextbookOut } from "@/lib/types";

type Turn = { question: string; reply: ChatOut | null; error?: string };
type Citation = ChatOut["citations"][number];

/** The answer as scholarly prose: each [F214] becomes a superscript note number tied to the sources column. */
function Prose({ answer, citations, active, onCite }: { answer: string; citations: Citation[]; active: number | null; onCite: (idx: number) => void }) {
  const order = new Map(citations.map((c, i) => [c.idx, i + 1]));
  const parts = answer.split(/(\[[^\[\]]*\])/g);
  return (
    <p className="font-serif text-[21px] leading-[1.55] text-ink [font-variation-settings:'opsz'_16]">
      {parts.map((part, i) => {
        const refs = part.startsWith("[") ? [...part.matchAll(/F(\d+)/g)].map((m) => Number(m[1])) : [];
        if (!refs.length || !refs.every((r) => order.has(r))) return <Fragment key={i}>{part}</Fragment>;
        return (
          <sup key={i} className="ml-px">
            {refs.map((r, k) => (
              <Fragment key={r}>
                {k > 0 && <span className="text-ash">,</span>}
                <button
                  onClick={() => onCite(r)}
                  className={cx("num px-[1px] font-mono text-[12px] transition-colors", active === r ? "text-ink underline underline-offset-2" : "text-mark hover:text-ink")}
                  aria-label={`Source ${order.get(r)}: fact ${r}`}
                >
                  {order.get(r)}
                </button>
              </Fragment>
            ))}
          </sup>
        );
      })}
    </p>
  );
}

function Inquiry() {
  const { id } = useParams<{ id: string }>();
  const preset = useSearchParams().get("q") ?? "";
  const { data: book } = useLoad<TextbookOut>(() => getTextbook(id), id, "textbook");
  const { data: mastery } = useLoad<MasteryOut>(() => getMastery(id), id, "mastery");
  const facts = useMemo(() => (book ? factIndex(book.sections) : null), [book]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [message, setMessage] = useState(preset);
  const [busy, setBusy] = useState(false);
  const [focusTurn, setFocusTurn] = useState<number | null>(null);
  const [focusFact, setFocusFact] = useState<number | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  // Openings from the reader's own data: weakest concepts first, else the first chapters.
  const openings = useMemo(() => {
    const weak = (mastery?.concepts ?? []).filter((c) => c.status === "weak" || c.status === "learning").slice(0, 3).map((c) => `Explain ${c.concept}`);
    if (weak.length) return weak;
    return (book?.sections ?? []).slice(0, 3).map((s) => `What does “${s.heading}” cover?`);
  }, [mastery, book]);

  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    setMessage("");
    setBusy(true);
    const index = turns.length;
    setTurns((t) => [...t, { question, reply: null }]);
    setFocusTurn(index);
    setFocusFact(null);
    try {
      const reply = await sendChat(id, question);
      setTurns((t) => t.map((turn, k) => (k === index ? { question, reply } : turn)));
    } catch (err) {
      setTurns((t) => t.map((turn, k) => (k === index ? { question, reply: null, error: (err as Error).message } : turn)));
    } finally {
      setBusy(false);
      box.current?.focus();
    }
  };
  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    ask(message);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      ask(message);
    }
  };

  const shown = focusTurn !== null ? turns[focusTurn] : null;
  const sources: SourceOut[] = shown?.reply && !shown.reply.abstained ? shown.reply.citations.map((c) => ({ ...c, section: facts?.get(c.idx)?.section ?? "" })) : [];
  const cite = (turn: number, idx: number) => {
    setFocusTurn(turn);
    setFocusFact(idx);
    setTimeout(() => document.getElementById(`fn-${idx}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 40);
  };

  return (
    <SourceProvider documentId={id}>
      <PageHead
        title="Inquiry"
        size="md"
        dek={
          <>
            Questions answered only from <span className="text-ink">{book?.document.filename ?? "your notes"}</span>, every claim footnoted to the fact it rests on. Where the notes are silent, the
            answer says so.
          </>
        }
      />

      <div className="grid gap-x-16 gap-y-12 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          {turns.length === 0 && (
            <div className="border-t border-rule-strong pt-5">
              <Label>Begin with a weak spot</Label>
              <ol className="mt-4 space-y-2">
                {openings.map((s, i) => (
                  <li key={s}>
                    <button onClick={() => ask(s)} className="group grid grid-cols-[2rem_minmax(0,1fr)] items-baseline text-left font-serif text-[22px] leading-snug">
                      <span className="italic text-mark">{"abc"[i]}.</span>
                      <span className="ink-link text-ink">{s}</span>
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}

          <div className="space-y-0">
            {turns.map((t, i) => (
              <section key={i} className={cx("border-t border-rule-strong py-8 animate-enter", focusTurn === i && "border-t-mark")} aria-label={`Inquiry ${i + 1}`}>
                <div className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2">
                  <span className="smallcaps pt-2 text-ash">Q.</span>
                  <p className="font-serif text-[24px] italic leading-snug text-ink">{t.question}</p>
                </div>
                <div className="mt-6 grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-2">
                  <span className="smallcaps pt-2.5 text-ash">A.</span>
                  <div className="min-w-0">
                    {!t.reply && !t.error && (
                      <p className="flex items-center gap-2 pt-1.5 text-[14px] text-graphite">
                        <Spinner /> Searching your facts…
                      </p>
                    )}
                    {t.error && <ErrorBox message={t.error} />}
                    {t.reply && !t.reply.abstained && (
                      <>
                        <Prose answer={t.reply.answer} citations={t.reply.citations} active={focusTurn === i ? focusFact : null} onCite={(idx) => cite(i, idx)} />
                        <button onClick={() => setFocusTurn(i)} className="mt-3 text-[12.5px] text-ash hover:text-ink">
                          {t.reply.citations.length} {t.reply.citations.length === 1 ? "source" : "sources"} · closest match <span className="num">{t.reply.best_similarity.toFixed(2)}</span>
                        </button>
                        {/* Narrow screens: the notes follow the answer. */}
                        <div className="mt-5 xl:hidden">
                          <Footnotes items={t.reply.citations.map((c) => ({ ...c, section: facts?.get(c.idx)?.section ?? "" }))} />
                        </div>
                      </>
                    )}
                    {t.reply && t.reply.abstained && (
                      <div>
                        <p className="font-serif text-[22px] leading-snug text-ink">
                          No entry in your material.{" "}
                          <span className="text-graphite">
                            The closest fact scored <span className="num">{t.reply.best_similarity.toFixed(2)}</span>, below the threshold, so nothing is guessed.
                          </span>
                        </p>
                        {t.reply.nearest_sections.length > 0 && (
                          <p className="mt-3 font-serif text-[19px] text-graphite">
                            <span className="italic">See </span>
                            {t.reply.nearest_sections.map((s, k) => (
                              <Fragment key={s.id}>
                                {k > 0 && <span className="italic">; </span>}
                                <Link href={`/documents/${id}?section=${s.id}`} className="ink-link text-ink">
                                  {s.heading}
                                </Link>
                              </Fragment>
                            ))}
                            .
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            ))}
            <div ref={end} />
          </div>

          <form onSubmit={onSubmit} className="sticky bottom-0 mt-6 border-t-2 border-rule-strong bg-paper pb-5 pt-4">
            <div className="flex items-end gap-4">
              <label className="min-w-0 flex-1">
                <span className="sr-only">Your question</span>
                <textarea
                  ref={box}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  onKeyDown={onKey}
                  rows={1}
                  maxLength={1000}
                  placeholder="Put a question to your notes…"
                  className="max-h-40 min-h-11 w-full resize-none bg-transparent py-2 font-serif text-[21px] italic outline-none placeholder:text-ash [field-sizing:content]"
                />
              </label>
              <Button type="submit" busy={busy} disabled={!message.trim()}>
                Ask →
              </Button>
            </div>
            <p className="mt-1 text-[12px] text-ash">Enter to ask · Shift + Enter for a new line</p>
          </form>
        </div>

        <aside className="hidden xl:block">
          <div className="sticky top-[120px]">
            <Label>Sources</Label>
            <p className="mt-2 text-[13px] text-graphite">The facts behind the selected answer, quoted from the volume, numbered as in the text.</p>
            <div className="mt-5 max-h-[calc(100vh-14rem)] overflow-y-auto pr-1 scrollbar-thin">
              {sources.length === 0 ? (
                <p className="border-t border-rule pt-4 font-serif text-[18px] italic text-ash">
                  {shown?.reply?.abstained ? "No fact was close enough; nothing is cited." : "Ask a question; its sources are set here."}
                </p>
              ) : (
                <Footnotes items={sources} highlight={focusFact} />
              )}
            </div>
          </div>
        </aside>
      </div>
    </SourceProvider>
  );
}

export function ChatView() {
  return (
    <AuthedPage>
      <Inquiry />
    </AuthedPage>
  );
}
