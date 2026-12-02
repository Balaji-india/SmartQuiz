"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Button, ChainBadge, ErrorBox, ExplorerLink, Hash } from "@/components/ui";
import { cx, shortDate } from "@/lib/format";
import type { BadgeOut } from "@/lib/types";

/**
 * A concept badge typeset as a certificate: a double-ruled frame, the concept in Newsreader, what it
 * certifies, and the chain record at its foot. A revoked one keeps its place and takes a vermilion stamp.
 */
export function BadgeCard({ badge, subtitle, children }: { badge: BadgeOut; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <li className="relative flex flex-col border-[3px] border-double border-rule-strong bg-sheet p-6 sm:p-8">
      {badge.revoked && (
        <span
          className="pointer-events-none absolute right-6 top-6 rotate-[-9deg] border-2 border-mark px-3 py-1 font-mono text-[13px] font-medium tracking-[0.2em] text-mark [animation:stamp_380ms_var(--ease-out)_both]"
          aria-label="Revoked"
        >
          REVOKED
        </span>
      )}
      <p className="smallcaps text-ash">
        Certificate of mastery{badge.token_id !== null && <span className="num"> · No. {badge.token_id}</span>}
      </p>
      <h3 className={cx("mt-5 font-serif text-[38px] leading-[1.02] tracking-[-0.02em] [font-variation-settings:'opsz'_72]", badge.revoked && "text-ash line-through decoration-mark decoration-[1.5px]")}>
        {badge.concept}
      </h3>
      {subtitle && <p className="mt-2 font-serif text-[17px] italic text-graphite">{subtitle}</p>}
      <div className="mt-8 space-y-1.5 border-t border-rule pt-4 text-[13px]">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-ash">Held by {badge.custodial ? "a custodial address" : "your wallet"}</span>
          <Hash value={badge.holder_address} />
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-ash">Evidence</span>
          <Hash value={badge.evidence_hash} />
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-ash">Issued</span>
          <span className="num">{shortDate(badge.created_at)} · soulbound</span>
        </div>
      </div>
      <div className="mt-5 flex flex-wrap items-baseline gap-x-5 gap-y-2">
        <ChainBadge status={badge.chain_status} />
        {badge.token_id !== null && (
          <Link href={`/verify?badge=${badge.token_id}`} className="ink-link text-[13px] font-medium">
            Verify →
          </Link>
        )}
        <ExplorerLink url={badge.explorer_url}>Mint transaction</ExplorerLink>
      </div>
      {children && <div className="mt-5 border-t border-rule pt-4">{children}</div>}
      <style>{`@keyframes stamp{from{opacity:0;transform:rotate(-9deg) scale(1.25)}}`}</style>
    </li>
  );
}

/** Reason and confirmation for an educator's revocation. The reason stays off chain; only its hash is signed. */
export function RevokeForm({ what, onRevoke }: { what: string; onRevoke: (reason: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await onRevoke(reason.trim());
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div>
      {!open && (
        <button onClick={() => setOpen(true)} className="press text-[13px] font-medium text-mark underline decoration-mark/40 underline-offset-4 hover:decoration-mark">
          Revoke {what}…
        </button>
      )}
      <div className="disclose" data-open={open}>
        <div>
          <div className="space-y-3 border-l-2 border-mark py-1 pl-4">
            <label className="block text-[13.5px] text-ink">
              Reason for revoking this {what}
              <span className="block text-[12.5px] text-ash">Kept off chain; only its hash is signed with your educator key.</span>
              <input
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                placeholder="e.g. wrong chapter uploaded…"
                autoComplete="off"
                className="mt-2 h-10 w-full border-b border-rule-strong bg-transparent text-[15px] outline-none transition-colors placeholder:text-ash focus:border-mark"
              />
            </label>
            <div className="flex flex-wrap items-center gap-4">
              <Button variant="danger" size="sm" onClick={submit} busy={busy} disabled={reason.trim().length === 0}>
                {busy ? "Signing and sending…" : `Revoke ${what} on chain`}
              </Button>
              <Button variant="quiet" size="sm" onClick={() => setOpen(false)} disabled={busy}>
                Cancel
              </Button>
            </div>
            {error && <ErrorBox message={error} />}
          </div>
        </div>
      </div>
    </div>
  );
}
