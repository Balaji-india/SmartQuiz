"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import { useLoad, useToken } from "@/lib/use-load";
import { AppShell, PublicShell, ShellFallback } from "@/components/shell";
import { ExplorerLink, Hash, Label, Tabs, Words } from "@/components/ui";
import { verifyAttempt, verifyBadge, verifyFact, verifyQuestion, verifyQuiz } from "@/lib/api";
import { cx } from "@/lib/format";
import type { ChainStatus, VerifiedFact, VerifyAttemptOut, VerifyBadgeOut, VerifyQuestionOut, VerifyQuizOut } from "@/lib/types";

// The URL param is the tab id: ?question= ?quiz= ?attempt= ?badge=
const TABS = [
  { id: "question", label: "Question", cmd: "question", placeholder: "question id", help: "Is this question built from facts of a registered document?" },
  { id: "quiz", label: "Paper", cmd: "paper", placeholder: "quiz id", help: "Is this paper exactly what was sealed before the attempt?" },
  { id: "attempt", label: "Result", cmd: "result", placeholder: "attempt id", help: "Is this score exactly what an educator anchored?" },
  { id: "badge", label: "Certificate", cmd: "certificate", placeholder: "token number, e.g. 3", help: "Is this certificate genuine, and does it still stand?" },
] as const;
type Tab = (typeof TABS)[number]["id"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[1-9][0-9]{0,8}$/;
const valid = (tab: Tab, value: string) => (tab === "badge" ? TOKEN.test(value) : UUID.test(value));

// ---------------------------------------------------------------- The record's typography
type State = "pass" | "fail" | "none";

/** One line of the record: label, leader dots, value, and a PASS/FAIL verdict in the right column. */
function Line({ k, children, state }: { k: ReactNode; children?: ReactNode; state?: State }) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_3.5rem] items-baseline gap-x-4 py-1">
      {/* Phones: label over value. From sm: label, leader dots, value on one line. */}
      <div className="flex min-w-0 flex-wrap items-baseline sm:flex-nowrap">
        <span className="min-w-0 text-record-dim sm:shrink-0">{k}</span>
        <span className="mx-2 hidden min-w-6 flex-1 -translate-y-[0.3em] border-b border-dotted border-record-line sm:block" aria-hidden />
        <span className="flex w-full min-w-0 items-baseline gap-2 text-record-ink sm:w-auto sm:shrink sm:justify-end sm:text-right">{children}</span>
      </div>
      <span className={cx("text-right font-medium tracking-[0.08em]", state === "pass" ? "text-record-pass" : state === "fail" ? "text-record-fail" : "text-record-dim")}>
        {state === "pass" ? "PASS" : state === "fail" ? "FAIL" : state === "none" ? "—" : ""}
      </span>
    </div>
  );
}

function Heading({ children }: { children: ReactNode }) {
  return <p className="mb-2 mt-8 text-[11.5px] uppercase tracking-[0.18em] text-record-dim first:mt-0">── {children}</p>;
}

/** The verdict, set large in the serif and stamped in its colour. Offline is never a failure. */
function Stamp({ value, yes, no, note }: { value: boolean | null; yes: string; no: string; note?: ReactNode }) {
  if (value === null)
    return (
      <div className="border-b border-record-line pb-6 animate-enter">
        <p className="font-serif text-[34px] leading-[1.05] tracking-[-0.015em] text-[#e3b36a] sm:text-[44px]">Not checked — the chain could not be read.</p>
        <p className="mt-2 font-sans text-[14px] text-record-dim">This is not a failure. Try again when Polygon Amoy is reachable.</p>
      </div>
    );
  return (
    <div className="border-b border-record-line pb-6 [animation:stamp-in_520ms_var(--ease-out)_both]" role="status">
      <p className={cx("font-serif text-[34px] leading-[1.05] tracking-[-0.015em] sm:text-[48px]", value ? "text-record-pass" : "text-record-fail")}>
        {value ? "✓ " : "✕ "}
        {value ? yes : no}
      </p>
      {note && <div className="mt-2 font-sans text-[14px] text-record-dim">{note}</div>}
    </div>
  );
}

function Proof({ proof }: { proof: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="text-record-ink underline decoration-record-line underline-offset-4 hover:decoration-record-ink">
        {open ? "hide" : "show"} merkle proof · {proof.length} {proof.length === 1 ? "hash" : "hashes"}
      </button>
      <div className="disclose" data-open={open}>
        <div>
          <ol className="space-y-0.5 pt-2">
            {proof.length === 0 && <li className="text-record-dim">empty: the only leaf is the root</li>}
            {proof.map((p, i) => (
              <li key={i} className="flex gap-3">
                <span className="num w-6 text-right text-record-dim">{String(i + 1).padStart(2, "0")}</span>
                <Hash value={p} long />
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

function Working({ label }: { label: string }) {
  return (
    <p className="text-record-dim" role="status">
      {label}
      <span className="ml-1 inline-block animate-blink text-record-ink">▍</span>
    </p>
  );
}

function Fault({ message }: { message: string }) {
  return (
    <p className="text-record-fail" role="alert">
      error: {message}
    </p>
  );
}

// ---------------------------------------------------------------- Question
function FactCheck({ fact, documentId, chainStatus, n, of }: { fact: VerifiedFact; documentId: string; chainStatus: ChainStatus; n: number; of: number }) {
  const [text, setText] = useState(fact.text);
  const [leaf, setLeaf] = useState(fact.leaf);
  const [verified, setVerified] = useState<boolean | null>(fact.verified_on_chain);
  const [, setStatus] = useState<ChainStatus>(chainStatus);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const edited = text !== fact.text;

  const recheck = async () => {
    setBusy(true);
    setError(null);
    try {
      const out = await verifyFact(documentId, fact.idx, text);
      setLeaf(out.leaf);
      setVerified(out.verified_on_chain);
      setStatus(out.chain_status);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <Heading>
        fact {n} of {of} · F{fact.idx} · page {fact.page}
      </Heading>
      <label className="block">
        <span className="sr-only">Fact text: change one word to see tampering caught</span>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          className={cx(
            "w-full resize-y border bg-transparent px-4 py-3 font-serif text-[20px] leading-snug text-record-ink outline-none transition-colors",
            edited ? "border-[#e3b36a]" : "border-record-line focus:border-record-dim",
          )}
        />
      </label>
      <div className="mt-2 flex flex-wrap items-center gap-5 font-sans text-[13px]">
        <button onClick={recheck} disabled={busy} className="press border border-record-ink px-3 py-1.5 font-mono text-[12.5px] text-record-ink hover:bg-record-ink hover:text-record disabled:opacity-50">
          {busy ? "checking…" : "↻ re-check on chain"}
        </button>
        {edited ? (
          <>
            <span className="text-[#e3b36a]">edited — re-check to see the result</span>
            <button onClick={() => setText(fact.text)} className="text-record-dim underline underline-offset-4 hover:text-record-ink">
              restore original
            </button>
          </>
        ) : (
          <span className="text-record-dim">Change one word, then re-check.</span>
        )}
      </div>
      {error && (
        <div className="mt-2">
          <Fault message={error} />
        </div>
      )}
      <div key={`${leaf}:${verified}`} className="mt-4 animate-fade">
        <Line k="[1/3] text → leaf (keccak-256)">
          <Hash value={leaf} long />
        </Line>
        <Line k="[2/3] leaf + proof → fact root">
          <Proof proof={fact.proof} />
        </Line>
        <Line k="[3/3] registry.verifyFact()" state={verified === null ? "none" : verified ? "pass" : "fail"}>
          <span className={verified ? "text-record-pass" : verified === false ? "text-record-fail" : "text-record-dim"}>{String(verified)}</span>
        </Line>
      </div>
    </div>
  );
}

function QuestionRecord({ id }: { id: string }) {
  const { data, error, status } = useLoad<VerifyQuestionOut>(() => verifyQuestion(id), id);
  if (error) return <Fault message={status === 409 ? "available after the paper is handed in: sources stay sealed until then" : status === 404 ? "no question with that id" : error} />;
  if (!data) return <Working label="reading the proof from the chain" />;
  const rootsMatch = data.onchain_root === null ? null : data.onchain_root === data.db_root;
  const allVerified = data.facts.every((f) => f.verified_on_chain === true) ? true : data.facts.some((f) => f.verified_on_chain === false) ? false : null;
  return (
    <div>
      {data.document_revoked && (
        <p className="mb-6 border border-record-fail px-4 py-3 font-sans text-[14px] text-record-fail" role="alert">
          ✕ Document revoked by an educator. The proofs below still hold, but the material has been withdrawn on chain.
        </p>
      )}
      <Stamp
        value={allVerified}
        yes="Grounded in the registered document."
        no="Not grounded: a cited fact does not match."
        note={
          <>
            <span className="text-record-ink">“{data.stem}”</span>
          </>
        }
      />
      <Heading>document</Heading>
      <Line k="fact root · smartquiz">
        <Hash value={data.db_root} long />
      </Line>
      <Line k="fact root · polygon" state={rootsMatch === null ? "none" : rootsMatch ? "pass" : "fail"}>
        {data.onchain_root ? <Hash value={data.onchain_root} long /> : <span className="text-record-dim">not read</span>}
      </Line>
      <Line k="educator co-signature" state={data.cosign ? "pass" : "none"}>
        {data.cosign ? (
          <>
            <Hash value={data.cosign.educator_address} />
            <span className="text-record-dim">{new Date(data.cosign.at * 1000).toLocaleDateString()}</span>
          </>
        ) : (
          <span className="text-record-dim">{data.document_revoked === null ? "not read" : "none yet"}</span>
        )}
      </Line>
      {data.registry_address && (
        <Line k="registry contract">
          <Hash value={data.registry_address} long />
        </Line>
      )}
      <Line k="registration">
        <ExplorerLink url={data.explorer_url}>polygonscan</ExplorerLink>
      </Line>
      {data.facts.map((f, i) => (
        <FactCheck key={f.idx} fact={f} documentId={data.document_id} chainStatus={data.chain_status} n={i + 1} of={data.facts.length} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Paper
function QuizRecord({ id }: { id: string }) {
  const { data, error, status } = useLoad<VerifyQuizOut>(() => verifyQuiz(id), id);
  if (error) return <Fault message={status === 404 ? "no paper with that id" : status === 409 ? "this paper is not ready yet" : error} />;
  if (!data) return <Working label="recomputing the paper’s fingerprint" />;
  const same = data.onchain_hash === null ? null : data.onchain_hash === data.recomputed_hash;
  return (
    <div>
      <Stamp value={data.match} yes="Unchanged since it was sealed." no="Changed after it was sealed." />
      <Heading>fingerprint</Heading>
      <Line k="[1/2] canonical json + salt → keccak-256">
        <Hash value={data.recomputed_hash} long />
      </Line>
      <Line k="[2/2] committed on polygon before the attempt" state={same === null ? "none" : same ? "pass" : "fail"}>
        {data.onchain_hash ? <Hash value={data.onchain_hash} long /> : <span className="text-record-dim">not read</span>}
      </Line>
      <Line k="commit transaction">
        <ExplorerLink url={data.explorer_url}>polygonscan</ExplorerLink>
      </Line>
      <p className="mt-6 font-sans text-[13px] text-record-dim">The fingerprint covers every question, option, answer key, cited fact and gate result, with a secret salt.</p>
    </div>
  );
}

// ---------------------------------------------------------------- Result
function AttemptRecord({ id }: { id: string }) {
  const { data, error, status } = useLoad<VerifyAttemptOut>(() => verifyAttempt(id), id);
  if (error)
    return (
      <Fault
        message={
          status === 409 ? "not anchored yet: an educator anchors results (Educator → Results), or claiming a certificate anchors yours" : status === 404 ? "no attempt with that id" : error
        }
      />
    );
  if (!data) return <Working label="recomputing the attempt hash and reading the batch root" />;
  const hashesSame = data.recomputed_hash === data.attempt_hash;
  return (
    <div>
      <Stamp
        value={data.match}
        yes={`Genuine: ${data.score} of ${data.total}, exactly as anchored.`}
        no="Altered since it was anchored."
        note="The hash covers the paper, answers, score, marks and a secret salt. The answers themselves are never shown here."
      />
      <Heading>attempt</Heading>
      <Line k="attempt hash · recorded">
        <Hash value={data.attempt_hash} long />
      </Line>
      <Line k="[1/3] attempt hash · recomputed now" state={hashesSame ? "pass" : "fail"}>
        <Hash value={data.recomputed_hash} long />
      </Line>
      <Line k="[2/3] leaf → batch root">
        <Proof proof={data.proof} />
      </Line>
      <Line k="batch">
        <Hash value={data.batch_id} long />
      </Line>
      <Line k="root · polygon">{data.onchain_root ? <Hash value={data.onchain_root} long /> : <span className="text-record-dim">not read</span>}</Line>
      <Line k="[3/3] credentials.verifyResult()" state={data.verified_on_chain === null ? "none" : data.verified_on_chain ? "pass" : "fail"}>
        <span className={data.verified_on_chain ? "text-record-pass" : data.verified_on_chain === false ? "text-record-fail" : "text-record-dim"}>{String(data.verified_on_chain)}</span>
      </Line>
      <Line k="anchor transaction">
        <ExplorerLink url={data.explorer_url}>polygonscan</ExplorerLink>
      </Line>
    </div>
  );
}

// ---------------------------------------------------------------- Certificate
function BadgeRecord({ tokenId }: { tokenId: number }) {
  const { data, error, status } = useLoad<VerifyBadgeOut>(() => verifyBadge(tokenId), tokenId);
  if (error) return <Fault message={status === 404 ? `no certificate with token ${tokenId}` : error} />;
  if (!data) return <Working label="reading the certificate from the chain" />;
  const on = data.onchain;
  return (
    <div>
      {data.revoked ? (
        <Stamp
          value={false}
          yes=""
          no="Revoked by an educator."
          note="The certificate stays on chain — soulbound, never burned — but is marked revoked. It no longer stands as a credential."
        />
      ) : (
        <Stamp value={data.match} yes="Valid: holder, concept and evidence match the chain." no="Invalid: it does not match the chain." />
      )}
      <p className={cx("mt-8 font-serif text-[40px] leading-[1.02] tracking-[-0.02em] text-record-ink", data.revoked && "text-record-dim line-through decoration-record-fail")}>{data.concept}</p>
      <p className="mt-1 font-sans text-[13px] text-record-dim">Certificate of mastery · token {data.token_id} · soulbound (ERC-5192: transfers revert)</p>
      <Heading>record</Heading>
      <Line k="holder">
        <Hash value={data.holder_address} long />
      </Line>
      <Line k="concept hash" state={on ? (on.concept_hash === data.concept_hash ? "pass" : "fail") : "none"}>
        <Hash value={data.concept_hash} long />
      </Line>
      <Line k="evidence hash" state={on ? (on.evidence_hash === data.evidence_hash ? "pass" : "fail") : "none"}>
        <Hash value={data.evidence_hash} long />
      </Line>
      <Line k="issued on chain">{on ? new Date(on.issued_at * 1000).toLocaleString() : <span className="text-record-dim">not read</span>}</Line>
      <Line k="standing" state={data.revoked ? "fail" : on ? "pass" : "none"}>
        {data.revoked ? "revoked" : "valid"}
      </Line>
      <Line k="mint transaction">
        <ExplorerLink url={data.explorer_url}>polygonscan</ExplorerLink>
      </Line>
      <Heading>evidence · the anchored attempts that proved mastery</Heading>
      <ul>
        {data.evidence_attempts.map((a) => (
          <li key={a} className="py-0.5">
            <Link href={`/verify?attempt=${a}`} className="text-record-ink underline decoration-record-line underline-offset-4 hover:decoration-record-ink">
              {a}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------- Page
function HowItWorks() {
  const flow = [
    { t: "Your notes", b: "A PDF or text file. It never leaves SmartQuiz." },
    { t: "Numbered facts", b: "Each quotation found on its page, each checked by a second model." },
    { t: "One fact root", b: "A Merkle tree of every fact, folded into 32 bytes." },
    { t: "Polygon", b: "Roots, paper seals, results and certificates — hashes only." },
  ];
  return (
    <section className="mt-16" aria-labelledby="how">
      <h2 id="how" className="font-serif text-[34px] leading-none tracking-[-0.02em]">
        How a proof is made
      </h2>
      <ol className="mt-8 grid gap-x-10 gap-y-8 border-t border-rule-strong pt-6 sm:grid-cols-2 lg:grid-cols-4">
        {flow.map((f, i) => (
          <li key={f.t}>
            <p className="num font-serif text-[64px] font-light leading-[0.8] tracking-[-0.04em] text-mark">{i + 1}</p>
            <p className="mt-4 font-serif text-[24px] leading-tight">{f.t}</p>
            <p className="mt-2 text-[14px] text-graphite">{f.b}</p>
          </li>
        ))}
      </ol>
      <p className="mt-10 max-w-3xl font-serif text-[20px] leading-[1.45] text-graphite">
        Anyone can recompute a fingerprint from what SmartQuiz shows and ask the contract whether it matches. Change a single word of a fact and the fingerprint changes, and the check fails. No account,
        no wallet.
      </p>
    </section>
  );
}

function Verify() {
  const params = useSearchParams();
  const initialTab: Tab = TABS.find((t) => params.get(t.id))?.id ?? "question";
  const current = params.get(initialTab) ?? "";
  // Re-keyed on the URL, so the form starts from ?question= / ?quiz= without syncing state in an effect.
  return <VerifyForm key={`${initialTab}:${current}`} initialTab={initialTab} current={current} />;
}

function VerifyForm({ initialTab, current }: { initialTab: Tab; current: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>(initialTab);
  const [input, setInput] = useState(current);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const value = input.trim().replace(/^#/, "");
    if (!valid(tab, value)) {
      setError(tab === "badge" ? "a certificate token is a whole number, e.g. 3" : "paste a full id, e.g. 29495ccd-1f47-4031-ba3d-d86df4c89a4a");
      return;
    }
    setError(null);
    router.push(`/verify?${tab}=${value}`);
  };

  const switchTab = (next: Tab) => {
    setTab(next);
    setInput("");
    setError(null);
    router.push("/verify");
  };

  const active = params.get(tab);
  const meta = TABS.find((t) => t.id === tab)!;
  return (
    <div>
      <header className="pb-12">
        <Label>Public verification · no account needed</Label>
        <h1 className="mt-5 font-serif text-[60px] leading-[0.9] tracking-[-0.04em] [font-variation-settings:'opsz'_72] sm:text-[112px]">
          <Words>Don’t trust it. Check it.</Words>
        </h1>
        <p className="mt-6 max-w-[40rem] font-serif text-[21px] leading-[1.45] text-graphite">
          Every question, paper, result and certificate leaves a fingerprint on Polygon. Give an id; this page recomputes the fingerprint and asks the chain.
        </p>
      </header>

      <Tabs label="What to verify" active={tab} onChange={switchTab} tabs={TABS.map((t) => ({ id: t.id, label: t.label }))} />
      <p className="mt-5 font-serif text-[19px] italic text-graphite">{meta.help}</p>

      {/* The record: the one dark block in SmartQuiz, set like a certificate of analysis. */}
      <section className="mt-6 bg-record px-5 py-6 font-mono text-[13px] leading-relaxed text-record-ink sm:px-10 sm:py-10" aria-label="Verification record">
        <form onSubmit={submit} className="flex flex-col gap-3 border-b border-record-line pb-5 sm:flex-row sm:items-center">
          <label className="flex min-w-0 flex-1 items-center gap-2">
            <span className="shrink-0 text-record-dim">$ smartquiz verify {meta.cmd}</span>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={meta.placeholder}
              spellCheck={false}
              autoComplete="off"
              aria-label={meta.placeholder}
              className="min-w-0 flex-1 bg-transparent text-record-ink caret-record-pass outline-none placeholder:text-record-dim/70"
            />
          </label>
          <button type="submit" className="press shrink-0 border border-record-ink px-4 py-2 text-record-ink hover:bg-record-ink hover:text-record">
            run ↵
          </button>
        </form>
        <div className="pt-6">
          {error && <Fault message={error} />}
          {active && valid(tab, active) ? (
            <div key={active}>
              {tab === "question" && <QuestionRecord id={active} />}
              {tab === "quiz" && <QuizRecord id={active} />}
              {tab === "attempt" && <AttemptRecord id={active} />}
              {tab === "badge" && <BadgeRecord tokenId={Number(active)} />}
            </div>
          ) : (
            !error && <p className="text-record-dim">awaiting an id<span className="ml-1 inline-block animate-blink text-record-ink">▍</span></p>
          )}
        </div>
        <p className="mt-8 border-t border-record-line pt-4 text-[11.5px] text-record-dim">network polygon amoy · chain id 80002 · checks run live on every load</p>
      </section>

      {!(active && valid(tab, active)) && <HowItWorks />}
      <style>{`@keyframes stamp-in{from{opacity:0;transform:scale(1.04)}}`}</style>
    </div>
  );
}

const noop = () => () => {};

export function VerifyView() {
  const token = useToken();
  // Pick the frame once, after hydration: swapping it later would remount the check and query the chain twice.
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  if (!hydrated) return <ShellFallback />;
  return token !== null ? (
    <AppShell>
      <Verify />
    </AppShell>
  ) : (
    <PublicShell>
      <Verify />
    </PublicShell>
  );
}
