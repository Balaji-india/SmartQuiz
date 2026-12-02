"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useLoad, useMe } from "@/lib/use-load";
import { AuthedPage } from "@/components/shell";
import { Button, ButtonLink, ChainBadge, DoubleRule, Empty, ErrorBox, ExplorerLink, Figure, Hash, Label, Notice, PageGhost, PageHead, Status, Tabs } from "@/components/ui";
import { RevokeForm } from "@/components/badges";
import { FactMark } from "@/components/facts";
import {
  anchorResults,
  cosignDocument,
  getEducatorResults,
  getGradingQueue,
  gradeAnswer,
  listAllBadges,
  listEducatorDocuments,
  revokeBadge,
  revokeDocument,
} from "@/lib/api";
import { cx, dateTime, plural, shortDate } from "@/lib/format";
import type { AnchorOut, CoSignResultOut, EducatorBadgeOut, EducatorDocumentOut, EducatorResultsOut, GradeDoneOut, GradingItemOut, Verdict } from "@/lib/types";

type Tab = "documents" | "grading" | "results" | "badges";
const TAB_IDS: Tab[] = ["documents", "grading", "results", "badges"];

/** The explorer link of another tx, from a known explorer URL of the same network (…/tx/0x…). */
function txUrl(knownExplorerUrl: string | null, tx: string | null): string | null {
  if (!knownExplorerUrl || !tx) return null;
  return /\/tx\/0x[0-9a-fA-F]+$/.test(knownExplorerUrl) ? knownExplorerUrl.replace(/0x[0-9a-fA-F]+$/, tx) : null;
}

// ---- Volumes: co-sign, revoke ----
function VolumeRow({ doc, onChange, n }: { doc: EducatorDocumentOut; onChange: (d: EducatorDocumentOut) => void; n: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signed, setSigned] = useState<CoSignResultOut | null>(null);
  const registered = doc.register_tx !== null && doc.fact_root !== null;

  const cosign = async () => {
    setBusy(true);
    setError(null);
    try {
      const out = await cosignDocument(doc.id);
      setSigned(out);
      onChange({ ...doc, cosign: { educator_address: out.educator_address, at: new Date().toISOString(), cosign_tx: out.cosign_tx } });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="grid gap-x-8 gap-y-3 border-b border-rule py-6 lg:grid-cols-[2.5rem_minmax(0,1.4fr)_minmax(0,1fr)_auto]">
      <span className="font-serif text-[17px] italic text-ash">{n}.</span>
      <div className="min-w-0">
        <p className={cx("truncate font-serif text-[26px] leading-tight tracking-[-0.015em]", doc.revoked && "text-ash line-through decoration-mark")}>{doc.filename}</p>
        <p className="num mt-1 text-[13px] text-graphite">
          {plural(doc.fact_count, "fact")} · {plural(doc.sections_count, "section")} · added {shortDate(doc.created_at)}
        </p>
      </div>
      <div className="space-y-1.5 text-[13px]">
        {doc.fact_root ? <Hash value={doc.fact_root} label="Root" /> : <p className="text-graphite">Not registered on chain yet.</p>}
        {doc.cosign && (
          <p className="flex flex-wrap items-baseline gap-x-3">
            <Hash value={doc.cosign.educator_address} label="Signed" />
            <span className="text-ash">{dateTime(doc.cosign.at)}</span>
            <ExplorerLink url={signed?.explorer_url ?? txUrl(doc.explorer_url, doc.cosign.cosign_tx)}>tx</ExplorerLink>
          </p>
        )}
        {signed && <Hash value={signed.signature} label="EIP-712" />}
        <div className="flex flex-wrap gap-x-4">
          {doc.revoked ? <Status tone="mark">revoked</Status> : doc.cosign ? <Status tone="seal">co-signed</Status> : <Status tone="amber">not co-signed</Status>}
          <ChainBadge status={doc.chain_status} />
        </div>
      </div>
      {!doc.revoked && (
        <div className="flex flex-col items-start gap-3 lg:items-end">
          <Button size="sm" variant={doc.cosign ? "line" : "ink"} onClick={cosign} busy={busy} disabled={!registered} title={registered ? undefined : "Register the fact root on chain first"}>
            {busy ? "Signing and sending…" : doc.cosign ? "Co-sign again" : "Co-sign the fact root"}
          </Button>
          <RevokeForm what="volume" onRevoke={async (reason) => onChange(await revokeDocument(doc.id, reason))} />
        </div>
      )}
      {error && (
        <div className="lg:col-span-4">
          <ErrorBox message={error} />
        </div>
      )}
    </li>
  );
}

function Volumes() {
  const { data, error, reload, setData } = useLoad<EducatorDocumentOut[]>(listEducatorDocuments, "docs");
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <div className="ghost h-40" />;
  if (data.length === 0) return <Empty title="No volumes yet.">Volumes appear here once a learner’s textbook is set.</Empty>;
  return (
    <div>
      <p className="max-w-3xl font-serif text-[19px] leading-[1.45] text-graphite">
        Co-signing puts your EIP-712 signature over a volume’s fact root on chain: you vouch that these facts are the course material. Revoking marks it on chain; its questions then read as revoked on
        Verify and no new certificates are minted from it.
      </p>
      <ol className="mt-6 border-t border-rule-strong">
        {data.map((d, i) => (
          <VolumeRow key={d.id} n={i + 1} doc={d} onChange={(next) => setData(data.map((x) => (x.id === next.id ? next : x)))} />
        ))}
      </ol>
    </div>
  );
}

// ---- Marking: one answer, its scheme and the checker's view on one sheet ----
const VERDICTS: { v: Verdict; label: string; variant: "ink" | "line" | "danger" }[] = [
  { v: "correct", label: "Correct", variant: "ink" },
  { v: "partial", label: "Partly correct", variant: "line" },
  { v: "incorrect", label: "Incorrect", variant: "danger" },
];

function MarkingSheet({ item, onDone }: { item: GradingItemOut; onDone: (out: GradeDoneOut, verdict: Verdict) => void }) {
  const [busy, setBusy] = useState<Verdict | null>(null);
  const [error, setError] = useState<string | null>(null);
  const grade = async (v: Verdict) => {
    setBusy(v);
    setError(null);
    try {
      onDone(await gradeAnswer(item.grade_id, v), v);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };
  const conf = item.checker.confidence;
  return (
    <li className="border-t-2 border-rule-strong py-8 animate-enter">
      <p className="text-[12.5px] text-ash">
        Short answer · deferred by the checker · attempt <span className="font-mono">{item.attempt_id.slice(0, 8)}</span>
      </p>
      <h3 className="mt-2 max-w-4xl font-serif text-[30px] leading-[1.15] tracking-[-0.015em]">{item.stem}</h3>
      <div className="mt-8 grid gap-x-14 gap-y-10 lg:grid-cols-2">
        <div className="space-y-8">
          <div>
            <Label>The learner wrote</Label>
            <p className="mt-2 whitespace-pre-wrap font-serif text-[21px] italic leading-snug">{item.answer_text ? `“${item.answer_text}”` : <span className="text-ash">(blank)</span>}</p>
          </div>
          <div>
            <Label>Model answer</Label>
            <p className="mt-2 font-serif text-[19px] leading-snug text-graphite">{item.model_answer ?? "—"}</p>
          </div>
        </div>
        <div>
          <Label>Marking scheme — grade only against these facts</Label>
          <ol className="mt-3 border-t border-rule">
            {item.facts.map((f) => (
              <li key={f.idx} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-2 border-b border-rule py-3">
                <span className="pt-1">
                  <FactMark idx={f.idx} tone="ink" />
                </span>
                <p className="font-serif text-[18px] leading-snug">
                  {f.text} <span className="num font-sans text-[12px] text-ash">p.&nbsp;{f.page}</span>
                </p>
              </li>
            ))}
          </ol>
          <div className="mt-6 border-l-2 border-amber pl-4">
            <p className="text-[12.5px] text-ash">The checker model suggests</p>
            <p className="mt-1 font-serif text-[22px] capitalize leading-none">{item.checker.verdict ?? "no verdict"}</p>
            {conf !== null && (
              <div className="mt-3 flex items-center gap-3">
                <div className="relative h-[3px] flex-1 bg-rule">
                  <div className="h-full origin-left bg-amber" style={{ transform: `scaleX(${conf / 100})` }} />
                  <span className="absolute -top-1.5 h-[11px] w-px bg-ink" style={{ left: "70%" }} title="Deferral threshold: 70" />
                </div>
                <span className="num font-mono text-[12px] text-graphite">{conf}/100</span>
              </div>
            )}
            {item.checker.reason && <p className="mt-2 text-[13.5px] text-graphite">{item.checker.reason}</p>}
          </div>
        </div>
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-rule pt-5">
        <span className="mr-2 font-serif text-[18px] italic">Your mark:</span>
        {VERDICTS.map(({ v, label, variant }) => (
          <Button key={v} variant={variant} onClick={() => grade(v)} busy={busy === v} disabled={busy !== null}>
            {label}
          </Button>
        ))}
      </div>
      {error && (
        <div className="mt-4">
          <ErrorBox message={error} />
        </div>
      )}
    </li>
  );
}

function Marking({ data, error, reload, setData }: { data: GradingItemOut[] | null; error: string | null; reload: () => void; setData: (d: GradingItemOut[]) => void }) {
  const [done, setDone] = useState<(GradeDoneOut & { verdict: Verdict })[]>([]);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <div className="ghost h-64" />;
  return (
    <div className="space-y-4">
      {done.length > 0 && (
        <Notice tone="seal" title={`Marked ${plural(done.length, "answer")} just now.`}>
          {done.map((d) => (
            <span key={d.grade_id} className="block">
              <span className="capitalize">{d.verdict}</span> · attempt <span className="font-mono">{d.attempt_id.slice(0, 8)}</span> —{" "}
              {d.grading_status === "final" ? "now final and ready to anchor under Results" : "still has answers waiting"}
            </span>
          ))}
        </Notice>
      )}
      {data.length === 0 ? (
        <Empty title="Nothing to mark." action={<Button variant="line" onClick={reload}>Look again</Button>}>
          The checker sends a short answer here when its confidence is below 70. In practice it is usually sure, so this queue is often empty.
        </Empty>
      ) : (
        <ol>
          {data.map((item) => (
            <MarkingSheet
              key={item.grade_id}
              item={item}
              onDone={(out, verdict) => {
                setData(data.filter((x) => x.grade_id !== item.grade_id));
                setDone((prev) => [{ ...out, verdict }, ...prev]);
              }}
            />
          ))}
        </ol>
      )}
    </div>
  );
}

// ---- Results: anchoring ----
function Results() {
  const { data, error, reload } = useLoad<EducatorResultsOut>(getEducatorResults, "results");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [anchored, setAnchored] = useState<AnchorOut | null>(null);

  const anchor = async () => {
    setBusy(true);
    setActionError(null);
    try {
      setAnchored(await anchorResults());
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <div className="ghost h-64" />;
  return (
    <div>
      <div className="grid gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="grid grid-cols-3 gap-6">
          <Figure value={data.unanchored} label="final results waiting" />
          <Figure value={data.pending_grading} label="waiting for a mark" />
          <Figure value={data.batches.length} label="batches on chain" />
        </div>
        <div>
          <p className="font-serif text-[28px] leading-[1.1] tracking-[-0.015em]">
            {data.unanchored > 0 ? `${plural(data.unanchored, "result")} ready to anchor.` : "Everything final is anchored."}
          </p>
          <p className="mt-3 text-[14px] text-graphite">Each attempt hash (paper, answers, score, marks, salt) becomes a leaf; one transaction puts the batch root on chain. Only hashes travel.</p>
          <Button className="mt-6" variant="mark" onClick={anchor} busy={busy} disabled={data.unanchored === 0}>
            {busy ? "Anchoring on Polygon Amoy…" : "Anchor results"}
          </Button>
          {anchored && (
            <div className="mt-5 space-y-1.5 border-l-2 border-seal pl-4 text-[13px] animate-enter">
              <p className="font-medium text-seal">Anchored {plural(anchored.count, "result")}.</p>
              <Hash value={anchored.root} label="Root" long />
              <div>
                <Hash value={anchored.batch_id} label="Batch" long />
              </div>
              <div className="flex gap-4">
                <ChainBadge status={anchored.chain_status} />
                <ExplorerLink url={anchored.explorer_url}>Anchor transaction</ExplorerLink>
              </div>
            </div>
          )}
          {actionError && (
            <div className="mt-4">
              <ErrorBox message={actionError} />
            </div>
          )}
        </div>
      </div>

      {data.batches.length > 0 && (
        <table className="mt-14 w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-rule-strong">
              <th className="smallcaps py-2 font-medium text-ash">Batch root</th>
              <th className="smallcaps w-24 py-2 text-right font-medium text-ash">Results</th>
              <th className="smallcaps hidden w-48 py-2 text-right font-medium text-ash sm:table-cell">Anchored</th>
              <th className="smallcaps w-20 py-2 text-right font-medium text-ash">Tx</th>
            </tr>
          </thead>
          <tbody>
            {data.batches.map((b) => (
              <tr key={b.batch_id} className="border-b border-rule">
                <td className="py-3 align-baseline">
                  <Hash value={b.root} long />
                </td>
                <td className="num py-3 text-right align-baseline font-mono text-[13px]">{b.count}</td>
                <td className="hidden py-3 text-right align-baseline text-[13px] text-graphite sm:table-cell">{dateTime(b.created_at)}</td>
                <td className="py-3 text-right align-baseline">
                  {b.explorer_url ? <ExplorerLink url={b.explorer_url}>view</ExplorerLink> : <span className="text-ash">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mt-4 text-[12.5px] text-ash">A learner checks one result under Verify → Result with its attempt ID (“Verify my result” on their report).</p>
    </div>
  );
}

// ---- Certificates: revoke ----
function Certificates() {
  const { data, error, reload, setData } = useLoad<EducatorBadgeOut[]>(listAllBadges, "badges");
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <div className="ghost h-64" />;
  if (data.length === 0) return <Empty title="No certificates issued yet.">Learners claim one when they master a concept.</Empty>;
  return (
    <table className="w-full border-collapse text-left">
      <thead>
        <tr className="border-b border-rule-strong">
          <th className="smallcaps w-16 py-2 font-medium text-ash">No.</th>
          <th className="smallcaps py-2 font-medium text-ash">Concept</th>
          <th className="smallcaps hidden py-2 font-medium text-ash md:table-cell">Learner</th>
          <th className="smallcaps hidden py-2 font-medium text-ash lg:table-cell">Holder</th>
          <th className="smallcaps w-56 py-2 text-right font-medium text-ash">Standing</th>
        </tr>
      </thead>
      <tbody>
        {data.map((b) => (
          <tr key={b.id} className="border-b border-rule align-top">
            <td className="num py-4 font-mono text-[13px] text-ash">{b.token_id ?? "—"}</td>
            <td className="py-4 pr-4">
              <p className={cx("font-serif text-[20px] leading-tight", b.revoked && "text-ash line-through decoration-mark")}>{b.concept}</p>
              <p className="mt-1 text-[12.5px] text-ash">
                issued {shortDate(b.created_at)}
                {b.token_id !== null && (
                  <>
                    {" · "}
                    <Link href={`/verify?badge=${b.token_id}`} className="ink-link text-ink">
                      verify
                    </Link>
                  </>
                )}
              </p>
            </td>
            <td className="hidden py-4 pr-4 font-serif text-[17px] md:table-cell">{b.learner_name}</td>
            <td className="hidden py-4 pr-4 lg:table-cell">
              <Hash value={b.holder_address} />
            </td>
            <td className="py-4 text-right">
              {b.revoked ? (
                <Status tone="mark">revoked</Status>
              ) : (
                <div className="flex flex-col items-end gap-2">
                  <Status tone="seal">valid</Status>
                  <RevokeForm
                    what="certificate"
                    onRevoke={async (reason) => {
                      const out = await revokeBadge(b.id, reason);
                      setData(data.map((x) => (x.id === b.id ? { ...x, ...out } : x)));
                    }}
                  />
                </div>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Educator() {
  const params = useSearchParams();
  const router = useRouter();
  const { data: me, error } = useMe();
  const queue = useLoad<GradingItemOut[]>(getGradingQueue, "grading");
  const raw = params.get("tab");
  const tab: Tab = TAB_IDS.includes(raw as Tab) ? (raw as Tab) : "documents";

  if (error) return <ErrorBox message={error} />;
  if (!me) return <PageGhost />;
  if (me.role !== "educator")
    return (
      <div className="max-w-2xl">
        <Label>Educator</Label>
        <h1 className="mt-5 font-serif text-[64px] leading-[0.92] tracking-[-0.035em]">For educators only.</h1>
        <p className="mt-5 font-serif text-[20px] text-graphite">
          This register is for course educators: co-signing, marking, anchoring and revocation. An account is made an educator with{" "}
          <code className="font-mono text-[14px] text-ink">api/scripts/make_educator.py &lt;email&gt;</code>.
        </p>
        <div className="mt-8">
          <ButtonLink href="/" variant="line">
            Back to the index
          </ButtonLink>
        </div>
      </div>
    );

  return (
    <div>
      <PageHead
        title="The register"
        size="md"
        dek="Volumes to vouch for, answers to mark, results to anchor and certificates to stand behind. Every action is signed with your educator key (EIP-712); the SmartQuiz issuer sends the transaction and pays the gas."
      />
      <DoubleRule className="mb-2" />
      <Tabs
        label="Register sections"
        active={tab}
        onChange={(t) => router.replace(`/educator?tab=${t}`)}
        tabs={[
          { id: "documents", label: "Volumes" },
          { id: "grading", label: "Marking", count: queue.data?.length },
          { id: "results", label: "Results" },
          { id: "badges", label: "Certificates" },
        ]}
      />
      <div key={tab} className="mt-10 animate-enter">
        {tab === "documents" && <Volumes />}
        {tab === "grading" && <Marking data={queue.data} error={queue.error} reload={queue.reload} setData={queue.setData} />}
        {tab === "results" && <Results />}
        {tab === "badges" && <Certificates />}
      </div>
    </div>
  );
}

export function EducatorView() {
  return (
    <AuthedPage>
      <Educator />
    </AuthedPage>
  );
}
