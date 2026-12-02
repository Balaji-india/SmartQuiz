"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { clearLoadCache, useLoad } from "@/lib/use-load";
import { AuthedPage } from "@/components/shell";
import { Button, CountUp, DoubleRule, ErrorBox, Go, Label, Notice, PageGhost, Words } from "@/components/ui";
import { FactChips, SourceProvider, factIndex, type FactRef } from "@/components/facts";
import { MasteryBar, MasteryLegend, STATUS, inkFor } from "@/components/mastery";
import { claimBadge, createRevision, getMastery, getRevision, getTextbook, listBadges } from "@/lib/api";
import { cx, dateTime, plural } from "@/lib/format";
import type { BadgeOut, ConceptMastery, MasteryOut, RevisionNote, RevisionOut, SectionOut, TextbookOut } from "@/lib/types";

const PAGE = 20;

function flatten(sections: SectionOut[]): SectionOut[] {
  return sections.flatMap((s) => [s, ...flatten(s.children)]);
}

/** The atlas: every concept as one square, grouped by the section it belongs to, shaded by how sure we are. */
function Atlas({ groups, selected, onSelect }: { groups: { id: number; heading: string; concepts: ConceptMastery[] }[]; selected: string | null; onSelect: (c: ConceptMastery) => void }) {
  return (
    <div className="space-y-1.5">
      {groups.map((g, gi) => (
        <div
          key={g.id}
          className="grid grid-cols-1 gap-x-6 gap-y-1 border-b border-rule pb-1.5 sm:grid-cols-[13rem_minmax(0,1fr)] [animation:atlas-in_520ms_var(--ease-out)_backwards]"
          style={{ animationDelay: `${Math.min(gi * 22, 600)}ms` }}
        >
          <p className="truncate pt-0.5 text-[12.5px] text-graphite" title={g.heading}>
            {g.heading}
          </p>
          <div className="flex flex-wrap gap-[3px]">
            {g.concepts.map((c) => (
              <button
                key={c.concept}
                onClick={() => onSelect(c)}
                title={`${c.concept} — ${STATUS[c.status].label}${c.status !== "untested" ? `, ${Math.round(c.p_mastery * 100)}%` : ""}`}
                aria-label={`${c.concept}: ${STATUS[c.status].label}`}
                aria-pressed={selected === c.concept}
                className={cx("h-[15px] w-[15px] transition-transform duration-150 hover:scale-[1.35]", selected === c.concept && "outline-2 outline-offset-2 outline-mark")}
                style={inkFor(c.status, c.p_mastery)}
              />
            ))}
          </div>
        </div>
      ))}
      <style>{`@keyframes atlas-in{from{opacity:0;transform:translateY(6px)}}`}</style>
    </div>
  );
}

function Detail({
  c,
  facts,
  badge,
  onRevise,
  revising,
  onClaim,
  claiming,
}: {
  c: ConceptMastery;
  facts: Map<number, FactRef> | null;
  badge: BadgeOut | null;
  onRevise: (concept: string) => void;
  revising: string | null;
  onClaim: (concept: string) => void;
  claiming: string | null;
}) {
  const value = Math.round(c.p_mastery * 100);
  return (
    <div key={c.concept} className="border-t-2 border-rule-strong pt-4 animate-note">
      <Label>{STATUS[c.status].label}</Label>
      <h3 className="mt-2 font-serif text-[30px] leading-[1.05] tracking-[-0.015em]">{c.concept}</h3>
      <p className="mt-1 text-[13px] text-graphite">{c.section}</p>
      <div className="mt-5 flex items-end gap-4">
        <p className={cx("num font-serif text-[64px] leading-[0.8] tracking-[-0.04em]", c.status === "weak" ? "text-mark" : "text-ink")}>
          {c.status === "untested" ? "—" : value}
          {c.status !== "untested" && <span className="text-[24px] text-ash">%</span>}
        </p>
        <p className="pb-1 text-[13px] text-graphite">
          {c.status === "untested" ? "not yet examined" : `sure you know it · answered ${c.answered}×`}
        </p>
      </div>
      <div className="mt-5">
        <FactChips idxs={c.fact_idxs} facts={facts} />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-4">
        {(c.status === "weak" || c.status === "learning") && (
          <Button size="sm" onClick={() => onRevise(c.concept)} busy={revising === c.concept} disabled={revising !== null}>
            {revising === c.concept ? "Writing notes…" : "Write revision notes"}
          </Button>
        )}
        {c.status === "mastered" &&
          (c.badge_id ? (
            <Go href={badge?.token_id != null ? `/verify?badge=${badge.token_id}` : "/profile"}>Certificate{badge?.token_id != null ? ` No. ${badge.token_id}` : ""} · verify</Go>
          ) : (
            <Button size="sm" variant="mark" onClick={() => onClaim(c.concept)} busy={claiming === c.concept} disabled={claiming !== null}>
              {claiming === c.concept ? "Minting on Polygon Amoy…" : "Claim the certificate"}
            </Button>
          ))}
      </div>
    </div>
  );
}

function Note({ note, facts }: { note: RevisionNote; facts: Map<number, FactRef> | null }) {
  return (
    <article className="grid gap-x-12 gap-y-3 border-t border-rule py-8 animate-enter lg:grid-cols-[13rem_minmax(0,44rem)]">
      <div>
        <p className="text-[12.5px] text-ash">{dateTime(note.created_at)}</p>
        {note.dropped > 0 && <p className="mt-1 text-[12.5px] text-ash">{plural(note.dropped, "sentence")} struck by the grounding check</p>}
      </div>
      <div>
        <h3 className="font-serif text-[28px] leading-tight tracking-[-0.015em]">{note.concept}</h3>
        {note.sentences.length === 0 ? (
          <p className="mt-3 font-serif text-[19px] italic text-graphite">Every sentence failed the grounding check, so none is printed. Try again later.</p>
        ) : (
          <div className="mt-4 space-y-4">
            {note.sentences.map((s, i) => (
              <div key={i}>
                <p className="font-serif text-[20px] leading-[1.5] text-ink">{s.text}</p>
                <div className="mt-1">
                  <FactChips idxs={s.fact_idxs} facts={facts} label="Cited" tone="ink" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

function Mastery() {
  const { id } = useParams<{ id: string }>();
  const { data: m, error, reload } = useLoad<MasteryOut>(() => getMastery(id), id, "mastery");
  const { data: book } = useLoad<TextbookOut>(() => getTextbook(id), id, "textbook");
  const { data: loadedNotes, error: notesError, reload: reloadNotes } = useLoad<RevisionOut>(() => getRevision(id), id);
  const { data: badges, reload: reloadBadges } = useLoad<BadgeOut[]>(listBadges, id);
  const [generated, setGenerated] = useState<RevisionOut | null>(null);
  const [revising, setRevising] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimed, setClaimed] = useState<BadgeOut | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const facts = useMemo(() => (book ? factIndex(book.sections) : null), [book]);

  const groups = useMemo(() => {
    if (!m) return [];
    const order = book ? flatten(book.sections).map((s) => s.id) : [];
    const map = new Map<number, { id: number; heading: string; concepts: ConceptMastery[] }>();
    for (const c of m.concepts) {
      if (!map.has(c.section_id)) map.set(c.section_id, { id: c.section_id, heading: c.section, concepts: [] });
      map.get(c.section_id)!.concepts.push(c);
    }
    const list = [...map.values()];
    if (order.length) list.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
    return list;
  }, [m, book]);

  const claim = async (concept: string) => {
    setClaiming(concept);
    setClaimError(null);
    setClaimed(null);
    try {
      // Anchors this learner's unanchored results first, then mints (SPEC 9.9); takes a few block times.
      setClaimed(await claimBadge(id, concept));
      clearLoadCache("home");
      reload();
      reloadBadges();
    } catch (e) {
      setClaimError(`${concept}: ${(e as Error).message}`);
    } finally {
      setClaiming(null);
    }
  };

  const revise = async (concept: string | null) => {
    setRevising(concept ?? "weakest");
    setActionError(null);
    try {
      setGenerated(await createRevision(id, concept ? [concept] : null));
      reloadNotes();
      setTimeout(() => document.getElementById("notes")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setRevising(null);
    }
  };

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!m) return <PageGhost label="Drawing the atlas…" />;

  const notes = loadedNotes ?? generated;
  const revisable = m.summary.weak + m.summary.learning > 0;
  const total = m.summary.weak + m.summary.learning + m.summary.untested + m.summary.mastered;
  const tested = m.concepts.filter((c) => c.status !== "untested").sort((a, b) => a.p_mastery - b.p_mastery);
  const current = m.concepts.find((c) => c.concept === picked) ?? tested[0] ?? m.concepts[0];

  return (
    <SourceProvider documentId={id}>
      <header className="pb-12">
        <Label>Mastery · an atlas of every concept</Label>
        <h1 className="mt-5 font-serif text-[52px] leading-[0.92] tracking-[-0.035em] [font-variation-settings:'opsz'_72] sm:text-[92px]">
          <Words>{`${m.summary.mastered} of ${total} concepts mastered.`}</Words>
        </h1>
        <p className="mt-6 max-w-[42rem] font-serif text-[21px] leading-[1.45] text-graphite animate-enter [animation-delay:200ms]">
          {tested.length === 0 ? (
            "No concept has been examined yet. Sit an examination and the atlas begins to fill."
          ) : (
            <>
              Of the <span className="text-ink">{tested.length}</span> concepts you have been examined on, <span className="text-ink">{m.summary.learning}</span> are being learned and{" "}
              <span className="text-mark">{m.summary.weak}</span> are weak. Each square below is one concept; the darker it is, the surer we are you know it (Bayesian knowledge tracing).
            </>
          )}
        </p>
      </header>

      {claimed && (
        <div className="mb-8">
          <Notice tone="seal" title={`Certificate No. ${claimed.token_id} minted for “${claimed.concept}”.`}>
            Sent to {claimed.custodial ? "your custodial address" : "your wallet"}.{" "}
            <Link href={`/verify?badge=${claimed.token_id}`} className="ink-link text-ink">
              Verify it
            </Link>{" "}
            ·{" "}
            <Link href="/profile" className="ink-link text-ink">
              Your credentials
            </Link>
          </Notice>
        </div>
      )}
      {claimError && (
        <div className="mb-8">
          <ErrorBox message={claimError} />
        </div>
      )}

      <DoubleRule />
      <div className="flex flex-col gap-4 py-5 lg:flex-row lg:items-center lg:justify-between">
        <MasteryLegend summary={m.summary} />
        <MasteryBar summary={m.summary} className="lg:max-w-sm" height="h-[6px]" />
      </div>

      <div className="grid gap-x-14 gap-y-10 border-t border-rule pt-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-label="Atlas of concepts">
          <Atlas groups={groups} selected={current?.concept ?? null} onSelect={(c) => setPicked(c.concept)} />
        </section>
        <aside className="xl:sticky xl:top-[120px] xl:self-start">
          {current && <Detail c={current} facts={facts} badge={badges?.find((b) => b.id === current.badge_id) ?? null} onRevise={revise} revising={revising} onClaim={claim} claiming={claiming} />}
        </aside>
      </div>

      {tested.length > 0 && (
        <section className="mt-24" aria-labelledby="register">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule-strong pb-3">
            <h2 id="register" className="font-serif text-[34px] leading-none tracking-[-0.02em]">
              Register of examined concepts
            </h2>
            <span className="text-[13px] text-ash">weakest first</span>
          </div>
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-rule">
                <th className="smallcaps py-2 font-medium text-ash">Concept</th>
                <th className="smallcaps hidden py-2 font-medium text-ash md:table-cell">Section</th>
                <th className="smallcaps hidden w-20 py-2 text-right font-medium text-ash sm:table-cell">Answered</th>
                <th className="smallcaps w-44 py-2 text-right font-medium text-ash">Sure</th>
              </tr>
            </thead>
            <tbody>
              {tested.slice(0, limit).map((c) => (
                <tr key={c.concept} className="group border-b border-rule">
                  <td className="py-3 pr-4 align-baseline">
                    <button onClick={() => setPicked(c.concept)} className="text-left font-serif text-[18px] text-ink group-hover:underline group-hover:underline-offset-4">
                      {c.concept}
                    </button>
                  </td>
                  <td className="hidden py-3 pr-4 align-baseline text-[13px] text-graphite md:table-cell">{c.section}</td>
                  <td className="num hidden py-3 text-right align-baseline font-mono text-[12.5px] text-graphite sm:table-cell">{c.answered}</td>
                  <td className="py-3 align-baseline">
                    <span className="flex items-center justify-end gap-3">
                      <span className="h-px w-20 bg-rule">
                        <span className={cx("block h-px origin-left", c.status === "weak" ? "bg-mark" : "bg-ink")} style={{ transform: `scaleX(${c.p_mastery})` }} />
                      </span>
                      <span className={cx("num w-10 text-right font-mono text-[12.5px]", c.status === "weak" ? "text-mark" : "text-ink")}>{Math.round(c.p_mastery * 100)}%</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {tested.length > limit && (
            <button onClick={() => setLimit((l) => l + PAGE)} className="mt-4 text-[14px] font-medium text-ink underline underline-offset-4">
              {Math.min(PAGE, tested.length - limit)} more of {tested.length - limit}
            </button>
          )}
        </section>
      )}

      <section id="notes" className="mt-24 scroll-mt-32" aria-labelledby="notes-title">
        <div className="flex flex-col gap-5 border-b border-rule-strong pb-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 id="notes-title" className="font-serif text-[34px] leading-none tracking-[-0.02em]">
              Revision notes
            </h2>
            <p className="mt-3 max-w-xl text-[14px] text-graphite">Written only from your facts. Every sentence cites them and passed the grounding check; a sentence that did not is struck.</p>
          </div>
          <Button onClick={() => revise(null)} busy={revising === "weakest"} disabled={revising !== null || !revisable}>
            {revising === "weakest" ? "Writing…" : "Notes for my 3 weakest concepts"}
          </Button>
        </div>
        {!revisable && <p className="mt-4 text-[13px] text-ash">Notes are written for weak or learning concepts. Sit an examination first.</p>}
        {actionError && (
          <div className="mt-4">
            <ErrorBox message={actionError} />
          </div>
        )}
        {notesError && (
          <div className="mt-4">
            <ErrorBox message={notesError} onRetry={reloadNotes} />
          </div>
        )}
        {notes && notes.notes.length > 0 ? (
          notes.notes.map((n) => <Note key={n.concept + n.created_at} note={n} facts={facts} />)
        ) : (
          notes && <p className="py-8 font-serif text-[19px] italic text-graphite">No notes yet.</p>
        )}
        {notes && notes.notes.length > 0 && (
          <p className="mt-2 text-[12.5px] text-ash">
            <CountUp value={notes.notes.reduce((n, x) => n + x.sentences.length, 0)} /> sentences in print, every one cited.
          </p>
        )}
      </section>
    </SourceProvider>
  );
}

export function MasteryView() {
  return (
    <AuthedPage>
      <Mastery />
    </AuthedPage>
  );
}
