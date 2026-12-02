# SmartQuiz

Turn any study material into grounded, source-cited quizzes — with on-chain **Proof of Grounding** for every question.
Industrial project · CMRIT Bengaluru · Industry partner: Dopove Private Limited
Team: Balaji Keerthi (runs the build) · Deepesh Kumar Kotta and Aravindh Balaji (review, test, present)

Claude Code built this repo step by step with the slash commands in `.claude/commands/`. **Status (2026-11-27):**
Review 1 (P00–P11) and Review 2 (R00–R11) are complete; all 12 final demo steps passed twice on Polygon Amoy with
the real models. R12 (report and slides) is next. See `docs/SUMMARY.md` for an overview and `docs/STATUS.md` for
the full log.

## 1. Install once
- Windows: Git, Python 3.11+, Node.js 24, Docker Desktop (PowerShell)
- Linux: Git, Docker + Compose, Node.js 22+, uv (bash) — see "Getting started → Linux"
- Claude Code (install guide: https://docs.claude.com → Claude Code → Quickstart)
- One FREE AI key for the app (no credit card): Groq from console.groq.com/keys, used for both generator and checker. A Gemini key is optional. Paste into `.env`
- A fresh MetaMask account used ONLY as the testnet issuer wallet, plus Amoy test POL from a Polygon faucet

## 2. Start
```powershell
Set-Location "C:\path\to\smartquiz"   # keep the quotes: paths may contain spaces
claude
```
Inside Claude Code, type `/` to see the project commands. Each one is a full prompt that Claude Code runs.

## 3. Order of commands
One person runs all of these, in order, in one session. Time estimates are in `docs/PLAN.md`.
P00–P11 were completed on 2026-11-04 and R00–R11 on 2026-11-26/27; they stay here as the record of how the code was built.

| # | Command | What it builds | State |
| --- | --- | --- | --- |
| 1 | `/p00-bootstrap` | Empty monorepo → api, web, contracts, Postgres, `merkle.py`. GitHub push as a backup | Done |
| 2 | `/p01-schema-auth` | Database schema and auth | Done |
| 3 | `/p02-ingest` | Textbook Mode | Done |
| 4 | `/p03-contract` | Registry contract | Done (Amoy `0x4093F5F19Eacf69Fc8144A1d39A3f6838D4dc518`) |
| 5 | `/p04-chain` | Chain service and document registration | Done |
| 6 | `/p05-quizgen` | Verified quiz generation and metrics | Done |
| 7 | `/p06-commit-attempt` | Quiz commit, attempts, coverage | Done |
| 8 | `/p07-chat` | Closed-book chat | Done |
| 9 | `/p08-verify-api` | Public verify API | Done |
| 10 | `/p09-web-core` | Main web screens, on the real API | Done |
| 11 | `/p10-web-chat-verify` | Chat and Verify pages | Done |
| 12 | `/p11-integrate` | End-to-end demo, seed script. GitHub push as a backup | Done |
| 13 | `/r00-cleanup` | Review fixes, GET attempt, pinned packages, gate0 headings | Done |
| 14 | `/r01-distractor-gate` | Gate 2 distractor falsity, misconceptions, quiz hash v2 | Done |
| 15 | `/r02-bloom` | Bloom's ladder on retests | Done |
| 16 | `/r03-mastery` | BKT mastery and gap report | Done |
| 17 | `/r04-revision` | Cited revision notes | Done |
| 18 | `/r05-fsrs` | FSRS review cards and review quizzes | Done |
| 19 | `/r06-open-ended` | Short answers, checker grading, educator deferral | Done |
| 20 | `/r07-credentials-contract` | SmartQuizCredentials (Amoy `0xe1B32EAfa2673E775bcdFB67F4816aF90DA40f4E`) | Done |
| 21 | `/r08-credentials-api` | Anchoring, badges, co-sign, revocation, verify | Done |
| 22 | `/r09-web-learning` | Mastery, revision, review, short-answer screens | Done |
| 23 | `/r10-web-credentials` | Profile, educator page, Verify Result/Badge tabs | Done |
| 24 | `/r11-final` | Final end-to-end test, seed, two rehearsals, docs | Done |
| 25 | `/r12-report-slides` | Mini project report and slides | Next |

Helpers anytime:
- `/next` — what to run next
- `/fix <error message>` — smallest correct fix with a test
- `/status` — writes docs/STATUS.md and prints an update block. **Paste that block back into the planning chat with Claude** so the plan can be adjusted.

## 4. Real Claude Code commands we use
| Command | When |
| --- | --- |
| `/memory` | Check or edit CLAUDE.md (project rules) |
| `/compact` | After each P-command finishes, to keep context small |
| `/clear` | When switching to unrelated work |
| `/code-review` | After P05 and P11 |
| `/security-review` | After P03, P08 and P11 |
| `/plan` or Shift+Tab | Optional: plan mode before a big change (every P-command already shows a plan and waits for "go") |

Inside the command files you will see labels such as `/context:`, `/constraints:`, `/test:`. These come from the
Claude Command cheat sheet and only structure the prompt; they are not commands you type.

## 5. Docs
- `CLAUDE.md` — rules Claude Code follows every session
- `docs/PLAN.md` — scope, command sequence, demo, cut list
- `docs/SPEC.md` — schema, API shapes, hashing, gates, contract
- `docs/RESEARCH.md` — research summary and why our approach is unique
- `docs/STATUS.md` — progress log (updated by every command)
- `docs/SUMMARY.md` — one-page overview of everything done so far (research basis, what is built, results, open issues)
- `docs/SLIDES-PROMPT.md` — prompt for the Review 1 slides (use in the Claude app)

## Getting started
There are two sets of commands: **Windows** (PowerShell, `scripts/dev.ps1`) and **Linux** (bash, `scripts/dev.sh`).
Use the one for your laptop. `.env` (repo root) must be filled in first on either.

### Linux (Fedora / bash)
Needs Docker with Compose, Node.js 22+ and [uv](https://docs.astral.sh/uv/) (uv fetches Python 3.12; the system
Python may be too new for PyTorch). Your user must be in the `docker` group. From the repo root:
```bash
./scripts/dev.sh setup     # once: api/.venv (Python 3.12, CPU torch), npm ci in web and contracts, web/.env.local
./scripts/dev.sh db        # Postgres on 5432
./scripts/dev.sh migrate   # apply database migrations (after db starts)
./scripts/dev.sh api       # http://localhost:8000/health   (own terminal)
./scripts/dev.sh web       # http://localhost:3000          (own terminal)
./scripts/dev.sh test      # pytest, hardhat test, web build
```
Stop `dev.sh web` before `dev.sh test` (or any `npm run build`): both use `web/.next`, and a build under a running dev
server leaves it serving stale CSS. If styles look missing, stop it, delete `web/.next` and start it again.

Check the LLM keys and model names:
```bash
PYTHONUTF8=1 api/.venv/bin/python api/scripts/check_llm.py
```
Copying the repo from Windows? Delete `api/.venv` and every `node_modules` first (they hold Windows binaries), then
run `setup`. Keep `api/.cache/llm.sqlite`: it holds cached LLM replies that save free-tier quota.

### Windows (PowerShell)
From the repo root. Keep the quotes, because paths may contain spaces. PowerShell 5.1 has no `&&`.

First-time setup (`.env` must already be filled in):
```powershell
python -m venv api\.venv
# CPU-only PyTorch first, so no GPU files are downloaded
api\.venv\Scripts\python.exe -m pip install torch --index-url https://download.pytorch.org/whl/cpu
api\.venv\Scripts\python.exe -m pip install -r api\requirements.txt
Push-Location web; npm.cmd install; Pop-Location
Push-Location contracts; npm.cmd install; Pop-Location
Set-Content -Path web\.env.local -Value "NEXT_PUBLIC_API_URL=http://localhost:8000" -Encoding ascii
```

Run each of these from the repo root, with `api` and `web` in their own terminals:
```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1 db     # Postgres on 5432
powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1 migrate   # apply database migrations (after db starts)
powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1 api    # http://localhost:8000/health
powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1 web    # http://localhost:3000
powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1 test   # pytest, hardhat test, web build
```

Check the LLM keys and model names (prints no key values, sends one tiny request to each provider):
```powershell
api\.venv\Scripts\python.exe api\scripts\check_llm.py
```

## Run the demo (final, Linux)
The final demo (12 steps, `docs/PLAN.md` "Final demo") runs with `CHAIN_OPTIONAL=false`, so a chain failure cannot
pass silently. Check the issuer wallet has test POL first (about 0.1 POL covers seed + demo; each tx costs
0.003–0.011 POL on Amoy). Use a **fresh database** so the stage IDs are clean. From the repo root, each server in its own terminal:
```bash
./scripts/dev.sh db
docker exec smartquiz-db-1 psql -U smartquiz -d postgres -c "CREATE DATABASE smartquiz_final"   # once
export DATABASE_URL=postgresql+psycopg://smartquiz:smartquiz@localhost:5432/smartquiz_final     # your DB user/password
(cd api && PYTHONUTF8=1 .venv/bin/python -m alembic upgrade head)
(cd api && CHAIN_OPTIONAL=false PYTHONUTF8=1 .venv/bin/python -m uvicorn app.main:app --port 8000)   # same DATABASE_URL
./scripts/dev.sh web
# before the demo (same DATABASE_URL): accounts, chapter ingested + co-signed, warm-up attempt, quiz 1 ready and
# NOT started, the mastery excerpt with a mastered concept. Paste what it prints.
(cd api && PYTHONUTF8=1 .venv/bin/python scripts/seed_demo.py)
```
Environment variables override `.env`, so the dev database and `CHAIN_OPTIONAL` in `.env` stay as they are.
`seed_demo.py` creates `demo@example.com` (password `final-demo`, or `--password` / `SMARTQUIZ_DEMO_PASSWORD`) and
`educator@example.com` (`final-educator`, or `--educator-password` / `SMARTQUIZ_EDUCATOR_PASSWORD`, role set with
`make_educator.py`). Re-running it reuses everything and makes a new quiz 1 if the old one was started.

Why a second, small document: on the chapter (482 facts in 450 concepts) a concept can only reach "mastered" by
answering the same fact right at three Bloom levels, and practice quizzes retest a correctly answered fact only after
every unused fact is used (SPEC 4). `samples/mastery_excerpt.txt` is the chapter's "Access control: four steps" block;
the seed answers three short quizzes on it correctly, so step 12 can claim a real badge on stage.

Use one normal window for the learner and one private window for the educator (they would share a login otherwise).
1. **Learner:** Index (front page) → Library → `sample.pdf` → textbook: imprint (fact root, Amoy link), contents, numbered
   facts; click a fact → its sidenote → **p. N** opens that page of the original PDF.
2. Open quiz 1 (URL from the seed) → the seal: fingerprint + commit transaction → **Begin — the clock starts now**. Metrics show gate rejections and reasons.
3. Answer (keys A–D, ← →; miss a few, write one vague short answer) → **Hand in the paper** → report: score, results
   table, footnoted evidence, margin notes → **A new paper, no repeats** → Metrics (Volume line): repeat rate 0.
4. **Ask** (Volume line, page title "Inquiry"): "What are the four steps of access control?" (cited) → "What is the capital of France?" (not covered + 2 sections).
5. On a result, **Verify this question on chain** → verdict, proof steps, `verifyFact` true → edit one word → **re-check on chain** → false.
6. **Verify this paper** → recomputed fingerprint = the one committed before the attempt (PASS).
7. Results: each wrong choice shows its misconception and cited fact. Metrics page: Gate 2 rejections, Bloom levels.
8. Volume line → **Mastery** (the atlas) → gap report (two attempts: warm-up + quiz 1) → **Notes for my 3 weakest concepts** (every sentence cited).
9. Volume line → **Review** → due now (wrong answers are due one minute after submit) → **Begin the review**
   (only facts answered wrong; one short answer graded with "Graded against" chips).
10. **Educator:** Educator (the register) → Marking → grade the deferred answer (learner: **Check grading again**). In both R11
    rehearsals the real checker was confident on every short answer, so the queue was empty: say so on stage (deferral
    is covered by `tests/test_e2e.py`) →
    Volumes tab → **Co-sign the fact root** on `mastery_excerpt.txt` (the chapter is already co-signed by the seed) →
    learner: a question's Verify record shows "educator co-signature … PASS".
11. **Educator:** Results → **Anchor results** → learner: quiz results → **Verify my result** → attempt hash, Merkle proof, on-chain root, ✓ Match.
12. **Learner:** account initial (top right) → Credentials & wallet → paste a MetaMask address → **Save** (or leave empty: custodial) → `mastery_excerpt.txt` → Mastery →
    **Claim the certificate** on a mastered concept (or under "Ready to claim" on Credentials) → Verify (✓ Valid) → **Educator:** Certificates → **Revoke certificate…** (reason) →
    learner: reload Verify → "✗ Revoked by an educator".

If Amoy is unreachable, use a local chain instead (SPEC section 6) with `CHAIN_OPTIONAL=true`, and say so on stage.
The Review 1 demo (steps 1–6 only) works the same way; the Windows commands are in "Getting started → Windows".
