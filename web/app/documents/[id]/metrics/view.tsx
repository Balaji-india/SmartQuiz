"use client";

import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { useLoad } from "@/lib/use-load";
import { AuthedPage } from "@/components/shell";
import { DoubleRule, Empty, ErrorBox, Figure, Notice, PageGhost, PageHead } from "@/components/ui";
import { getMetrics } from "@/lib/api";
import { cx, pct } from "@/lib/format";
import type { MetricsOut } from "@/lib/types";

const GATE_LABEL: Record<string, string> = {
  gate1: "Gate 1 — grounded in the cited facts",
  gate2: "Gate 2 — every wrong option is false",
  gate3: "Gate 3 — answerable as written",
  generator_error: "Malformed by the writer",
};
const BLOOM = ["remember", "understand", "apply", "analyze"] as const;

/** A numbered table with its caption above, as in a paper's appendix. */
function Table({ n, caption, children }: { n: number; caption: ReactNode; children: ReactNode }) {
  return (
    <figure className="min-w-0">
      <figcaption className="border-b border-rule-strong pb-2 text-[13.5px] text-graphite">
        <span className="font-serif text-[16px] italic text-ink">Table {n}.</span> {caption}
      </figcaption>
      {children}
    </figure>
  );
}

function CountRow({ label, value, max, tone = "ink" }: { label: string; value: number; max: number; tone?: "ink" | "mark" | "seal" }) {
  const fill = { ink: "bg-ink", mark: "bg-mark", seal: "bg-seal" }[tone];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_6rem_3rem] items-baseline gap-x-4 border-b border-rule py-3">
      <span className="text-[14.5px] text-ink">{label}</span>
      <span className="h-[3px] bg-rule">
        <span className={cx("block h-full origin-left transition-transform duration-700 ease-[var(--ease-out)]", fill)} style={{ transform: `scaleX(${max ? value / max : 0})` }} />
      </span>
      <span className="num text-right font-mono text-[13px] text-ink">{value}</span>
    </div>
  );
}

function Metrics() {
  const { id } = useParams<{ id: string }>();
  const { data: m, error, reload } = useLoad<MetricsOut>(() => getMetrics(id), id, "metrics");

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!m) return <PageGhost label="Compiling the appendix…" />;

  const rejected = Object.values(m.rejected_by_gate).reduce((a, b) => a + b, 0);
  const max = Math.max(m.accepted, ...Object.values(m.rejected_by_gate), 1);
  const bloomMax = Math.max(1, ...BLOOM.map((b) => m.bloom_levels?.[b] ?? 0));
  return (
    <div>
      <PageHead
        title="Methods."
        dek={
          m.candidates ? (
            <>
              {m.candidates} candidate questions were written and <span className="text-ink">{m.accepted}</span> kept ({pct(m.accepted, m.candidates)}%). Every rejection below was made by a model of a
              different family from the one that wrote the question.
            </>
          ) : (
            "Every candidate question, and why it was kept or struck."
          )
        }
      />

      {m.same_family_checker_used && (
        <div className="mb-8">
          <Notice tone="amber" title={`Emergency fallback: a same-family checker made ${m.same_family_gate_calls} gate calls.`}>
            Those checks came from the generator’s own model family, so they are less independent.
          </Notice>
        </div>
      )}

      {m.candidates === 0 ? (
        <Empty title="Nothing to report yet.">Sit an examination from this volume and its checks are tabulated here.</Empty>
      ) : (
        <>
          <DoubleRule />
          <div className="grid grid-cols-2 gap-x-8 gap-y-10 py-10 md:grid-cols-4">
            <Figure value={m.candidates} label="questions written" />
            <Figure value={m.accepted} label={`kept · ${rejected} struck by the gates`} />
            <Figure value={m.avg_dependence === null ? "—" : m.avg_dependence.toFixed(2)} label="dependence on your notes (1 = needs them)" />
            <Figure value={Math.round(m.repeat_rate_between_quizzes * 100)} unit="%" label="target facts repeated across practice papers" />
          </div>

          <div className="grid gap-x-16 gap-y-14 border-t border-rule pt-10 lg:grid-cols-2">
            <Table n={1} caption="Candidates by outcome.">
              <CountRow label="Kept" value={m.accepted} max={max} tone="seal" />
              {Object.entries(m.rejected_by_gate).map(([gate, n]) => (
                <CountRow key={gate} label={`Struck · ${GATE_LABEL[gate] ?? gate}`} value={n} max={max} tone="mark" />
              ))}
              <div className="num grid grid-cols-3 gap-4 pt-4 text-[13px]">
                <p>
                  <span className="block font-serif text-[26px] text-ink">{m.duplicates_blocked.fingerprint}</span>
                  <span className="text-graphite">duplicate facts blocked</span>
                </p>
                <p>
                  <span className="block font-serif text-[26px] text-ink">{m.duplicates_blocked.cosine}</span>
                  <span className="text-graphite">near-duplicate stems</span>
                </p>
                <p>
                  <span className="block font-serif text-[26px] text-ink">{m.flagged_general}</span>
                  <span className="text-graphite">flagged general knowledge</span>
                </p>
              </div>
            </Table>

            <Table n={2} caption="Kept questions by Bloom level.">
              {BLOOM.map((b) => (
                <CountRow key={b} label={b[0].toUpperCase() + b.slice(1)} value={m.bloom_levels?.[b] ?? 0} max={bloomMax} />
              ))}
              <div className="num grid grid-cols-3 gap-4 pt-4 text-[13px]">
                <p title="The checker judged a different Bloom level than the one asked">
                  <span className="block font-serif text-[26px] text-ink">{m.bloom_mismatches}</span>
                  <span className="text-graphite">level mismatches</span>
                </p>
                <p>
                  <span className="block font-serif text-[26px] text-ink">{m.short_questions}</span>
                  <span className="text-graphite">short answers</span>
                </p>
                <p>
                  <span className="block font-serif text-[26px] text-ink">{m.deferred_grades}</span>
                  <span className="text-graphite">grades deferred to an educator</span>
                </p>
              </div>
            </Table>
          </div>

          <div className="mt-16">
            <Table n={3} caption="Most frequent reasons for striking a question.">
              {m.top_reasons.length === 0 ? (
                <p className="py-6 font-serif text-[19px] italic text-graphite">No question has been struck yet.</p>
              ) : (
                <ol>
                  {m.top_reasons.map((r, i) => (
                    <li key={i} className="grid gap-x-8 gap-y-1 border-b border-rule py-4 md:grid-cols-[17rem_minmax(0,1fr)_3rem]">
                      <span className="text-[13px] text-graphite">{GATE_LABEL[r.gate] ?? r.gate}</span>
                      <span className="font-serif text-[18px] leading-snug text-ink">{r.reason}</span>
                      <span className="num text-right font-mono text-[13px] text-ink">×{r.count}</span>
                    </li>
                  ))}
                </ol>
              )}
            </Table>
          </div>
        </>
      )}
    </div>
  );
}

export function MetricsView() {
  return (
    <AuthedPage>
      <Metrics />
    </AuthedPage>
  );
}
