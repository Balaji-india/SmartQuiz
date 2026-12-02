"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { clearLoadCache, useLoad } from "@/lib/use-load";
import { AuthedPage } from "@/components/shell";
import { Button, ButtonLink, ChainBadge, CountUp, Dialog, DoubleRule, ErrorBox, ExplorerLink, Go, Hash, Kbd, Label, Loading, PageGhost, Portal, Status, Words } from "@/components/ui";
import { Evidence, FactChips, FactMark, Footnotes, SourceProvider } from "@/components/facts";
import { createQuiz, getAttempt, getQuiz, getQuizProgress, startQuiz, submitAttempt } from "@/lib/api";
import { cx, pct } from "@/lib/format";
import type { AttemptResult, QuestionOut, QuizOut, QuizProgressOut } from "@/lib/types";

const POLL_MS = 2000;
const LETTERS = ["a", "b", "c", "d"];
const SHORT_MAX = 500; // SPEC 9.7
const SHORT_IN_PRACTICE = 2;

type Answer = number | string | null;
const isAnswered = (a: Answer) => (typeof a === "string" ? a.trim() !== "" : a !== null);

// Per-tab conveniences only: the server is the source of truth for timing and scoring.
function stored<T>(key: string): T | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function store(key: string, value: unknown) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore
  }
}

// ---------------------------------------------------------------- Setting the paper
const STAGES: { id: QuizProgressOut["stage"]; label: string; detail: string }[] = [
  { id: "selecting", label: "Choosing the facts", detail: "Facts you have not been examined on come first." },
  { id: "generating", label: "Writing the questions", detail: "From the chosen facts and nothing else." },
  { id: "verifying", label: "Independent checks", detail: "A model of another family checks grounding, every wrong option, and that each question can be answered." },
  { id: "committing", label: "Sealing the paper", detail: "Its fingerprint goes to Polygon before you see a single question." },
];

function Generating({ id, onDone }: { id: string; onDone: () => void }) {
  const [p, setP] = useState<QuizProgressOut | null>(null);
  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const next = await getQuizProgress(id);
        if (!alive) return;
        setP(next);
        if (next.stage === "done" || next.stage === "failed") onDone();
      } catch {
        // keep polling; a transient error should not end the screen
      }
    };
    tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [id, onDone]);
  const current = STAGES.findIndex((s) => s.id === p?.stage);
  return (
    <div className="grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <Label>Setting the paper · the clock has not started</Label>
        <p className="mt-6 font-serif text-[120px] leading-[0.8] tracking-[-0.05em] [font-variation-settings:'opsz'_72] sm:text-[168px]">
          <span className="num">{p?.accepted ?? 0}</span>
          <span className="text-ash">/{p?.target ?? 10}</span>
        </p>
        <p className="mt-4 font-serif text-[22px] italic text-graphite">questions have passed every check{p && p.rejected > 0 && <span className="not-italic text-mark"> · {p.rejected} rejected</span>}</p>
      </div>
      <ol className="border-t border-rule-strong">
        {STAGES.map((s, i) => {
          const done = current > i;
          const now = current === i;
          return (
            <li key={s.id} className="grid grid-cols-[2.5rem_minmax(0,1fr)] border-b border-rule py-5">
              <span className={cx("font-serif text-[22px] italic", done ? "text-ink" : now ? "text-mark" : "text-ash")}>{done ? "✓" : `${i + 1}.`}</span>
              <div>
                <p className={cx("font-serif text-[22px] leading-tight", now || done ? "text-ink" : "text-ash")}>
                  {s.label}
                  {now && <span className="ml-1 inline-block animate-blink text-mark">_</span>}
                </p>
                <p className="mt-1 text-[13.5px] text-graphite">{s.detail}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ---------------------------------------------------------------- The sealed paper
function StartScreen({ quiz, onBegin, busy }: { quiz: QuizOut; onBegin: () => void; busy: boolean }) {
  const count = quiz.generation?.accepted ?? 0;
  const sealed = quiz.chain_status === "confirmed";
  return (
    <div className="grid gap-14 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
      <div>
        <Label>{quiz.mode === "review" ? "Review examination" : "Examination"}</Label>
        <h1 className="mt-6 font-serif text-[60px] leading-[0.92] tracking-[-0.035em] [font-variation-settings:'opsz'_72] sm:text-[100px]">
          <Words>{`${count} questions. ${Math.round(quiz.time_limit_sec / 60)} minutes.`}</Words>
        </h1>
        <p className="mt-7 max-w-xl font-serif text-[21px] leading-[1.45] text-graphite">
          {sealed
            ? "This paper was sealed before you could read it. Its fingerprint is on Polygon, so no question and no answer can change once you begin."
            : "This paper’s fingerprint was taken before you could read it, but the chain could not be reached, so it is not on Polygon yet."}
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-x-8 gap-y-4">
          <Button size="lg" variant="mark" onClick={onBegin} busy={busy} disabled={count === 0}>
            {busy ? "Turning the page…" : "Begin — the clock starts now"}
          </Button>
          <p className="text-[13px] text-graphite">
            <Kbd>A</Kbd>–<Kbd>D</Kbd> answer · <Kbd>←</Kbd> <Kbd>→</Kbd> turn
          </p>
        </div>
      </div>
      <aside className="self-end border-t-[3px] border-double border-rule-strong pt-5 text-[13.5px]">
        <Label>The seal</Label>
        <dl className="mt-4 space-y-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-graphite">Fingerprint</dt>
            <dd className="min-w-0">{quiz.quiz_hash ? <Hash value={quiz.quiz_hash} /> : "—"}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-3">
            <dt className="text-graphite">Status</dt>
            <dd>
              <ChainBadge status={quiz.chain_status} />
            </dd>
          </div>
          {quiz.generation && (
            <div className="flex items-baseline justify-between gap-3">
              <dt className="text-graphite">Checks</dt>
              <dd className="num">
                {quiz.generation.candidates} written · <span className="text-mark">{quiz.generation.rejected} rejected</span> · {quiz.generation.accepted} kept
              </dd>
            </div>
          )}
        </dl>
        <div className="mt-5 flex flex-wrap gap-5">
          <ExplorerLink url={quiz.explorer_url}>Commit transaction</ExplorerLink>
          <Link href={`/verify?quiz=${quiz.id}`} className="ink-link text-[13px]">
            Verify the seal →
          </Link>
        </div>
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- Sitting
/** Seconds left; calls onExpire once when it reaches 0 (auto-submit at 0:00). */
function useCountdown(startedAt: string, limitSec: number, onExpire: () => void): number {
  const end = new Date(startedAt).getTime() + limitSec * 1000;
  const [left, setLeft] = useState(() => Math.max(0, Math.round((end - Date.now()) / 1000)));
  const expire = useRef(onExpire);
  useEffect(() => {
    expire.current = onExpire;
  }, [onExpire]);
  useEffect(() => {
    let fired = false;
    const timer = setInterval(() => {
      const next = Math.max(0, Math.round((end - Date.now()) / 1000));
      setLeft(next);
      if (next === 0 && !fired) {
        fired = true;
        expire.current();
      }
    }, 500);
    return () => clearInterval(timer);
  }, [end]);
  return left;
}

/** The reader's mark around a chosen letter: a ring drawn in vermilion, stroke animated once. */
function Ring({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 44 44" className="pointer-events-none absolute -inset-[7px] h-[calc(100%+14px)] w-[calc(100%+14px)]" aria-hidden>
      <path
        d="M22 3.5c10.5-.4 18.6 7.8 18.3 18.6-.3 10.3-8.6 18.7-18.9 18.5C11 40.4 3.2 32.4 3.6 21.6 4 11.6 12 3.9 23.4 4.2"
        fill="none"
        stroke="var(--mark)"
        strokeWidth="1.8"
        strokeLinecap="round"
        pathLength={1}
        style={{ strokeDasharray: 1, strokeDashoffset: on ? 0 : 1, opacity: on ? 1 : 0, transition: on ? "stroke-dashoffset 380ms var(--ease-out), opacity 60ms linear" : "stroke-dashoffset 200ms ease-out, opacity 120ms linear 80ms" }}
      />
    </svg>
  );
}

function Taking({ quiz, onSubmitted }: { quiz: QuizOut; onSubmitted: (r: AttemptResult) => void }) {
  const key = `sq_answers_${quiz.id}`;
  const questions = quiz.questions;
  const [answers, setAnswers] = useState<Answer[]>(() => stored<Answer[]>(key) ?? questions.map(() => null));
  const [current, setCurrent] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submitted = useRef(false);

  const submit = useCallback(async () => {
    if (submitted.current) return;
    submitted.current = true;
    setConfirm(false);
    setBusy(true);
    setError(null);
    try {
      const elapsed = Math.round((Date.now() - new Date(quiz.started_at!).getTime()) / 1000);
      // Short answers: trimmed, empty -> null (graded incorrect without an LLM call). MCQ: index or null.
      const payload = answers.map((a, k) =>
        questions[k].qtype === "short" ? (typeof a === "string" && a.trim() ? a.trim().slice(0, SHORT_MAX) : null) : typeof a === "number" ? a : null,
      );
      const result = await submitAttempt(quiz.id, payload, Math.max(0, elapsed));
      store(`sq_result_${quiz.id}`, result);
      clearLoadCache("home");
      onSubmitted(result);
    } catch (e) {
      submitted.current = false;
      setError((e as Error).message);
      setBusy(false);
    }
  }, [answers, onSubmitted, questions, quiz.id, quiz.started_at]);
  const left = useCountdown(quiz.started_at!, quiz.time_limit_sec, submit);

  const choose = useCallback(
    (i: Answer) => {
      setAnswers((prev) => {
        const next = prev.map((a, k) => (k === current ? i : a));
        store(key, next);
        return next;
      });
    },
    [current, key],
  );
  const go = useCallback(
    (to: number) => {
      if (to < 0 || to >= questions.length || to === current) return;
      setDir(to > current ? 1 : -1);
      setCurrent(to);
    },
    [current, questions.length],
  );

  const q: QuestionOut = questions[current];
  const answered = answers.filter(isAnswered).length;
  const unanswered = questions.length - answered;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (confirm || e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement)?.tagName === "TEXTAREA") return;
      if (e.key === "ArrowRight") go(current + 1);
      else if (e.key === "ArrowLeft") go(current - 1);
      else if (q.qtype === "mcq") {
        const k = e.key.toLowerCase();
        const i = "abcd".indexOf(k) >= 0 ? "abcd".indexOf(k) : "1234".indexOf(k);
        if (i >= 0 && i < q.options.length) choose(i);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [choose, confirm, current, go, q]);

  const mm = Math.floor(left / 60);
  const ss = String(left % 60).padStart(2, "0");
  const last = current === questions.length - 1;

  return (
    <Portal>
      {/* The paper: covers the journal entirely, so nothing competes with the question. */}
      <div className="fixed inset-0 z-40 overflow-y-auto overscroll-contain bg-paper">
        <div className="sticky top-0 z-10 bg-paper">
          <div className="mx-auto flex h-14 max-w-[1180px] items-center justify-between gap-4 px-5 sm:px-10">
            <p className="font-serif text-[17px] italic text-graphite">
              {quiz.mode === "review" ? "Review examination" : "Examination"} <span className="not-italic text-ash">· {answered} of {questions.length} answered</span>
            </p>
            <p className={cx("num font-mono text-[18px] tracking-tight transition-colors duration-300", left <= 60 ? "text-mark" : "text-ink")} aria-label={`${mm} minutes ${ss} seconds left`} aria-live={left <= 60 ? "polite" : "off"}>
              {mm}:{ss}
            </p>
          </div>
          {/* Progress as a row of ticks: answered ticks stand in ink, the current one in vermilion. */}
          <div className="mx-auto flex max-w-[1180px] items-end gap-1.5 border-b border-rule-strong px-5 pb-2 sm:px-10" aria-label="Questions">
            {questions.map((item, k) => (
              <button key={item.id} onClick={() => go(k)} aria-label={`Question ${k + 1}${isAnswered(answers[k]) ? ", answered" : ""}`} aria-current={k === current ? "step" : undefined} className="group flex-1 pt-2">
                <span
                  className={cx(
                    "block h-3 origin-bottom transition-[transform,background-color] duration-300 ease-[var(--ease-out)]",
                    k === current ? "scale-y-100 bg-mark" : isAnswered(answers[k]) ? "scale-y-75 bg-ink" : "scale-y-[0.35] bg-rule group-hover:bg-ash",
                  )}
                />
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto grid max-w-[1180px] gap-x-12 px-5 pb-40 pt-10 sm:px-10 sm:pt-16 lg:grid-cols-[200px_minmax(0,1fr)]">
          <div key={`n-${q.id}`} className="[animation:num-in_420ms_var(--ease-out)_both]">
            <p className="num font-serif text-[96px] font-light leading-[0.8] tracking-[-0.05em] text-ink [font-variation-settings:'opsz'_72] lg:text-[160px]">{current + 1}</p>
            <p className="mt-4 hidden text-[12.5px] text-ash lg:block">
              <span className="capitalize">{q.bloom_level}</span>
              {q.qtype === "short" && " · short answer"}
              {q.flagged_general && <span className="mt-1 block text-amber">An independent model could often answer this without your notes.</span>}
            </p>
          </div>
          <div key={q.id} className={dir === 1 ? "[animation:turn-next_340ms_var(--ease-out)_both]" : "[animation:turn-prev_340ms_var(--ease-out)_both]"}>
            <p className="mb-3 text-[12.5px] text-ash lg:hidden">
              <span className="capitalize">{q.bloom_level}</span>
              {q.qtype === "short" && " · short answer"}
              {q.flagged_general && <span className="text-amber"> · general knowledge</span>}
            </p>
            <h1 className="max-w-[44rem] font-serif text-[30px] leading-[1.18] tracking-[-0.015em] text-ink [font-variation-settings:'opsz'_48] sm:text-[42px]">{q.stem}</h1>

            {q.qtype === "short" ? (
              <div className="mt-10 max-w-[44rem]">
                <label htmlFor={`short-${q.id}`} className="text-[14px] text-graphite">
                  Answer in a sentence or two. It is graded only against the facts this question cites.
                </label>
                <textarea
                  id={`short-${q.id}`}
                  key={q.id}
                  rows={5}
                  maxLength={SHORT_MAX}
                  value={typeof answers[current] === "string" ? (answers[current] as string) : ""}
                  onChange={(e) => choose(e.target.value)}
                  className="mt-3 w-full resize-y border-0 border-b border-rule-strong bg-[repeating-linear-gradient(transparent,transparent_39px,var(--rule)_39px,var(--rule)_40px)] bg-transparent px-0 font-serif text-[21px] leading-[40px] outline-none focus:border-mark"
                />
                <p className="num mt-2 text-right font-mono text-[11.5px] text-ash">
                  {typeof answers[current] === "string" ? (answers[current] as string).length : 0}/{SHORT_MAX}
                </p>
              </div>
            ) : (
              <ul className="mt-10 max-w-[44rem] border-t border-rule" role="radiogroup" aria-label="Options">
                {q.options.map((option, i) => {
                  const on = answers[current] === i;
                  return (
                    <li key={i} className="border-b border-rule">
                      <button role="radio" aria-checked={on} onClick={() => choose(i)} className="group grid w-full grid-cols-[3.25rem_minmax(0,1fr)] items-baseline py-5 text-left">
                        <span className="relative inline-grid h-8 w-8 place-items-center font-serif text-[24px] italic leading-none">
                          <span className={cx("transition-colors", on ? "text-mark" : "text-ash group-hover:text-ink")}>{LETTERS[i]}</span>
                          <Ring on={on} />
                        </span>
                        <span className={cx("text-[18px] leading-relaxed transition-colors duration-150", on ? "text-ink" : "text-graphite group-hover:text-ink")}>{option}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
            {error && (
              <div className="mt-8">
                <ErrorBox message={error} />
              </div>
            )}
          </div>
        </div>

        <div className="fixed inset-x-0 bottom-0 border-t border-rule-strong bg-paper">
          <div className="mx-auto flex h-[72px] max-w-[1180px] items-center justify-between gap-3 px-5 sm:px-10">
            <Button variant="quiet" onClick={() => go(current - 1)} disabled={current === 0}>
              ← Previous
            </Button>
            <div className="flex items-center gap-6">
              {!last && (
                <Button variant="quiet" className="hidden sm:inline-flex" onClick={() => (unanswered > 0 ? setConfirm(true) : submit())} disabled={busy}>
                  Hand in early
                </Button>
              )}
              {last ? (
                <Button variant="mark" onClick={() => (unanswered > 0 ? setConfirm(true) : submit())} busy={busy}>
                  {busy ? "Handing in…" : "Hand in the paper"}
                </Button>
              ) : (
                <Button onClick={() => go(current + 1)}>Next →</Button>
              )}
            </div>
          </div>
        </div>

        <Dialog
          open={confirm}
          onClose={() => setConfirm(false)}
          title={`${unanswered} ${unanswered === 1 ? "question is" : "questions are"} unanswered.`}
          actions={
            <>
              <Button variant="line" data-autofocus onClick={() => setConfirm(false)}>
                Keep answering
              </Button>
              <Button variant="mark" onClick={submit}>
                Hand in anyway
              </Button>
            </>
          }
        >
          Unanswered questions count as wrong. You have {mm}:{ss} left.
        </Dialog>
        <style>{`@keyframes turn-next{from{opacity:0;transform:translateX(24px)}}@keyframes turn-prev{from{opacity:0;transform:translateX(-24px)}}@keyframes num-in{from{opacity:0;transform:translateY(16px)}}`}</style>
      </div>
    </Portal>
  );
}

// ---------------------------------------------------------------- The report
type ResultItem = AttemptResult["results"][number];

function outcome(r: ResultItem | undefined): { label: string; sym: string; tone: "seal" | "amber" | "mark" | "neutral" } {
  if (!r) return { label: "—", sym: "–", tone: "neutral" };
  if (r.qtype === "short") {
    if (!r.grade || r.grade.verdict === null) return { label: "Awaiting an educator", sym: "…", tone: "amber" };
    if (r.grade.verdict === "correct") return { label: "Correct", sym: "✓", tone: "seal" };
    if (r.grade.verdict === "partial") return { label: "Partly correct", sym: "½", tone: "amber" };
    return { label: "Incorrect", sym: "✕", tone: "mark" };
  }
  if (r.correct) return { label: "Correct", sym: "✓", tone: "seal" };
  return { label: r.chosen === null ? "Not answered" : "Incorrect", sym: r.chosen === null ? "–" : "✕", tone: "mark" };
}
const SYM_COLOR = { seal: "text-seal", amber: "text-amber", mark: "text-mark", neutral: "text-ash" } as const;

function McqCase({ q, r }: { q: QuestionOut; r: ResultItem | undefined }) {
  const byOption = new Map((r?.misconceptions ?? []).map((m) => [m.option, m]));
  return (
    <ol className="mt-6 border-t border-rule">
      {q.options.map((o, i) => {
        const isCorrect = r?.correct_index === i;
        const isChosen = r?.chosen === i;
        const m = !isCorrect ? byOption.get(i) : undefined;
        return (
          <li key={i} className="grid gap-x-10 border-b border-rule py-3.5 xl:grid-cols-[minmax(0,1fr)_17rem]">
            <div className="grid grid-cols-[2.25rem_minmax(0,1fr)] items-baseline">
              <span className={cx("font-serif text-[20px] italic", isCorrect ? "text-seal" : isChosen ? "text-mark" : "text-ash")}>{LETTERS[i]}</span>
              <span className="text-[16.5px] leading-relaxed">
                <span className={cx(isCorrect ? "text-ink" : isChosen ? "text-ink line-through decoration-mark decoration-[1.5px]" : "text-graphite")}>{o}</span>
                {isCorrect && <span className="ml-2 font-mono text-[11.5px] text-seal">{isChosen ? "your answer · correct" : "the answer"}</span>}
                {isChosen && !isCorrect && <span className="ml-2 font-mono text-[11.5px] text-mark">your answer</span>}
              </span>
            </div>
            {/* The misconception behind each wrong option, as a margin note; the one you chose is set in vermilion. */}
            {m && (
              <aside className={cx("ml-9 mt-2 border-l pl-3 text-[13px] leading-snug xl:ml-0 xl:mt-0", isChosen ? "border-mark text-ink" : "border-rule text-graphite")}>
                <span className={cx("font-serif italic", isChosen ? "text-mark" : "text-ash")}>Why {LETTERS[i]}. is wrong — </span>
                {m.misconception}
                <span className="mt-1 flex flex-wrap gap-x-2">
                  {m.sources.map((s) => (
                    <FactMark key={s.idx} idx={s.idx} tone={isChosen ? "mark" : "ink"} />
                  ))}
                </span>
              </aside>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function ShortCase({ r }: { r: ResultItem }) {
  const g = r.grade;
  const sources = new Map(r.sources.map((s) => [s.idx, s]));
  const pending = !g || g.verdict === null;
  return (
    <div className="mt-6 space-y-6">
      <div className="grid gap-x-10 gap-y-5 md:grid-cols-2">
        <div>
          <Label>Your answer</Label>
          <p className="mt-2 whitespace-pre-wrap font-serif text-[19px] italic leading-snug text-ink">{r.answer_text?.trim() ? `“${r.answer_text}”` : <span className="text-ash">No answer given.</span>}</p>
        </div>
        {r.model_answer && (
          <div>
            <Label>Model answer</Label>
            <p className="mt-2 font-serif text-[19px] leading-snug text-ink">{r.model_answer}</p>
          </div>
        )}
      </div>
      {pending ? (
        <p className="border-l-2 border-amber pl-4 text-[14px] text-graphite">
          The checker was not sure enough{g?.confidence != null ? ` (confidence ${g.confidence}, below 70)` : ""}, so an educator will grade this answer. It does not count until then.
        </p>
      ) : (
        <div className="border-l border-rule-strong pl-4">
          <p className="text-[12.5px] text-ash">
            Graded by {g.by === "educator" ? "an educator" : "the checker model"}
            {g.confidence != null && <span className="num"> · confidence {g.confidence}</span>}
            {g.deferred && g.by === "educator" && " · after deferral"}
          </p>
          {g.reason && <p className="mt-1.5 font-serif text-[18px] leading-snug text-ink">{g.reason}</p>}
          <div className="mt-3">
            <FactChips idxs={g.fact_idxs} facts={sources} label="Graded against" tone="ink" />
          </div>
        </div>
      )}
    </div>
  );
}

function Report({ quiz, result, onRefresh }: { quiz: QuizOut; result: AttemptResult | null; onRefresh: () => Promise<void> }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const byId = new Map(result?.results.map((r) => [r.question_id, r]));
  const attemptId = result?.attempt_id ?? quiz.attempt_id;

  const newQuiz = async () => {
    setBusy(true);
    setError(null);
    try {
      const next = await createQuiz(quiz.document_id, 10, 600, "practice", SHORT_IN_PRACTICE);
      router.push(`/quiz/${next.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  const refresh = async () => {
    setRefreshing(true);
    setError(null);
    try {
      await onRefresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRefreshing(false);
    }
  };

  const score = result ? pct(result.score, result.total) : null;
  const verdict = score === null ? "" : score >= 80 ? "A strong paper." : score >= 50 ? "A paper with gaps." : "A paper to learn from.";
  return (
    <SourceProvider documentId={quiz.document_id}>
      <header className="grid gap-12 pb-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <Label>{quiz.mode === "review" ? "Report · review examination" : "Report · examination"}</Label>
          {result ? (
            <p className="mt-10 font-serif text-[140px] leading-[0.78] tracking-[-0.055em] [font-variation-settings:'opsz'_72] sm:text-[200px]">
              <CountUp value={result.score} />
              <span className="text-ash">/{result.total}</span>
            </p>
          ) : (
            <h1 className="mt-4 font-serif text-[52px] leading-tight">This paper has been handed in.</h1>
          )}
        </div>
        <div className="self-end">
          {result && (
            <>
              <h1 className="font-serif text-[40px] leading-[1.02] tracking-[-0.02em]">
                <Words>{verdict}</Words>
              </h1>
              <p className="mt-4 font-serif text-[19px] leading-[1.45] text-graphite">
                {score}% correct.{" "}
                {result.weak_concepts.length > 0 && (
                  <>
                    The wrong answers point to <span className="text-ink">{result.weak_concepts.map((w) => w.concept).join(", ")}</span>.
                  </>
                )}
                {result.pending_review > 0 && <span className="text-amber"> {result.pending_review} short {result.pending_review > 1 ? "answers wait" : "answer waits"} for an educator.</span>}
              </p>
            </>
          )}
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3">
            <Button onClick={newQuiz} busy={busy}>
              {busy ? "Setting a new paper…" : "A new paper, no repeats →"}
            </Button>
            {result && result.pending_review > 0 && (
              <Button variant="line" onClick={refresh} busy={refreshing}>
                Check grading again
              </Button>
            )}
            {attemptId && <Go href={`/verify?attempt=${attemptId}`}>Verify my result</Go>}
            <Go href={`/verify?quiz=${quiz.id}`}>Verify this paper</Go>
          </div>
          {attemptId && <p className="mt-3 text-[12.5px] text-ash">A result can be verified once an educator anchors results, or after you claim a certificate.</p>}
          {error && (
            <div className="mt-4">
              <ErrorBox message={error} />
            </div>
          )}
        </div>
      </header>

      {/* The results table. */}
      <section aria-label="Results by question">
        <DoubleRule />
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-rule-strong">
              <th className="smallcaps w-14 py-2 font-medium text-ash">No.</th>
              <th className="smallcaps py-2 font-medium text-ash">Question</th>
              <th className="smallcaps hidden w-32 py-2 font-medium text-ash md:table-cell">Level</th>
              <th className="smallcaps hidden w-36 py-2 font-medium text-ash lg:table-cell">Cited</th>
              <th className="smallcaps w-24 py-2 text-right font-medium text-ash">Result</th>
            </tr>
          </thead>
          <tbody>
            {quiz.questions.map((q) => {
              const r = byId.get(q.id);
              const o = outcome(r);
              return (
                <tr key={q.id} className="group border-b border-rule">
                  <td className="py-3 align-baseline font-serif text-[18px] italic text-ash">{q.position}</td>
                  <td className="py-3 pr-4 align-baseline">
                    <a href={`#q-${q.position}`} className="line-clamp-1 font-serif text-[17px] text-ink group-hover:underline group-hover:underline-offset-4">
                      {q.stem}
                    </a>
                  </td>
                  <td className="hidden py-3 align-baseline text-[13px] capitalize text-graphite md:table-cell">
                    {q.bloom_level}
                    {q.qtype === "short" && " · short"}
                  </td>
                  <td className="hidden py-3 align-baseline lg:table-cell">
                    <span className="flex flex-wrap gap-x-2">{(r?.sources ?? []).map((s) => <FactMark key={s.idx} idx={s.idx} tone="ink" />)}</span>
                  </td>
                  <td className={cx("py-3 text-right align-baseline", SYM_COLOR[o.tone])}>
                    <span className="font-serif text-[20px]">{o.sym}</span>
                    <span className="sr-only"> {o.label}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      {/* Each question as a case, its evidence as footnotes. */}
      <div className="mt-6">
        {quiz.questions.map((q) => {
          const r = byId.get(q.id);
          const o = outcome(r);
          return (
            <article key={q.id} id={`q-${q.position}`} className="scroll-mt-28 border-b border-rule-strong py-14">
              <div className="grid gap-x-12 gap-y-4 lg:grid-cols-[140px_minmax(0,1fr)]">
                <div>
                  <p className="num font-serif text-[64px] font-light leading-[0.8] tracking-[-0.04em] [font-variation-settings:'opsz'_72]">{q.position}</p>
                  <p className="mt-3 text-[12.5px] text-ash">
                    <span className="capitalize">{q.bloom_level}</span>
                    {q.qtype === "short" && " · short answer"}
                  </p>
                  {r && <Status tone={o.tone === "neutral" ? "neutral" : o.tone} className="mt-2">{o.label}</Status>}
                </div>
                <div className="min-w-0">
                  <h2 className="max-w-[46rem] font-serif text-[28px] leading-[1.2] tracking-[-0.012em] text-ink">{q.stem}</h2>
                  {q.qtype === "short" ? r && <ShortCase r={r} /> : <McqCase q={q} r={r} />}
                  {(r?.sources?.length ?? 0) > 0 && (
                    <div className="mt-8 max-w-[46rem]">
                      <p className="mb-2 font-serif text-[15px] italic text-ash">The answer rests on</p>
                      <Footnotes items={r!.sources} tone="seal" />
                    </div>
                  )}
                  {r && r.misconceptions.some((m) => m.option === r.chosen) && (
                    <div className="mt-6 max-w-[46rem]">
                      <p className="mb-2 font-serif text-[15px] italic text-mark">Your answer drew on</p>
                      {r.misconceptions
                        .filter((m) => m.option === r.chosen)
                        .flatMap((m) => m.sources)
                        .map((s) => (
                          <Evidence key={s.idx} s={s} tone="mark" className="mb-3" />
                        ))}
                    </div>
                  )}
                  {!r && q.fact_idxs && <p className="mt-4 font-mono text-[12px] text-ash">Sources: {q.fact_idxs.map((f) => `F${f}`).join(", ")}</p>}
                  <p className="mt-8">
                    <Go href={`/verify?question=${q.id}`}>Verify this question on chain</Go>
                  </p>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </SourceProvider>
  );
}

// ---------------------------------------------------------------- Route
function Quiz() {
  const { id } = useParams<{ id: string }>();
  const { data: loaded, error: loadError, reload: load, setData: setQuiz } = useLoad<QuizOut>(() => getQuiz(id), id);
  const quiz = loaded;
  const [fresh, setResult] = useState<AttemptResult | null>(null);
  const [actionError, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // After a refresh the result is reloaded from the API; this tab's sessionStorage is only a fallback.
  const attemptId = fresh ? null : (quiz?.attempt_id ?? null);
  const { data: loadedResult, error: resultError, reload: reloadResult } = useLoad<AttemptResult | null>(() => (attemptId ? getAttempt(attemptId) : Promise.resolve(null)), attemptId);
  const fallback = quiz?.submitted ? stored<AttemptResult>(`sq_result_${id}`) : null;
  const result = fresh ?? loadedResult ?? fallback;
  const error = loadError ?? actionError;

  const begin = async () => {
    setBusy(true);
    try {
      setQuiz(await startQuiz(id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  // "Check grading again": reload through GET /attempts/{id} (an educator may have graded a deferred answer).
  const refreshResult = async () => {
    const attempt = result?.attempt_id ?? quiz?.attempt_id;
    if (!attempt) return;
    const next = await getAttempt(attempt);
    store(`sq_result_${id}`, next);
    setResult(next);
  };

  const onSubmitted = useCallback(
    (r: AttemptResult) => {
      setResult(r);
      load(); // reload so fact_idxs appear
      window.scrollTo({ top: 0 });
    },
    [load],
  );

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!quiz) return <PageGhost label="Fetching the paper…" />;
  if (quiz.status === "generating") return <Generating id={id} onDone={load} />;
  if (quiz.status === "failed")
    return (
      <div className="max-w-2xl">
        <Label>Examination</Label>
        <h1 className="mt-5 font-serif text-[56px] leading-[0.95] tracking-[-0.03em]">This paper could not be set.</h1>
        <p className="mt-5 font-serif text-[20px] text-graphite">No question passed every check, or the paper could not be sealed on chain. Nothing was counted against you.</p>
        <div className="mt-8 flex flex-wrap gap-6">
          <ButtonLink href={`/documents/${quiz.document_id}`}>Back to the textbook</ButtonLink>
          <Go href={`/documents/${quiz.document_id}/metrics`}>See why in Metrics</Go>
        </div>
      </div>
    );
  if (quiz.submitted && !result) {
    if (resultError) return <ErrorBox message={resultError} onRetry={reloadResult} />;
    return <Loading label="Fetching your report…" />;
  }
  if (quiz.submitted || result) return <Report quiz={quiz} result={result} onRefresh={refreshResult} />;
  if (!quiz.started_at) return <StartScreen quiz={quiz} onBegin={begin} busy={busy} />;
  return <Taking quiz={quiz} onSubmitted={onSubmitted} />;
}

export function QuizView() {
  return (
    <AuthedPage>
      <Quiz />
    </AuthedPage>
  );
}
