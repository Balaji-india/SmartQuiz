"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PublicShell } from "@/components/shell";
import { Button, ErrorBox, Words } from "@/components/ui";
import { login, setToken, signup } from "@/lib/api";
import { clearLoadCache } from "@/lib/use-load";

const FIELD =
  "mt-1 h-11 w-full border-0 border-b border-rule-strong bg-transparent px-0 text-[17px] text-ink outline-none transition-colors placeholder:text-ash focus:border-mark";

const CLAUSES = [
  "Your notes become a textbook of numbered facts, each one found word for word on its page.",
  "Every question, answer and wrong option cites those facts, and a second model checks each one first.",
  "Each examination is sealed on Polygon before you begin, so anyone can prove nothing changed.",
];

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const out = mode === "signup" ? await signup(email, password, name) : await login(email, password);
      clearLoadCache();
      setToken(out.token);
      router.push("/");
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const signupMode = mode === "signup";
  return (
    <PublicShell>
      <div className="grid gap-16 pb-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-24">
        <section>
          <p className="smallcaps text-ash">The proceedings of your own notes</p>
          <h1 className="mt-6 font-serif text-[64px] leading-[0.9] tracking-[-0.035em] [font-variation-settings:'opsz'_72] sm:text-[112px]">
            <Words>Everything you learn has evidence behind it.</Words>
          </h1>
          <ol className="mt-14 max-w-xl space-y-4 border-t border-rule-strong pt-6">
            {CLAUSES.map((c, i) => (
              <li key={i} className="grid grid-cols-[2rem_minmax(0,1fr)] font-serif text-[19px] leading-snug text-ink animate-enter" style={{ animationDelay: `${300 + i * 80}ms` }}>
                <span className="italic text-mark">{"abc"[i]}.</span>
                {c}
              </li>
            ))}
          </ol>
        </section>

        <form onSubmit={onSubmit} className="h-fit self-end lg:pb-2">
          <p className="smallcaps text-ash">{signupMode ? "New reader" : "Returning reader"}</p>
          <h2 className="mt-3 font-serif text-[40px] leading-none tracking-[-0.02em]">{signupMode ? "Open an account" : "Log in"}</h2>
          <div className="mt-8 space-y-6">
            {signupMode && (
              <label className="block text-[13px] text-graphite">
                Name
                <input className={FIELD} name="name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={200} autoComplete="name" />
              </label>
            )}
            <label className="block text-[13px] text-graphite">
              Email
              <input className={FIELD} type="email" name="email" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
            </label>
            <label className="block text-[13px] text-graphite">
              Password
              <input
                className={FIELD}
                type="password"
                name="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={8}
                maxLength={128}
                autoComplete={signupMode ? "new-password" : "current-password"}
              />
              {signupMode && <span className="mt-1.5 block text-[12.5px] text-ash">At least 8 characters.</span>}
            </label>
          </div>
          {error && (
            <div className="mt-6">
              <ErrorBox message={error} />
            </div>
          )}
          <Button type="submit" size="lg" busy={busy} className="mt-8 w-full">
            {busy ? "One moment…" : signupMode ? "Open account" : "Log in"} {!busy && <span aria-hidden>→</span>}
          </Button>
          <p className="mt-5 text-[14px] text-graphite">
            {signupMode ? "Already a reader? " : "New to SmartQuiz? "}
            <Link href={signupMode ? "/login" : "/signup"} className="ink-link font-medium text-ink">
              {signupMode ? "Log in" : "Open an account"}
            </Link>
          </p>
        </form>
      </div>
    </PublicShell>
  );
}
