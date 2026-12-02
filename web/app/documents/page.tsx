"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import { AuthedPage } from "@/components/shell";
import { ChainBadge, Empty, ErrorBox, Notice, PageHead, Status, Tabs } from "@/components/ui";
import { listDocuments, uploadDocument } from "@/lib/api";
import { cx, plural, shortDate } from "@/lib/format";
import { clearLoadCache, useLoad } from "@/lib/use-load";
import type { DocumentOut } from "@/lib/types";

const POLL_MS = 3000;
const ACCEPT = ".pdf,.txt";
type Filter = "all" | "ready" | "ingesting" | "failed";

/** The upload slot: a ruled frame that darkens when a file is held over it. */
function Slot({ onUploaded }: { onUploaded: (d: DocumentOut) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const upload = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(pdf|txt)$/i.test(file.name)) {
      setError("Only .pdf and .txt files are accepted.");
      return;
    }
    setUploading(file.name);
    setError(null);
    try {
      onUploaded(await uploadDocument(file));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setUploading(null);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div>
      <label
        htmlFor="upload"
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e: DragEvent) => {
          e.preventDefault();
          setDragging(false);
          upload(e.dataTransfer.files?.[0]);
        }}
        className={cx(
          "group flex cursor-pointer flex-col gap-4 border border-dashed px-6 py-8 transition-colors duration-200 sm:flex-row sm:items-center sm:justify-between sm:px-10",
          dragging ? "border-ink bg-ink text-paper" : "border-rule-strong hover:bg-paper-2",
          uploading && "pointer-events-none",
        )}
      >
        <span>
          <span className="block font-serif text-[30px] leading-tight tracking-[-0.015em]">
            {uploading ? `Typesetting ${uploading}…` : dragging ? "Let go to add it." : "Add a chapter to the library."}
          </span>
          <span className={cx("mt-1 block text-[13.5px]", dragging ? "text-paper/70" : "text-graphite")}>
            A PDF or text file of course notes, up to 25&nbsp;MB. Never personal data: free model tiers may learn from what they read.
          </span>
        </span>
        <span className={cx("press inline-flex h-10 shrink-0 items-center border px-4 text-[14px] font-medium", dragging ? "border-paper" : "border-rule-strong group-hover:bg-ink group-hover:text-paper")}>
          Choose a file
        </span>
        <input ref={input} type="file" accept={ACCEPT} className="sr-only" id="upload" onChange={(e) => upload(e.target.files?.[0])} />
      </label>
      {error && (
        <div className="mt-4">
          <ErrorBox message={error} />
        </div>
      )}
    </div>
  );
}

function Entry({ d, n }: { d: DocumentOut; n: number }) {
  const ready = d.status === "ready";
  const cells = (
    <>
      <span className="font-serif text-[17px] italic text-ash">{n}.</span>
      <span className="min-w-0">
        <span className={cx("block truncate font-serif text-[26px] leading-tight tracking-[-0.015em]", ready ? "text-ink group-hover:text-mark" : "text-graphite")}>{d.filename}</span>
        {d.status === "ingesting" && (
          <span className="mt-2 block">
            <span className="block text-[13px] text-graphite">Finding each fact on its page and checking it…</span>
            <span className="mt-2 block h-px w-56 max-w-full overflow-hidden bg-rule" role="progressbar" aria-label="Building textbook">
              <span className="block h-px w-1/3 bg-ink animate-indeterminate" />
            </span>
          </span>
        )}
        {d.status === "failed" && <span className="mt-1 block text-[13px] text-mark">Building failed. Upload the same file again to retry.</span>}
      </span>
      <span className="num hidden text-right font-mono text-[12.5px] text-graphite md:block">{ready ? d.sections_count : "—"}</span>
      <span className="num hidden text-right font-mono text-[12.5px] text-graphite md:block">{ready ? d.fact_count : "—"}</span>
      <span className="hidden md:block">{ready ? <ChainBadge status={d.chain_status} /> : d.status === "ingesting" ? <Status>building</Status> : <Status tone="mark">failed</Status>}</span>
      <span className="num hidden text-right font-mono text-[12px] text-ash sm:block">{shortDate(d.created_at)}</span>
    </>
  );
  const grid = "grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-baseline gap-x-4 py-5 sm:grid-cols-[2.25rem_minmax(0,1fr)_7rem] md:grid-cols-[2.25rem_minmax(0,1fr)_5rem_5rem_9rem_7rem]";
  return (
    <li className="border-b border-rule animate-enter">
      {ready ? (
        <Link href={`/documents/${d.id}`} className={cx("group", grid)}>
          {cells}
        </Link>
      ) : (
        <div className={grid}>{cells}</div>
      )}
    </li>
  );
}

function Library() {
  const { data: docs, error, reload, setData } = useLoad<DocumentOut[]>(listDocuments, "documents", "documents");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [justUploaded, setJustUploaded] = useState<DocumentOut | null>(null);

  const ingesting = docs?.some((d) => d.status === "ingesting") ?? false;
  useEffect(() => {
    if (!ingesting) return;
    const timer = setInterval(reload, POLL_MS);
    return () => clearInterval(timer);
  }, [ingesting, reload]);

  const counts = useMemo(() => {
    const c = { all: 0, ready: 0, ingesting: 0, failed: 0 };
    for (const d of docs ?? []) {
      c.all++;
      c[d.status]++;
    }
    return c;
  }, [docs]);

  const shown = (docs ?? []).filter((d) => (filter === "all" || d.status === filter) && d.filename.toLowerCase().includes(query.trim().toLowerCase()));
  const facts = (docs ?? []).reduce((n, d) => n + (d.status === "ready" ? d.fact_count : 0), 0);

  const onUploaded = (d: DocumentOut) => {
    clearLoadCache("home");
    setJustUploaded(d);
    setData([d, ...(docs ?? []).filter((x) => x.id !== d.id)]);
    reload();
  };

  return (
    <div>
      <PageHead
        title="Library"
        dek={
          docs ? (
            <>
              {plural(counts.ready, "volume")}, <span className="text-ink">{facts.toLocaleString()} facts</span> in all. Each upload is typeset into a closed-book textbook: only facts found word for word on
              their page, each checked by a second model.
            </>
          ) : undefined
        }
      />
      <Slot onUploaded={onUploaded} />
      {justUploaded && justUploaded.status === "ready" && (
        <div className="mt-4">
          <Notice tone="seal" title={`${justUploaded.filename} was already in the library.`}>
            Same file, same textbook: nothing was rebuilt. Its original is now on file, so a fact’s page opens beside it.
          </Notice>
        </div>
      )}

      <div className="mt-14 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <Tabs
          label="Filter volumes"
          active={filter}
          onChange={setFilter}
          tabs={[
            { id: "all", label: "All", count: counts.all },
            { id: "ready", label: "Ready", count: counts.ready },
            { id: "ingesting", label: "Building", count: counts.ingesting },
            { id: "failed", label: "Failed", count: counts.failed },
          ]}
        />
        <label className="block sm:w-72">
          <span className="sr-only">Search volumes</span>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by title…"
            autoComplete="off"
            className="h-11 w-full border-0 border-b border-rule-strong bg-transparent text-[15px] outline-none transition-colors placeholder:text-ash focus:border-mark"
          />
        </label>
      </div>

      <div className="mt-2">
        <div className="hidden grid-cols-[2.25rem_minmax(0,1fr)_5rem_5rem_9rem_7rem] gap-x-4 border-b border-rule-strong py-2 md:grid" aria-hidden>
          <span className="smallcaps text-ash">No.</span>
          <span className="smallcaps text-ash">Title</span>
          <span className="smallcaps text-right text-ash">Sections</span>
          <span className="smallcaps text-right text-ash">Facts</span>
          <span className="smallcaps text-ash">Fact root</span>
          <span className="smallcaps text-right text-ash">Added</span>
        </div>
        {error && (
          <div className="py-6">
            <ErrorBox message={error} onRetry={reload} />
          </div>
        )}
        {!docs && !error && (
          <div className="space-y-6 py-6" role="status" aria-label="Loading volumes">
            {[70, 55, 62].map((w) => (
              <div key={w} className="ghost h-6" style={{ width: `${w}%` }} />
            ))}
          </div>
        )}
        {docs && docs.length === 0 && <Empty title="No volumes yet.">Add your first chapter above. A twenty-page chapter takes a few minutes to set.</Empty>}
        {docs && docs.length > 0 && shown.length === 0 && <p className="py-10 font-serif text-[19px] italic text-graphite">No volume matches {query ? `“${query}”` : "this filter"}.</p>}
        {shown.length > 0 && (
          <ol>
            {shown.map((d) => (
              <Entry key={d.id} d={d} n={(docs ?? []).length - (docs ?? []).indexOf(d)} />
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

export default function LibraryPage() {
  return (
    <AuthedPage>
      <Library />
    </AuthedPage>
  );
}
