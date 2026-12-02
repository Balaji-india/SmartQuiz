"use client";

import Link from "next/link";
import { useMemo, type ReactNode } from "react";
import { AuthedPage } from "@/components/shell";
import { ButtonLink, CountUp, DoubleRule, Empty, ErrorBox, Go, Label, PageGhost, Status, Words } from "@/components/ui";
import { MasteryBar } from "@/components/mastery";
import { getMastery, getReviewSummary, listAttempts, listDocuments } from "@/lib/api";
import { cx, dayKey, duration, pct, plural, relativeTime } from "@/lib/format";
import { useLoad, useMe } from "@/lib/use-load";
import type { AttemptSummaryOut, ConceptMastery, DocumentOut, MasteryOut, ReviewSummaryOut } from "@/lib/types";

type DocState = { doc: DocumentOut; review: ReviewSummaryOut | null; mastery: MasteryOut | null };
type Home = { docs: DocumentOut[]; perDoc: DocState[]; attempts: AttemptSummaryOut[] };

async function loadHome(): Promise<Home> {
  const [docs, attempts] = await Promise.all([listDocuments(), listAttempts(200)]);
  const ready = docs.filter((d) => d.status === "ready");
  const perDoc = await Promise.all(
    ready.map((doc) =>
      Promise.all([getReviewSummary(doc.id), getMastery(doc.id)]).then(
        ([review, mastery]) => ({ doc, review, mastery }),
        () => ({ doc, review: null, mastery: null }),
      ),
    ),
  );
  return { docs, perDoc, attempts };
}

/** Twenty-eight days as a row of ticks: a tick's height is the number of examinations that day. */
function Ticks({ attempts }: { attempts: AttemptSummaryOut[] }) {
  const { days, active } = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of attempts) {
      const k = dayKey(new Date(a.created_at));
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
    const today = new Date();
    today.setHours(12, 0, 0, 0);
    const list = Array.from({ length: 28 }, (_, i) => {
      const d = new Date(today);
      d.setDate(today.getDate() - (27 - i));
      return { key: dayKey(d), date: d, n: counts.get(dayKey(d)) ?? 0 };
    });
    return { days: list, active: list.filter((d) => d.n > 0).length };
  }, [attempts]);
  const max = Math.max(1, ...days.map((d) => d.n));
  return (
    <div>
      <div className="flex h-14 items-end gap-[5px]" role="img" aria-label={`Examinations on ${active} of the last 28 days`}>
        {days.map((d, i) => (
          <span
            key={d.key}
            title={`${d.date.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}: ${d.n}`}
            className={cx("w-[3px] origin-bottom [animation:tick-up_600ms_var(--ease-out)_backwards]", d.n ? "bg-ink" : "bg-rule")}
            style={{ height: d.n ? `${30 + (70 * d.n) / max}%` : "18%", animationDelay: `${200 + i * 18}ms` }}
          />
        ))}
      </div>
      <p className="mt-2 text-[12.5px] text-ash">
        <span className="num text-ink">{active}</span> of the last 28 days
      </p>
      <style>{`@keyframes tick-up{from{transform:scaleY(0)}}`}</style>
    </div>
  );
}

function Column({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return (
    <section className={cx("min-w-0 pt-5 lg:px-8 lg:first:pl-0 lg:last:pr-0", className)}>
      <Label as="h2">{label}</Label>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Front() {
  const { data: me } = useMe();
  const { data, error, reload } = useLoad<Home>(loadHome, "home", "home");

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <PageGhost label="Setting the front page…" />;

  const { docs, perDoc, attempts } = data;
  const facts = perDoc.reduce((n, d) => n + d.doc.fact_count, 0);
  const due = perDoc.reduce((n, d) => n + (d.review?.due_now ?? 0), 0);
  const mastered = perDoc.reduce((n, d) => n + (d.mastery?.summary.mastered ?? 0), 0);
  const tested = perDoc.reduce((n, d) => n + (d.mastery ? d.mastery.summary.weak + d.mastery.summary.learning + d.mastery.summary.mastered : 0), 0);
  const dueDocs = [...perDoc].filter((d) => (d.review?.due_now ?? 0) > 0).sort((a, b) => b.review!.due_now - a.review!.due_now);
  const weakest: { c: ConceptMastery; d: DocState }[] = perDoc
    .flatMap((d) => (d.mastery?.concepts ?? []).filter((c) => c.status === "weak" || c.status === "learning").map((c) => ({ c, d })))
    .sort((a, b) => a.c.p_mastery - b.c.p_mastery)
    .slice(0, 5);
  const claimable = perDoc.flatMap((d) => (d.mastery?.concepts ?? []).filter((c) => c.status === "mastered" && !c.badge_id).map((c) => ({ c, d })));
  const untested = [...perDoc].sort((a, b) => (b.mastery?.summary.untested ?? 0) - (a.mastery?.summary.untested ?? 0))[0];
  const building = docs.filter((d) => d.status === "ingesting").length;
  const today = new Date();

  const headline =
    docs.length === 0
      ? "Begin with a chapter of your notes."
      : due > 0
        ? `${due.toLocaleString()} ${due === 1 ? "fact is" : "facts are"} waiting for you.`
        : attempts.length === 0
          ? "Your textbook is ready to be examined."
          : "Nothing is due. Read on.";

  return (
    <div>
      {/* Masthead: the date line between rules, like the top of a journal issue. */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-y border-rule-strong py-2 text-[13px]">
        <span className="smallcaps text-ink">{today.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
        <span className="text-graphite">
          Edition for <span className="font-serif italic text-ink">{me?.name ?? "you"}</span>
        </span>
      </div>

      <header className="grid gap-10 pb-14 pt-12 lg:grid-cols-[minmax(0,1fr)_280px] lg:gap-16 lg:pt-16">
        <div>
          <h1 className="font-serif text-[56px] leading-[0.92] tracking-[-0.035em] [font-variation-settings:'opsz'_72] sm:text-[104px]">
            <Words>{headline}</Words>
          </h1>
          {docs.length > 0 && (
            <p className="mt-8 max-w-[40rem] font-serif text-[21px] leading-[1.45] text-graphite animate-enter [animation-delay:240ms]">
              Across <span className="text-ink">{plural(perDoc.length, "volume")}</span> you hold{" "}
              <span className="text-ink">
                <CountUp value={facts} /> verified facts
              </span>
              . You have sat <span className="text-ink">{plural(attempts.length, "examination")}</span>
              {tested > 0 && (
                <>
                  {" "}
                  and mastered <span className="text-ink">{mastered}</span> of the {tested} concepts tested so far
                </>
              )}
              {attempts[0] && <>, most recently {relativeTime(attempts[0].created_at)}</>}.
            </p>
          )}
          <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4 animate-enter [animation-delay:320ms]">
            {docs.length === 0 ? (
              <ButtonLink href="/documents" size="lg">
                Add a chapter →
              </ButtonLink>
            ) : dueDocs[0] ? (
              <ButtonLink href={`/documents/${dueDocs[0].doc.id}/review`} size="lg" variant="mark">
                Begin review →
              </ButtonLink>
            ) : (
              perDoc[0] && (
                <ButtonLink href={`/documents/${perDoc[0].doc.id}`} size="lg">
                  Open the textbook →
                </ButtonLink>
              )
            )}
            {perDoc[0] && <Go href={`/documents/${(untested ?? perDoc[0]).doc.id}`}>Sit a new examination</Go>}
          </div>
        </div>
        {attempts.length > 0 && (
          <aside className="self-end border-t border-rule-strong pt-4 lg:border-l lg:border-t-0 lg:pl-8 lg:pt-0">
            <Label>Practice</Label>
            <div className="mt-4">
              <Ticks attempts={attempts} />
            </div>
            <p className="mt-6 text-[12.5px] text-ash">
              Last sitting <span className="text-ink">{relativeTime(attempts[0].created_at)}</span>
            </p>
          </aside>
        )}
      </header>

      {docs.length === 0 ? (
        <Empty title="The library is empty." action={<ButtonLink href="/documents">Go to the Library →</ButtonLink>}>
          SmartQuiz reads a PDF or text file, keeps only the facts it can find word for word on the page, and examines you on them alone.
        </Empty>
      ) : (
        <>
          <DoubleRule />
          {/* Three columns, ruled apart like a newspaper page. */}
          <div className="grid gap-10 pb-6 lg:grid-cols-3 lg:gap-0 lg:divide-x lg:divide-rule">
            <Column label="Due for review">
              {dueDocs.length === 0 ? (
                <p className="font-serif text-[19px] italic text-graphite">Nothing is due. Facts return as time passes.</p>
              ) : (
                <ul className="space-y-5">
                  {dueDocs.map(({ doc, review }) => (
                    <li key={doc.id}>
                      <Link href={`/documents/${doc.id}/review`} className="group grid grid-cols-[4.75rem_minmax(0,1fr)] items-baseline gap-x-3">
                        <span className="num font-serif text-[52px] leading-none tracking-[-0.03em] text-mark">{review!.due_now}</span>
                        <span className="min-w-0">
                          <span className="block truncate font-serif text-[19px] text-ink group-hover:underline group-hover:underline-offset-4">{doc.filename}</span>
                          <span className="block text-[12.5px] text-ash">facts due · review →</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Column>

            <Column label="Weakest concepts">
              {weakest.length === 0 ? (
                <p className="font-serif text-[19px] italic text-graphite">No concept has been tested yet.</p>
              ) : (
                <ol className="space-y-3.5">
                  {weakest.map(({ c, d }, i) => (
                    <li key={d.doc.id + c.concept}>
                      <Link href={`/documents/${d.doc.id}/mastery`} className="group block">
                        <span className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-x-2">
                          <span className="font-serif text-[15px] italic text-ash">{i + 1}.</span>
                          <span className="truncate font-serif text-[19px] text-ink group-hover:underline group-hover:underline-offset-4">{c.concept}</span>
                          <span className={cx("num font-mono text-[12px]", c.status === "weak" ? "text-mark" : "text-graphite")}>{Math.round(c.p_mastery * 100)}%</span>
                        </span>
                        <span className="ml-6 mt-1.5 block h-px bg-rule">
                          <span className={cx("block h-px origin-left", c.status === "weak" ? "bg-mark" : "bg-ink")} style={{ transform: `scaleX(${c.p_mastery})` }} />
                        </span>
                      </Link>
                    </li>
                  ))}
                </ol>
              )}
            </Column>

            <Column label="Next">
              <ol className="space-y-4 font-serif text-[19px] leading-snug">
                {dueDocs[0] && (
                  <li className="grid grid-cols-[1.75rem_minmax(0,1fr)]">
                    <span className="italic text-mark">a.</span>
                    <Link href={`/documents/${dueDocs[0].doc.id}/review`} className="ink-link w-fit">
                      Review the {dueDocs[0].review!.due_now} due facts in {dueDocs[0].doc.filename}
                    </Link>
                  </li>
                )}
                {weakest[0] && (
                  <li className="grid grid-cols-[1.75rem_minmax(0,1fr)]">
                    <span className="italic text-mark">{dueDocs[0] ? "b." : "a."}</span>
                    <Link href={`/documents/${weakest[0].d.doc.id}/mastery`} className="ink-link w-fit">
                      Write revision notes on “{weakest[0].c.concept}”
                    </Link>
                  </li>
                )}
                {claimable[0] && (
                  <li className="grid grid-cols-[1.75rem_minmax(0,1fr)]">
                    <span className="italic text-mark">{["a.", "b.", "c."][(dueDocs[0] ? 1 : 0) + (weakest[0] ? 1 : 0)]}</span>
                    <Link href="/profile" className="ink-link w-fit">
                      Claim the certificate for “{claimable[0].c.concept}”
                    </Link>
                  </li>
                )}
                {untested && (untested.mastery?.summary.untested ?? 0) > 0 && (
                  <li className="grid grid-cols-[1.75rem_minmax(0,1fr)]">
                    <span className="italic text-mark">{["a.", "b.", "c.", "d."][(dueDocs[0] ? 1 : 0) + (weakest[0] ? 1 : 0) + (claimable[0] ? 1 : 0)]}</span>
                    <Link href={`/documents/${untested.doc.id}`} className="ink-link w-fit">
                      Sit an examination on the {untested.mastery!.summary.untested} untested concepts
                    </Link>
                  </li>
                )}
              </ol>
            </Column>
          </div>

          {/* The ledger of examinations. */}
          <section className="mt-16">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule-strong pb-3">
              <h2 className="font-serif text-[34px] leading-none tracking-[-0.02em]">Examinations</h2>
              <span className="text-[13px] text-ash">{attempts.length > 8 ? `latest 8 of ${attempts.length}` : plural(attempts.length, "sitting")}</span>
            </div>
            {attempts.length === 0 ? (
              <p className="py-8 font-serif text-[19px] italic text-graphite">No examination sat yet. Each sitting is entered here with its score and its record on chain.</p>
            ) : (
              <table className="w-full border-collapse text-left">
                <thead className="sr-only">
                  <tr>
                    <th>When</th>
                    <th>Volume</th>
                    <th>Score</th>
                    <th>Record</th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.slice(0, 8).map((a) => {
                    const s = pct(a.score, a.total);
                    return (
                      <tr key={a.attempt_id} className="group border-b border-rule">
                        <td className="w-40 py-4 align-baseline font-mono text-[12px] text-ash">{new Date(a.created_at).toLocaleDateString(undefined, { day: "2-digit", month: "short" })} · {relativeTime(a.created_at)}</td>
                        <td className="py-4 align-baseline">
                          <Link href={`/quiz/${a.quiz_id}`} className="font-serif text-[19px] text-ink group-hover:underline group-hover:underline-offset-4">
                            {a.mode === "review" ? "Review" : "Practice"} examination
                          </Link>
                          <span className="ml-2 text-[13px] text-ash">{a.filename}</span>
                        </td>
                        <td className="hidden py-4 text-right align-baseline text-[12.5px] text-ash sm:table-cell">{duration(a.time_taken_sec)}</td>
                        <td className="w-28 py-4 text-right align-baseline">
                          <span className={cx("num font-serif text-[26px] leading-none", s < 50 ? "text-mark" : "text-ink")}>
                            {a.score}
                            <span className="text-[16px] text-ash">/{a.total}</span>
                          </span>
                        </td>
                        <td className="hidden w-40 py-4 text-right align-baseline md:table-cell">
                          {a.grading_status === "pending_review" ? <Status tone="amber">awaiting grade</Status> : a.anchored ? <Status tone="seal">anchored</Status> : <Status>not anchored</Status>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>

          {/* Volumes, set as a table of contents. */}
          <section className="mt-20">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule-strong pb-3">
              <h2 className="font-serif text-[34px] leading-none tracking-[-0.02em]">Volumes</h2>
              <Go href="/documents">Library</Go>
            </div>
            <ol>
              {perDoc.map(({ doc, mastery }, i) => {
                const s = mastery?.summary;
                const total = s ? s.weak + s.learning + s.untested + s.mastered : 0;
                return (
                  <li key={doc.id} className="border-b border-rule py-5">
                    <Link href={`/documents/${doc.id}`} className="group flex items-baseline">
                      <span className="w-10 shrink-0 font-serif text-[17px] italic text-ash">{["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"][i] ?? i + 1}</span>
                      <span className="min-w-0 truncate font-serif text-[28px] leading-none tracking-[-0.015em] text-ink group-hover:text-mark">{doc.filename}</span>
                      <span className="leader" aria-hidden />
                      <span className="num shrink-0 font-mono text-[12.5px] text-graphite">{plural(doc.fact_count, "fact")}</span>
                    </Link>
                    {s && (
                      <div className="ml-10 mt-3 flex items-center gap-4">
                        <MasteryBar summary={s} className="max-w-md" height="h-[5px]" />
                        <span className="num shrink-0 text-[12.5px] text-ash">
                          {s.mastered} of {total} mastered
                        </span>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            {building > 0 && <p className="mt-4 text-[13px] text-ash">{plural(building, "volume")} still being typeset in the Library.</p>}
          </section>
        </>
      )}
    </div>
  );
}

export default function IndexPage() {
  return (
    <AuthedPage>
      <Front />
    </AuthedPage>
  );
}
