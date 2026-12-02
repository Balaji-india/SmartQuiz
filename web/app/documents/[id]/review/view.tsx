"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useLoad } from "@/lib/use-load";
import { AuthedPage } from "@/components/shell";
import { Button, Check, CountUp, DoubleRule, ErrorBox, Label, Notice, PageGhost, Words } from "@/components/ui";
import { ApiError, createQuiz, getMetrics, getReviewSummary, listAttempts } from "@/lib/api";
import { cx, dateTime, duration, pct, relativeTime } from "@/lib/format";
import type { AttemptSummaryOut, MetricsOut, NothingDueOut, ReviewSummaryOut } from "@/lib/types";

const MAX_REVIEW = 10;
const BLOOM = [
  { id: "remember", hint: "recall the fact" },
  { id: "understand", hint: "explain it" },
  { id: "apply", hint: "use it in a case" },
  { id: "analyze", hint: "take it apart" },
] as const;

function when(iso: string | null): string {
  if (!iso) return "—";
  const mins = Math.round((new Date(iso).getTime() - Date.now()) / 60000);
  if (mins <= 0) return "now";
  if (mins < 60) return `in ${mins} min`;
  if (mins < 48 * 60) return `in ${Math.round(mins / 60)} h`;
  return new Date(iso).toLocaleDateString();
}

/** The ladder as an actual staircase: each step higher than the last, its count set on the tread. */
function Staircase({ metrics }: { metrics: MetricsOut | null }) {
  return (
    <div className="grid grid-cols-4 items-end gap-px" role="img" aria-label="Accepted questions per Bloom level">
      {BLOOM.map((b, i) => {
        const v = metrics?.bloom_levels?.[b.id] ?? 0;
        return (
          <div key={b.id} className="flex flex-col justify-end">
            <p className="num font-serif text-[40px] leading-none tracking-[-0.03em] text-ink">{metrics ? v : "—"}</p>
            <p className="mt-1 text-[13px] capitalize text-ink">{b.id}</p>
            <p className="text-[12px] text-ash">{b.hint}</p>
            <div
              className={cx("mt-3 origin-bottom border-t-2 [animation:step-up_640ms_var(--ease-out)_backwards]", v > 0 ? "border-ink bg-ink/[0.07]" : "border-rule bg-paper-2/50")}
              style={{ height: `${28 + i * 34}px`, animationDelay: `${160 + i * 90}ms` }}
            />
          </div>
        );
      })}
      <style>{`@keyframes step-up{from{transform:scaleY(0)}}`}</style>
    </div>
  );
}

function Review() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data: r, error, reload } = useLoad<ReviewSummaryOut>(() => getReviewSummary(id), id);
  const { data: attempts } = useLoad<AttemptSummaryOut[]>(() => listAttempts(200), "attempts", "attempts");
  const { data: metrics } = useLoad<MetricsOut>(() => getMetrics(id), id, "metrics");
  const [withShort, setWithShort] = useState(true);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [nothingDue, setNothingDue] = useState<NothingDueOut | null>(null);

  const start = async () => {
    if (!r) return;
    setBusy(true);
    setActionError(null);
    setNothingDue(null);
    try {
      const n = Math.max(1, Math.min(r.due_now, MAX_REVIEW));
      const quiz = await createQuiz(id, n, Math.max(120, n * 60), "review", withShort ? 1 : 0);
      router.push(`/quiz/${quiz.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && (e.body as NothingDueOut | null)?.detail === "Nothing due for review") {
        setNothingDue(e.body as NothingDueOut);
        reload();
      } else setActionError((e as Error).message);
      setBusy(false);
    }
  };

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!r) return <PageGhost label="Reading the schedule…" />;

  const n = Math.min(r.due_now, MAX_REVIEW);
  const history = (attempts ?? []).filter((a) => a.document_id === id && a.mode === "review");

  return (
    <div>
      <header className="grid gap-12 pb-14 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-20">
        <div>
          <Label>Review · spaced repetition (FSRS)</Label>
          <p className="mt-10 font-serif text-[150px] leading-[0.78] tracking-[-0.06em] text-mark [font-variation-settings:'opsz'_72] sm:text-[220px]">
            <CountUp value={r.due_now} />
          </p>
          <h1 className="mt-4 font-serif text-[40px] leading-[1.02] tracking-[-0.02em] sm:text-[52px]">
            <Words>{r.due_now === 1 ? "fact is due for review." : "facts are due for review."}</Words>
          </h1>
          <p className="mt-5 max-w-[34rem] font-serif text-[20px] leading-[1.45] text-graphite">
            What you got wrong returns soon, what you know returns later, and each return asks one level higher. <span className="text-ink">{r.cards}</span> facts are in rotation
            {r.next_due ? (
              <>
                ; after these, the next returns <span className="text-ink">{when(r.next_due)}</span>.
              </>
            ) : (
              "."
            )}
          </p>
        </div>

        <div className="self-end border-t-[3px] border-double border-rule-strong pt-6">
          {r.due_now > 0 ? (
            <>
              <p className="font-serif text-[28px] leading-[1.1] tracking-[-0.015em]">
                A review paper of {n} {n === 1 ? "fact" : "facts"}, the most overdue first.
              </p>
              <p className="mt-3 text-[14px] text-graphite">At most two per concept, each at the next Bloom level. The same independent checks apply, and the paper is sealed on chain before you begin.</p>
              <div className="mt-6 space-y-5">
                <Check checked={withShort} onChange={setWithShort}>
                  Include one short-answer question
                </Check>
                <Button size="lg" variant="mark" className="w-full" onClick={start} busy={busy}>
                  {busy ? "Setting the review paper…" : "Begin the review →"}
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="font-serif text-[28px] leading-[1.1] tracking-[-0.015em]">Nothing is due right now.</p>
              <p className="mt-3 text-[14px] text-graphite">
                {r.next_due ? `The next fact returns ${when(r.next_due)}, ${dateTime(r.next_due)}.` : "Sit an examination first: every graded answer schedules its fact."}
              </p>
              <Button variant="line" className="mt-6" onClick={reload}>
                Look again
              </Button>
            </>
          )}
          <div className="mt-4 space-y-3">
            {nothingDue && (
              <Notice title="Nothing due for review.">
                {nothingDue.next_due ? `The next fact returns ${when(nothingDue.next_due)} (${dateTime(nothingDue.next_due)}).` : "No fact is scheduled yet."}
              </Notice>
            )}
            {actionError && <ErrorBox message={actionError} />}
          </div>
        </div>
      </header>

      <DoubleRule />
      <div className="grid gap-x-16 gap-y-14 pt-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section aria-labelledby="ladder">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="ladder" className="font-serif text-[30px] leading-none tracking-[-0.02em]">
              The Bloom ladder
            </h2>
            <span className="text-[12.5px] text-ash">accepted questions, this volume</span>
          </div>
          <p className="mt-3 max-w-lg text-[14px] text-graphite">A fact answered right is asked again one step higher; the checker confirms the level each question really asks for.</p>
          <div className="mt-8">
            <Staircase metrics={metrics} />
          </div>
        </section>

        <section aria-labelledby="history">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule-strong pb-3">
            <h2 id="history" className="font-serif text-[30px] leading-none tracking-[-0.02em]">
              Past reviews
            </h2>
            <span className="text-[12.5px] text-ash">{history.length ? `${history.length} sat` : "none yet"}</span>
          </div>
          {history.length === 0 ? (
            <p className="py-6 font-serif text-[19px] italic text-graphite">Your first review will be entered here with its score.</p>
          ) : (
            <ol>
              {history.slice(0, 8).map((a) => {
                const s = pct(a.score, a.total);
                return (
                  <li key={a.attempt_id} className="border-b border-rule">
                    <Link href={`/quiz/${a.quiz_id}`} className="group grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-4 py-3.5">
                      <span className="text-[13px] text-graphite">
                        <span className="font-mono text-[12px] text-ash">{relativeTime(a.created_at)}</span> · {duration(a.time_taken_sec)}
                      </span>
                      <span className={cx("num font-serif text-[26px] leading-none group-hover:underline group-hover:underline-offset-4", s < 50 ? "text-mark" : "text-ink")}>
                        {a.score}
                        <span className="text-[15px] text-ash">/{a.total}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>
    </div>
  );
}

export function ReviewView() {
  return (
    <AuthedPage>
      <Review />
    </AuthedPage>
  );
}
