"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, Suspense, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { getDocument, getToken, setToken } from "@/lib/api";
import { cx } from "@/lib/format";
import { clearLoadCache, useLoad, useMe, useToken } from "@/lib/use-load";
import type { DocumentOut } from "@/lib/types";
import { PageGhost, Portal } from "./ui";

/** Redirects to /login when there is no token. Returns true once a token is known to exist. */
export function useRequireAuth(): boolean {
  const router = useRouter();
  const token = useToken();
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => {
      if (!getToken()) router.replace("/login");
      setChecked(true);
    }, 0);
    return () => clearTimeout(id);
  }, [router]);
  return checked && token !== null;
}

// ---------------------------------------------------------------- Theme: day and night editions
type Theme = "light" | "dark";
const THEME_EVENT = "sq-theme";
function readTheme(): Theme {
  const set = document.documentElement.dataset.theme;
  if (set === "light" || set === "dark") return set;
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
function subscribeTheme(cb: () => void) {
  const mq = window.matchMedia("(prefers-color-scheme: dark)");
  mq.addEventListener("change", cb);
  window.addEventListener(THEME_EVENT, cb);
  return () => {
    mq.removeEventListener("change", cb);
    window.removeEventListener(THEME_EVENT, cb);
  };
}
export function useTheme(): [Theme, () => void] {
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as Theme);
  const toggle = () => {
    const next: Theme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("sq_theme", next);
    } catch {
      // Storage blocked: the choice lasts for this page only.
    }
    window.dispatchEvent(new Event(THEME_EVENT));
  };
  return [theme, toggle];
}

// ---------------------------------------------------------------- The mark
/** The mark: a vermilion section sign and the name in Newsreader. Every fact is a numbered section of your notes. */
export function Wordmark({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="group inline-flex items-baseline gap-1.5" aria-label="SmartQuiz index">
      <span className="font-serif text-[24px] leading-none text-mark transition-transform duration-300 ease-[var(--ease-out)] group-hover:-translate-y-px">§</span>
      <span className="font-serif text-[21px] leading-none tracking-[-0.02em] text-ink [font-variation-settings:'opsz'_36]">SmartQuiz</span>
    </Link>
  );
}

// ---------------------------------------------------------------- Where am I: a catalogue path
function documentIdFrom(pathname: string): string | null {
  const m = pathname.match(/^\/documents\/([0-9a-f-]{36})/i);
  return m ? m[1] : null;
}

const DOC_PAGES = [
  { slug: "", label: "Textbook" },
  { slug: "/mastery", label: "Mastery" },
  { slug: "/review", label: "Review" },
  { slug: "/chat", label: "Ask" },
  { slug: "/metrics", label: "Metrics" },
] as const;

function usePath(): { href?: string; label: string }[] {
  const pathname = usePathname();
  const docId = documentIdFrom(pathname);
  const { data: doc } = useLoad<DocumentOut | null>(() => (docId ? getDocument(docId) : Promise.resolve(null)), docId, "doc");
  if (pathname === "/") return [];
  if (pathname === "/documents") return [{ label: "Library" }];
  if (docId) {
    const rest = pathname.slice(`/documents/${docId}`.length);
    const page = DOC_PAGES.find((p) => p.slug === rest);
    return [{ href: "/documents", label: "Library" }, { href: `/documents/${docId}`, label: doc?.filename ?? "…" }, ...(page && page.slug ? [{ label: page.label }] : [])];
  }
  if (pathname.startsWith("/quiz")) return [{ href: "/documents", label: "Library" }, { label: "Examination" }];
  if (pathname.startsWith("/verify")) return [{ label: "Verify" }];
  if (pathname.startsWith("/profile")) return [{ label: "Credentials" }];
  if (pathname.startsWith("/educator")) return [{ label: "Educator" }];
  return [];
}

function PathLine() {
  const path = usePath();
  return (
    <nav aria-label="You are here" className="min-w-0 truncate text-[13px] text-ash">
      {path.map((p, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="mx-2 text-rule">/</span>}
          {p.href ? (
            <Link href={p.href} className="ink-link hover:text-ink">
              {p.label}
            </Link>
          ) : (
            <span className="text-ink">{p.label}</span>
          )}
        </Fragment>
      ))}
    </nav>
  );
}

// ---------------------------------------------------------------- Account menu
function AccountMenu() {
  const { data: me } = useMe();
  const router = useRouter();
  const [theme, toggle] = useTheme();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const logout = () => {
    setToken(null);
    clearLoadCache();
    router.push("/login");
  };
  const initial = (me?.name ?? "·").slice(0, 1).toUpperCase();
  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account"
        className="press grid h-8 w-8 place-items-center border border-rule-strong font-serif text-[16px] text-ink hover:bg-ink hover:text-paper"
      >
        {initial}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-10 z-40 w-64 origin-top-right border border-rule-strong bg-sheet shadow-float [animation:menu-in_180ms_var(--ease-out)_both]"
        >
          <div className="border-b border-rule px-4 py-3">
            <p className="truncate font-serif text-[18px] leading-tight">{me?.name ?? "—"}</p>
            <p className="truncate text-[12.5px] text-ash">
              {me?.email} · <span className="capitalize">{me?.role}</span>
            </p>
          </div>
          <Link role="menuitem" href="/profile" onClick={() => setOpen(false)} className="block px-4 py-2.5 text-[14px] hover:bg-paper-2">
            Credentials &amp; wallet
          </Link>
          <button role="menuitem" onClick={toggle} className="flex w-full items-center justify-between px-4 py-2.5 text-left text-[14px] hover:bg-paper-2">
            {theme === "dark" ? "Day edition" : "Night edition"}
            <span className="font-mono text-[11px] text-ash">{theme === "dark" ? "paper" : "ink"}</span>
          </button>
          <button role="menuitem" onClick={logout} className="block w-full border-t border-rule px-4 py-2.5 text-left text-[14px] text-mark hover:bg-paper-2">
            Log out
          </button>
          <style>{`@keyframes menu-in{from{opacity:0;transform:translateY(-4px) scale(.98)}}`}</style>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- Running head
function NavLink({ href, active, children }: { href: string; active: boolean; children: ReactNode }) {
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={cx("ink-link text-[14px] transition-colors", active ? "text-ink" : "text-graphite hover:text-ink")}>
      {children}
    </Link>
  );
}

function VolumeLine() {
  const pathname = usePathname();
  const docId = documentIdFrom(pathname);
  if (!docId) return null;
  const rest = pathname.slice(`/documents/${docId}`.length);
  return (
    <div className="border-t border-rule">
      <div className="mx-auto flex h-11 w-full max-w-[1280px] items-center gap-7 overflow-x-auto px-5 scrollbar-thin sm:px-10 lg:px-14">
        <span className="smallcaps shrink-0 text-ash">Volume</span>
        {DOC_PAGES.map((p) => {
          const on = rest === p.slug;
          return (
            <Link
              key={p.slug}
              href={`/documents/${docId}${p.slug}`}
              aria-current={on ? "page" : undefined}
              className={cx("relative flex h-11 shrink-0 items-center text-[14px] transition-colors", on ? "text-ink" : "text-graphite hover:text-ink")}
            >
              {p.label}
              <span className={cx("absolute inset-x-0 bottom-0 h-[2px] origin-left bg-mark transition-transform duration-300 ease-[var(--ease-out)]", on ? "scale-x-100" : "scale-x-0")} aria-hidden />
            </Link>
          );
        })}
      </div>
    </div>
  );
}

function MobileIndex({ items }: { items: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);
  return (
    <>
      <button onClick={() => setOpen(true)} aria-expanded={open} className="press text-[14px] font-medium text-ink md:hidden">
        Index
      </button>
      {open && (
        <Portal>
          <div className="fixed inset-0 z-50 overflow-y-auto overscroll-contain bg-paper [animation:sheet-down_320ms_var(--ease-drawer)_both] md:hidden" role="dialog" aria-modal="true" aria-label="Index">
            <div className="flex h-14 items-center justify-between border-b border-rule-strong px-5">
              <Wordmark />
              <button onClick={() => setOpen(false)} className="press text-[14px] font-medium">
                Close
              </button>
            </div>
            <nav className="stagger px-5 pt-6">
              {items.map((it) => (
                <Link
                  key={it.href}
                  href={it.href}
                  onClick={() => setOpen(false)}
                  aria-current={pathname === it.href ? "page" : undefined}
                  className="flex items-baseline justify-between border-b border-rule py-4 font-serif text-[36px] leading-none tracking-[-0.02em]"
                >
                  {it.label}
                  {pathname === it.href && <span className="text-[16px] text-mark">●</span>}
                </Link>
              ))}
            </nav>
          </div>
          <style>{`@keyframes sheet-down{from{opacity:0;transform:translateY(-12px)}}`}</style>
        </Portal>
      )}
    </>
  );
}

function RunningHead({ authed }: { authed: boolean }) {
  const pathname = usePathname();
  const { data: me } = useMe();
  const items = authed
    ? [
        { href: "/", label: "Index" },
        { href: "/documents", label: "Library" },
        { href: "/verify", label: "Verify" },
        ...(me?.role === "educator" ? [{ href: "/educator", label: "Educator" }] : []),
        { href: "/profile", label: "Credentials" },
      ]
    : [
        { href: "/verify", label: "Verify" },
        { href: "/login", label: "Log in" },
      ];
  const active = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));
  return (
    <header className="sticky top-0 z-30 border-b border-rule-strong bg-paper">
      <div className="mx-auto grid h-14 w-full max-w-[1280px] grid-cols-[auto_1fr_auto] items-center gap-6 px-5 sm:px-10 lg:px-14">
        <Wordmark href={authed ? "/" : "/verify"} />
        <div className="hidden min-w-0 md:block">{authed && <PathLine />}</div>
        <div className="flex items-center justify-end gap-6">
          <nav className="hidden items-center gap-6 md:flex" aria-label="Main">
            {items
              .filter((i) => i.href !== "/profile")
              .map((i) => (
                <NavLink key={i.href} href={i.href} active={active(i.href)}>
                  {i.label}
                </NavLink>
              ))}
          </nav>
          {authed ? <AccountMenu /> : null}
          <MobileIndex items={items} />
        </div>
      </div>
      {authed && <VolumeLine />}
    </header>
  );
}

function Colophon() {
  return (
    <footer className="mx-auto mt-24 w-full max-w-[1280px] px-5 pb-10 sm:px-10 lg:px-14">
      <div className="flex flex-col gap-2 border-t border-rule-strong pt-4 text-[12.5px] text-ash sm:flex-row sm:justify-between">
        <p>
          <span className="font-serif text-[15px] text-ink">§ SmartQuiz</span> · the proceedings of your own notes
        </p>
        <p>Facts verified against the page · Examinations sealed on Polygon Amoy (chain 80002) · Hashes only on chain</p>
      </div>
    </footer>
  );
}

/** The logged-in frame: running head, the page, the colophon. */
export function AppShell({ children, authed = true }: { children: ReactNode; authed?: boolean }) {
  const pathname = usePathname();
  return (
    <div className="flex min-h-screen flex-col">
      <a href="#main" className="fixed left-3 top-3 z-[60] -translate-y-16 bg-ink px-4 py-2 text-[14px] text-paper transition-transform focus:translate-y-0">
        Skip to content
      </a>
      <RunningHead authed={authed} />
      <main id="main" className="flex-1">
        {/* Keyed on the route: the page rises in on each change; the running head stays put. */}
        <div key={pathname} className="mx-auto w-full max-w-[1280px] animate-enter px-5 pt-10 sm:px-10 sm:pt-14 lg:px-14">
          {children}
        </div>
      </main>
      <Colophon />
    </div>
  );
}

/** Public frame (Verify without login, auth screens). */
export function PublicShell({ children }: { children: ReactNode; wide?: boolean }) {
  return <AppShell authed={false}>{children}</AppShell>;
}

/** Kept for existing pages: authed → the app shell, otherwise the public frame. */
export function Page({ children, authed = true }: { children: ReactNode; authed?: boolean }) {
  return authed ? <AppShell>{children}</AppShell> : <PublicShell>{children}</PublicShell>;
}

/** Hook-free placeholder for Suspense fallbacks: the frame's shape without reading the URL. */
export function ShellFallback() {
  return (
    <div className="min-h-screen">
      <div className="border-b border-rule-strong">
        <div className="mx-auto flex h-14 max-w-[1280px] items-center px-5 sm:px-10 lg:px-14">
          <span className="font-serif text-[21px]">
            <span className="text-mark">§</span> SmartQuiz
          </span>
        </div>
      </div>
      <div className="mx-auto max-w-[1280px] px-5 pt-10 sm:px-10 sm:pt-14 lg:px-14">
        <PageGhost />
      </div>
    </div>
  );
}

/** Auth-guarded page: the frame streams in behind a boundary (it reads the URL) and the route stays prerenderable. */
export function AuthedPage({ children }: { children: ReactNode }) {
  const ok = useRequireAuth();
  return (
    <Suspense fallback={<ShellFallback />}>
      <AppShell>{ok ? children : null}</AppShell>
    </Suspense>
  );
}
