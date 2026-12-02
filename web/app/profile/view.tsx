"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { clearLoadCache, useLoad, useMe } from "@/lib/use-load";
import { AuthedPage } from "@/components/shell";
import { Button, DoubleRule, Empty, ErrorBox, Hash, Label, Notice, PageGhost, PageHead, Status } from "@/components/ui";
import { BadgeCard } from "@/components/badges";
import { claimBadge, getMastery, listBadges, listDocuments, setWallet } from "@/lib/api";
import { plural } from "@/lib/format";
import type { BadgeOut, ConceptMastery, DocumentOut, User } from "@/lib/types";

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
type Claimable = { doc: DocumentOut; concept: ConceptMastery };

async function loadClaimable(): Promise<Claimable[]> {
  const docs = (await listDocuments()).filter((d) => d.status === "ready");
  const per = await Promise.all(
    docs.map((doc) =>
      getMastery(doc.id).then(
        (m) => m.concepts.filter((c) => c.status === "mastered" && !c.badge_id).map((concept) => ({ doc, concept })),
        () => [] as Claimable[],
      ),
    ),
  );
  return per.flat();
}

function Wallet({ me, onSaved }: { me: User; onSaved: (u: User) => void }) {
  const [value, setValue] = useState(me.wallet_address ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  const save = async (address: string | null) => {
    setBusy(true);
    setError(null);
    setSaved(null);
    try {
      const u = await setWallet(address);
      setValue(u.wallet_address ?? "");
      setSaved(u.wallet_address ? "Saved. New certificates go to this address." : "Cleared. New certificates go to your custodial address.");
      onSaved(u);
    } catch (e) {
      setError((e as Error).message); // e.g. "wallet_address has an invalid EIP-55 checksum"
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!ADDRESS.test(v)) {
      setError("A wallet address is 0x followed by 40 hexadecimal characters.");
      return;
    }
    save(v);
  };

  return (
    <section className="grid gap-x-12 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]" aria-labelledby="wallet">
      <div>
        <h2 id="wallet" className="font-serif text-[34px] leading-none tracking-[-0.02em]">
          Where certificates are sent
        </h2>
        <p className="mt-4 font-serif text-[19px] leading-[1.45] text-graphite">
          Certificates are minted to a wallet on Polygon Amoy. You need no POL: the SmartQuiz issuer pays. Only the address goes on chain, never your name or email.
        </p>
      </div>
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-rule pb-3">
          {me.wallet_address ? <Hash value={me.wallet_address} label="Current" long /> : <span className="text-[14px] text-graphite">No wallet set</span>}
          {me.wallet_address ? <Status tone="seal">your wallet</Status> : <Status>custodial address</Status>}
        </div>
        {!me.wallet_address && (
          <p className="mt-3 text-[13.5px] text-graphite">
            The server derives an address just for you and holds certificates there; nobody signs with it. Add your own whenever you like — certificates already minted stay where they are, since they
            cannot be transferred.
          </p>
        )}
        <form onSubmit={submit} className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-end">
          <label className="min-w-0 flex-1 text-[13px] text-graphite">
            Wallet address
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="0x… your MetaMask account address"
              spellCheck={false}
              autoComplete="off"
              className="mt-1 h-11 w-full border-0 border-b border-rule-strong bg-transparent font-mono text-[14px] text-ink outline-none transition-colors placeholder:font-sans placeholder:text-ash focus:border-mark"
            />
          </label>
          <Button type="submit" busy={busy}>
            {busy ? "Saving…" : "Save address"}
          </Button>
          {me.wallet_address && (
            <Button type="button" variant="quiet" disabled={busy} onClick={() => save(null)}>
              Remove
            </Button>
          )}
        </form>
        <p className="mt-2 text-[12.5px] text-ash">Paste it exactly as the wallet shows it: a mixed-case address must carry a valid EIP-55 checksum.</p>
        <div className="mt-3 space-y-2">
          {error && <ErrorBox message={error} />}
          {saved && <Notice tone="seal">{saved}</Notice>}
        </div>
      </div>
    </section>
  );
}

function Credentials() {
  const { data: me, error, reload, setData } = useMe();
  const { data: badges, error: badgesError, reload: reloadBadges } = useLoad<BadgeOut[]>(listBadges, "badges", "badges");
  const { data: docs } = useLoad<DocumentOut[]>(listDocuments, "documents", "documents");
  const { data: claimable, reload: reloadClaimable } = useLoad<Claimable[]>(loadClaimable, "claimable");
  const [claiming, setClaiming] = useState<string | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimed, setClaimed] = useState<BadgeOut | null>(null);

  const claim = async (c: Claimable) => {
    const k = c.doc.id + c.concept.concept;
    setClaiming(k);
    setClaimError(null);
    setClaimed(null);
    try {
      setClaimed(await claimBadge(c.doc.id, c.concept.concept));
      clearLoadCache("home");
      reloadBadges();
      reloadClaimable();
    } catch (e) {
      setClaimError(`${c.concept.concept}: ${(e as Error).message}`);
    } finally {
      setClaiming(null);
    }
  };

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!me) return <PageGhost label="Opening your credentials…" />;
  const filename = (id: string) => docs?.find((d) => d.id === id)?.filename;
  const valid = badges?.filter((b) => !b.revoked).length ?? 0;

  return (
    <div>
      <PageHead
        title="Credentials"
        dek={
          <>
            <span className="text-ink">{me.name}</span> · {me.email} · <span className="capitalize">{me.role}</span>
            {badges && <> — {plural(valid, "valid certificate")} on Polygon.</>}
          </>
        }
      />

      <section aria-labelledby="claim">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-rule-strong pb-3">
          <h2 id="claim" className="font-serif text-[34px] leading-none tracking-[-0.02em]">
            Ready to claim
          </h2>
          <span className="text-[12.5px] text-ash">mastered at 95% or more, no certificate yet</span>
        </div>
        <div className="mt-3 space-y-2">
          {claimed && (
            <Notice tone="seal" title={`Certificate No. ${claimed.token_id} minted for “${claimed.concept}”.`}>
              <Link href={`/verify?badge=${claimed.token_id}`} className="ink-link text-ink">
                Verify it →
              </Link>
            </Notice>
          )}
          {claimError && <ErrorBox message={claimError} />}
        </div>
        {!claimable ? (
          <div className="ghost mt-4 h-8 w-2/3" />
        ) : claimable.length === 0 ? (
          <p className="py-6 font-serif text-[19px] italic text-graphite">Nothing to claim. A concept qualifies once its mastery passes 95% across several Bloom levels.</p>
        ) : (
          <ol>
            {claimable.map((c) => {
              const k = c.doc.id + c.concept.concept;
              return (
                <li key={k} className="flex flex-wrap items-baseline justify-between gap-4 border-b border-rule py-5">
                  <div className="min-w-0">
                    <p className="font-serif text-[28px] leading-tight tracking-[-0.015em]">{c.concept.concept}</p>
                    <p className="num mt-1 text-[13px] text-graphite">
                      {Math.round(c.concept.p_mastery * 100)}% sure · {c.concept.section} · <span className="italic">{c.doc.filename}</span>
                    </p>
                  </div>
                  <Button variant="mark" onClick={() => claim(c)} busy={claiming === k} disabled={claiming !== null}>
                    {claiming === k ? "Minting on Polygon Amoy…" : "Claim the certificate"}
                  </Button>
                </li>
              );
            })}
          </ol>
        )}
      </section>

      <section className="mt-20" aria-labelledby="held">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-3">
          <h2 id="held" className="font-serif text-[34px] leading-none tracking-[-0.02em]">
            Held
          </h2>
          <Label>one soulbound certificate per mastered concept</Label>
        </div>
        <DoubleRule className="mb-8" />
        {badgesError && <ErrorBox message={badgesError} onRetry={reloadBadges} />}
        {!badges && !badgesError && <div className="ghost h-64" />}
        {badges && badges.length === 0 && <Empty title="No certificates yet.">Reach mastery on a concept, then claim its certificate here or from the volume’s Mastery page.</Empty>}
        {badges && badges.length > 0 && (
          <ul className="stagger grid gap-8 md:grid-cols-2">
            {badges.map((b) => (
              <BadgeCard key={b.id} badge={b} subtitle={filename(b.document_id) ? `from ${filename(b.document_id)}` : undefined} />
            ))}
          </ul>
        )}
      </section>

      <div className="mt-24 border-t border-rule-strong pt-10">
        <Wallet me={me} onSaved={setData} />
      </div>
    </div>
  );
}

export function ProfileView() {
  return (
    <AuthedPage>
      <Credentials />
    </AuthedPage>
  );
}
