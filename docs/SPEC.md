# SmartQuiz — Technical spec (source of truth; sections 1–8 Review 1, section 9 Review 2)

If a shape here must change, change it here first, then in code, and note it in `docs/STATUS.md`.

## 1. Database (PostgreSQL 16 + pgvector)

| Table | Columns |
| --- | --- |
| users | id uuid pk, email unique, password_hash, name, created_at |
| documents | id uuid pk, user_id fk, filename, file_sha256, fact_root (hex, nullable until ingestion finishes), fact_count int, sections_count int, facts_dropped int, facts_unfaithful int, register_tx (nullable), status (`ingesting`/`ready`/`failed`), created_at |
| sections | id serial pk, document_id fk, parent_id nullable, heading, level int, page_start, page_end, position int |
| facts | id serial pk, document_id fk, section_id fk, idx int (0-based, unique per document), concept, text, quote, page, char_start, char_end, text_hash (hex), leaf_hash (hex), embedding vector(384) |
| quizzes | id uuid pk, user_id fk, document_id fk, status (`generating`/`ready`/`failed`), quiz_hash (hex, nullable until ready), salt (hex, nullable until ready), commit_tx nullable, time_limit_sec int, started_at nullable, created_at |
| questions | id uuid pk, quiz_id fk, position int, stem, options jsonb (list of 4 strings), answer_index int, fact_idxs int[] (facts.idx values, sorted ascending), target_fact_idx int (facts.idx, always in fact_idxs), bloom_level (`remember`/`understand`/`apply`/`analyze`, SPEC 9.3), fingerprint, gate_results jsonb, dependence_score float, flagged_general bool, stem_embedding vector(384) |
| attempts | id uuid pk, quiz_id fk, user_id fk, answers jsonb, score int, total int, time_taken_sec int, created_at |
| fact_coverage | user_id, fact_id (facts.id), times_tested int, last_correct bool, last_bloom, updated_at — pk (user_id, fact_id) |
| generation_log | id serial pk, document_id fk, quiz_id nullable, candidate_id uuid nullable (one per generator output), gate (`gate0_fact`/`gate1`/`gate3`/`gate4`/`dup_fingerprint`/`dup_cosine`/`generator_error`), passed bool, reason text, same_family_fallback bool default false, created_at |

Indexes: HNSW on facts.embedding (cosine); unique (document_id, idx) on facts; unique (user_id, file_sha256) on documents; index on questions.fingerprint.

Fact references: `questions` store `facts.idx`, `fact_coverage` stores `facts.id`. Convert through (document_id, idx); never compare the two directly.

## 2. API (FastAPI, JSON, bearer JWT except where marked public)

```
POST /auth/signup        {email, password, name}            -> {token, user:{id,email,name}}
POST /auth/login         {email, password}                  -> {token, user}
GET  /auth/me                                               -> {id,email,name}

POST /documents          multipart file (.pdf or .txt)      -> DocumentOut
GET  /documents                                             -> [DocumentOut]
GET  /documents/{id}                                        -> DocumentOut
GET  /documents/{id}/textbook                               -> {document:DocumentOut, sections:[SectionOut]}
POST /documents/{id}/register                               -> DocumentOut   (retry chain registration)

POST /quizzes            {document_id, num_questions:10, time_limit_sec:600} -> QuizOut (returns immediately, status "generating")
GET  /quizzes/{id}                                          -> QuizOut (no answers; "questions":[] until started)
GET  /quizzes/{id}/progress                                 -> QuizProgressOut
POST /quizzes/{id}/start                                    -> QuizOut (with questions; sets started_at once; 409 unless status is "ready")
POST /quizzes/{id}/attempts {answers:[int|null], time_taken_sec} -> AttemptResult

POST /chat               {document_id, message}             -> ChatOut

GET  /metrics/{document_id}                                 -> MetricsOut

PUBLIC (no auth):
GET  /verify/question/{question_id}                         -> VerifyQuestionOut (409 until the quiz has a submitted attempt)
POST /verify/fact        {document_id, idx, text}           -> {leaf, verified_on_chain:bool|null, root, chain_status}
GET  /verify/quiz/{quiz_id}                                 -> VerifyQuizOut
```

Shapes:
```json
DocumentOut = {"id":"uuid","filename":"os_ch3.pdf","status":"ready","sections_count":12,"fact_count":184,
  "facts_dropped":9,"facts_unfaithful":2,"fact_root":"0x…","register_tx":"0x…|null","explorer_url":"https://amoy.polygonscan.com/tx/0x…|null",
  "chain_status":"confirmed","created_at":"iso"}

SectionOut = {"id":3,"heading":"3.2 Process Scheduling","level":2,"page_start":37,"page_end":41,
  "facts":[{"idx":214,"text":"…","page":37,"concept":"Round-robin scheduling"}],"children":[SectionOut]}

QuizOut = {"id":"uuid","document_id":"uuid","status":"ready","time_limit_sec":600,"quiz_hash":"0x…|null","commit_tx":"0x…|null",
  "explorer_url":"…|null","chain_status":"confirmed","questions":[{"id":"uuid","position":1,"stem":"…","options":["a","b","c","d"],
  "bloom_level":"remember","flagged_general":false}],
  "started_at":"iso|null","submitted":false,
  "generation":{"candidates":14,"accepted":10,"rejected":4}}
  // status "generating": "questions":[], "generation":null, quiz_hash and commit_tx null, chain_status "pending".
  // status "ready", not started: hash and commit fields filled, "questions":[].
  // After the attempt is submitted, each question also has "fact_idxs":[214]. Never before.
  // target_fact_idx and answer_index are never in QuizOut.
  // started_at lets the web timer survive a refresh; submitted is true once the attempt exists.
  // generation.rejected = candidates with a failed gate, validation or duplicate row; a spare that passed but was not needed is neither accepted nor rejected.

QuizProgressOut = {"accepted":6,"rejected":3,"target":10,"stage":"verifying"}
  // stage: selecting | generating | verifying | committing | done | failed

AttemptResult = {"attempt_id":"uuid","score":7,"total":10,"results":[{"question_id":"uuid","chosen":2,
  "correct_index":1,"correct":false,"sources":[{"idx":214,"text":"…","page":37,"section":"3.2 Process Scheduling"}]}],
  "weak_concepts":[{"concept":"Round-robin scheduling","wrong":2,"facts":[214,216]}]}
  // weak_concepts come from the target facts of wrong answers.

ChatOut = {"abstained":false,"answer":"… [F214] …","citations":[{"idx":214,"text":"…","page":37}],
  "nearest_sections":[],"best_similarity":0.71}
  // abstained: {"abstained":true,"answer":"This isn't covered in your material.","citations":[],
  //             "nearest_sections":[{"id":3,"heading":"…"},{"id":5,"heading":"…"}],"best_similarity":0.32}

MetricsOut = {"document_id":"uuid","candidates":28,"accepted":20,
  "rejected_by_gate":{"gate1":3,"gate3":4},   // plus "generator_error" when there are any"top_reasons":[{"gate":"gate1","reason":"…","count":2}],
  "duplicates_blocked":{"fingerprint":2,"cosine":1},"flagged_general":2,"avg_dependence":0.78,
  "repeat_rate_between_quizzes":0.0,"same_family_checker_used":false,"same_family_gate_calls":0}
  // candidates = distinct generation_log.candidate_id.
  // gate0_fact rows belong to ingestion (candidate_id null): exclude them from rejected_by_gate and top_reasons, which describe questions.
  // same_family_gate_calls counts them, because they are checker calls.
  // repeat_rate_between_quizzes = share of target facts that were the target in more than one of this user's practice quizzes for the document (review quizzes repeat due facts by design, SPEC 9.6; R11).

VerifyQuestionOut = {"question_id":"uuid","stem":"…","document_id":"uuid","doc_id_onchain":"0x…",
  "onchain_root":"0x…|null","db_root":"0x…","chain_status":"confirmed","facts":[{"idx":214,"text":"…","page":37,"text_hash":"0x…",
  "leaf":"0x…","proof":["0x…"],"verified_on_chain":true}],"registry_address":"0x…","explorer_url":"…|null"}

VerifyQuizOut = {"quiz_id":"uuid","recomputed_hash":"0x…","onchain_hash":"0x…|null","match":true,
  "chain_status":"confirmed","commit_tx":"0x…|null","explorer_url":"…|null"}
```

Rules:
- `answer_index` is never sent to the client before an attempt is submitted. `/verify/*` never returns answer keys.
- `fact_idxs` and Source chips are hidden until the attempt is submitted. `GET /verify/question/{id}` returns 409 `{"detail":"Available after the quiz is submitted"}` until then, otherwise a learner could read the cited facts mid-quiz.
- `chain_status`: `pending` (work not finished), `confirmed` (tx or on-chain read succeeded), `offline` (registration/commit/read failed or is missing). When offline, every `verified_on_chain`, `onchain_*` and `match` value is `null`, never `false`, and the UI shows a visible "chain offline" badge. `false` always means a real mismatch. With `CHAIN_OPTIONAL=false`, a failed read on `/verify/*` returns 503.
- `explorer_url` is null when the connected chain id is not 80002.

## 3. Ingestion (Textbook Mode)
1. Hash the file (sha256). Same user + same hash → return the existing document (idempotent).
2. Parse: PyMuPDF. Headings from `get_toc()`; if empty, detect by font size/bold; fallback one section per page. `.txt`: lines that look like headings (short, no full stop, numbered or Title Case) start sections.
   Skipped while parsing: page footers matching `N / N`, and text under the headings in `SKIPPED_HEADINGS` (`app/ingest/prompts.py`), up to the next bold line at least as large as that heading.
3. Consecutive sections are packed into chunks of up to 6000 chars (a longer section is split at sentence ends), to save requests → one generator call per chunk → JSON `{"facts":[{"fact": str, "quote": str, "concept": str}]}` (an object, because the provider forces JSON object mode).
   - fact = one self-contained claim (understandable without the passage); quote = verbatim text copied from the chunk.
   - Coverage: if the reply's located quotes end before 75% of the chunk (and at least 1000 chars remain), one follow-up call extracts the rest. A reply that fails JSON validation twice (`BadJSONError`, usually too long) is retried as two halves cut at the sentence end nearest the middle, at most 2 levels deep. Generator `reasoning_effort` comes from `GENERATOR_REASONING_EFFORT` (`low`), because gpt-oss at the default effort spent its output on reasoning.
4. Locate quote in its chunk: exact `find`, else rapidfuzz `partial_ratio_alignment` ≥ 90 (exact only under 20 chars) → char_start/char_end in section text (whitespace collapsed to single spaces), page from offset map. `facts.quote` stores the source span at those offsets. Not found, malformed, or crossing two sections → drop, count `facts_dropped`.
4a. Faithfulness (`gate0_fact`): one batched checker call per chunk, on the located quotes and their facts. Input `{"items":[{"id","quote","fact"}]}`, output `{"faithful":[id],"not_faithful":[{"id","reason"}]}` (compact, to fit the checker's 1000 output tokens per minute; only rejections carry a reason). NOT_FAITHFUL → drop, count `facts_unfaithful`. Each check → one `generation_log` row (`candidate_id` and `quiz_id` null). Missing verdicts → retry once with attempt = 1, then treated as NOT_FAITHFUL. A wrong-shaped reply twice → the document is `failed`.
5. De-duplicate facts within a document by cosine ≥ 0.95, keeping the first in reading order. Not counted in `facts_dropped`.
6. idx assigned 0..n-1 in reading order. text_hash, leaf, embedding. Merkle root over leaves per section 8. Zero facts → status `failed`.
7. Attempt chain registration, then set status `ready`. Failure does not block: register_tx stays null, `status` is still `ready`, `chain_status` is `offline`.

## 4. Quiz generation and gates
`POST /quizzes` creates the quiz with status `generating` and returns immediately. A background job does selection, generation, gates and duplicate checks, saves the questions, computes quiz_hash, commits on chain, then sets status `ready`. If it cannot produce any question, or the commit fails with `CHAIN_OPTIONAL=false`, status is `failed`. Failed quizzes do not count as used in selection.

Selection (N target facts, for this user + document), in order:
1. Unused: never `target_fact_idx` of an earlier non-failed quiz, even if that quiz has no attempt.
2. `last_correct=false`, oldest first.
3. Used as a target but never answered.
4. Oldest tested.

Spread across sections proportional to fact count; max 2 targets per concept.
Only the target fact counts as used or covered. A context fact in `fact_idxs` does not. "0 repeated facts" means 0 repeated target facts, and holds until unused facts run out.

Retesting a fact (tiers 2–4): the next `bloom_level` on the ladder from `last_bloom` (or from the earlier question's level), per SPEC 9.3, so the fingerprint differs. If still a duplicate, drop it and take the next fact.

Generator prompt output (JSON): `{"questions":[{"target_idx", "stem", "options":[4], "answer_index", "fact_idxs":[target + up to 2 same-section idx], "bloom_level"}]}` (`target_idx` maps each question back to its target). Context offered per target: up to 4 same-section facts nearest by idx. A reply item that is missing or malformed is logged as `generator_error` and joins the batched regeneration. First call: N targets + max(2, ceil(0.3·N)) spares, interleaved across sections so the first N kept stay spread.
Gates run as one batched checker call each (Gate 1 and Gate 3 in parallel, then Gate 4 on the survivors); ids still missing get one more call with attempt = 1, then fail closed. Gate 3 and Gate 4 see the options shuffled (seeded by candidate_id).
Distractors must be plausible and must not be true according to the cited facts.

| Gate | Model | Input | Pass rule |
| --- | --- | --- | --- |
| gate1 grounding | checker | cited fact texts + stem + correct option | verdict `SUPPORTED` |
| gate3 solvability | checker | cited fact texts + stem + options shuffled | picks the correct option |
| gate4 dependence | checker | stem + options only (no facts) | always passes; returns choice + confidence 0–100 |

dependence_score = 1 − (confidence/100 if blind choice correct else 0). `flagged_general = dependence_score < 0.3`.
Duplicate checks after gates: fingerprint, then cosine ≥ 0.85 vs earlier stems (same user + document), except earlier questions with the same target fact at a different `bloom_level` (retests, SPEC 9.3).
Request budget: all target questions come from ONE generator call (attempt = 0). Targets that fail Gate 1 or 3 share ONE batched regeneration call (attempt = 1; the attempt number is part of the LLM cache key); a target that fails again is dropped. To end up with N questions, the first call may request spare targets beyond N.
Checker responses are JSON with a short `reason`. Every gate call → one `generation_log` row.

`gate_results` (integers only, no floats, so the hash is stable):
`{"gate1":{"verdict":"SUPPORTED","reason":"…"},"gate3":{"passed":true,"choice":1,"reason":"…"},"gate4":{"choice":1,"confidence":40,"reason":"…"}}`
`choice` is the index in the stored option order, mapped back from any shuffle.

Checker independence depends on the model family, not the vendor: generator and checker both run on Groq, using `openai/gpt-oss-120b` and `qwen/qwen3.8-27b`. Family = the model id before `/`, otherwise before the first `-` (`provider.model_family`).

Same-family fallback (emergency only): if the checker must use a model of the generator's family, gate calls are logged with `same_family_fallback=true`, and the metrics page shows a warning banner with the count. Revert it before the demo if possible; if not, say so on stage. Gemini remains an optional generator: set GENERATOR_BASE_URL to its URL and LLM_GENERATOR_MODEL to a Gemini model, and `provider.py` uses GEMINI_API_KEY.

Limits (`provider.py`): each role has RPM, TPM and REQUESTS_PER_DAY in `.env`. Every network request, including retries, counts against the day's budget (UTC, per role and model, in `api/.cache/llm.sqlite`); cache hits do not. Budget spent, or a provider reporting a daily limit → `DailyLimitError` at once with no retries. Per-minute 429s wait and retry, honouring `Retry-After`.

## 5. Chat
Embed message → top 8 facts by cosine (same document). best < CHAT_MIN_SIM → abstain with 2 nearest section headings (by section-heading embedding or by the sections of the top facts).
Else generator answers using only those facts, citing `[F<idx>]`. Post-check: cited idx ⊆ retrieved; else retry once (attempt = 1), then abstain.

## 6. Smart contract `SmartQuizRegistry.sol` (Amoy)
```solidity
constructor(address initialOwner)                // OpenZeppelin v5 Ownable
function registerDocument(bytes32 docId, bytes32 factRoot, uint32 factCount) external onlyOwner;   // event DocumentRegistered(docId, factRoot, factCount)
function commitQuiz(bytes32 quizId, bytes32 docId, bytes32 quizHash) external onlyOwner;           // event QuizCommitted(quizId, docId, quizHash); reverts if already committed or doc unknown
function verifyFact(bytes32 docId, bytes32 leaf, bytes32[] calldata proof) external view returns (bool); // MerkleProof.verify
function getDocument(bytes32 docId) external view returns (bytes32 factRoot, uint32 factCount, uint64 registeredAt);
function getQuiz(bytes32 quizId) external view returns (bytes32 docId, bytes32 quizHash, uint64 committedAt);
```
quizId on chain = keccak256(utf-8 quiz UUID string).
Explorer: `https://amoy.polygonscan.com/tx/<hash>`.

Local fallback: run `npx.cmd hardhat node`, then `npx.cmd hardhat run scripts/deploy.ts --network localhost`. The script uses the issuer address as owner, sends the issuer 100 test ETH from account 0, and prints the address. It writes REGISTRY_ADDRESS to `.env` only for `--network amoy`. To use the local chain, set AMOY_RPC_URL=http://127.0.0.1:8545 and REGISTRY_ADDRESS to the printed value by hand, keeping the Amoy address noted. ChainService reads the chain id from the RPC.

## 7. Web pages (Next.js)
`/login`, `/signup`, `/` (my documents + upload), `/documents/[id]` (textbook tree, upload card with root + tx link, buttons: Start quiz, Chat, Metrics), `/quiz/[id]` (generation progress bar, then timer, one question per screen, Source chip after submit only, result + weak concepts), `/documents/[id]/chat`, `/documents/[id]/metrics`, `/verify` (public; question ID or quiz ID).
Any page showing chain data shows a visible "chain offline" badge when `chain_status` is `offline`.
The web app always uses the real API. Mock data is for tests only.

Attempt timing: `POST /quizzes/{id}/start` sets `started_at`, and the server enforces `now − started_at ≤ time_limit_sec + 30`. Neither generation time nor time on the start screen counts against the learner. `time_taken_sec` is for display.

## 8. Exact hash formats
All hashes are stored and returned as lowercase hex with `0x`, except `salt` and `fingerprint` (lowercase hex, no prefix).

**Fingerprint**
```
sha256(utf-8(",".join(str(i) for i in sorted(set(fact_idxs))) + "|" + bloom_level)).hexdigest()
example: fact_idxs [216, 214], "remember" → sha256 of "214,216|remember"
```

**Merkle tree**
- text_hash = keccak256(utf-8 fact text), with no normalisation.
- leaf = keccak256(keccak256(abi.encode(uint256 idx, bytes32 text_hash))), the OpenZeppelin leaf format.
- Leaves stay in our idx order. They are not sorted first, so the root differs from OpenZeppelin's JS `StandardMerkleTree`, but proofs verify with Solidity `MerkleProof.verify`.
- Build level by level, pairing left to right: parent = keccak256(min(a,b) || max(a,b)), comparing the 32 bytes as unsigned big-endian.
- An odd last node is promoted unchanged to the next level.
- One leaf: root = leaf. Zero leaves: an error.
- Proof = sibling hashes from bottom to top, with nothing added at levels where the node was promoted.

**quiz_hash**
```python
salt = secrets.token_hex(16)   # 32 lowercase hex chars, no 0x
obj = {"questions": [{"stem": ..., "options": [...], "answer_index": ..., "fact_idxs": [...], "gate_results": {...}}
                     for q in questions ordered by position ascending], "salt": salt}
canonical = json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
quiz_hash = "0x" + keccak256(canonical).hex()
```
`target_fact_idx`, `dependence_score`, `flagged_general` and `bloom_level` are not hashed.

---

## 9. Review 2 additions (DRAFT 2026-11-26)
Sections 1–8 stay valid for everything built in Review 1. This section adds the Review 2 shapes. Each R command
(`docs/PLAN.md`) finalizes its own subsection before writing code and notes any change in `docs/STATUS.md`.
One Alembic migration per command (`0003_…` onwards); existing rows get defaults that keep Review 1 behaviour.

### 9.1 R00 — attempts after refresh
```
GET /attempts/{attempt_id}                                  -> AttemptResult (owner only; 404 otherwise)
```
`QuizOut` adds `"attempt_id":"uuid|null"` (set once submitted), so the web reloads results from the API instead of sessionStorage.
`gate0_fact` input items add `"section":"<heading path>"` (e.g. "3 Threats > 3.2 Malware"), so the checker sees the context.

### 9.2 R01 — Gate 2 (distractor falsity), misconceptions, hash v2
DB: `questions.distractors jsonb` (default `[]`), `quizzes.hash_version int` (default 1; new quizzes 2).
`generation_log.gate` adds `gate2`.

Generator item (MCQ) adds `distractors`, one entry per wrong option, in the generator's option order:
`{"option":1,"fact_idxs":[213],"misconception":"confuses phishing with pretexting"}`.
- `fact_idxs` ⊆ that item's target + context idx, non-empty: the facts that show the distractor is false.
- `misconception`: ≤ 12 words, built from terms in the notes. Validation fails if entries are missing, duplicated or point at the answer.
- After the option shuffle (SPEC section 4) `option` is remapped to the stored order. Stored sorted by `option`.

Gate 2 (checker, one batched call, run in parallel with Gates 1 and 3):
input `{"items":[{"id":0,"facts":[{"idx":213,"text":"…"}],"stem":"…","answer":"…","distractors":[{"d":0,"text":"…","fact_idxs":[213]}]}]}`
output `{"results":[{"id":0,"verdicts":[{"d":0,"verdict":"FALSE"}],"reason":"≤ 12 words, only when one is not FALSE"}]}`.
Verdicts: `FALSE` (the facts show it is wrong), `TRUE` (the facts make it correct too), `UNSUPPORTED` (the facts do not
settle it), `SAME_AS_ANSWER`. Passes only if every distractor is `FALSE`; a missing or unknown verdict counts as `UNSUPPORTED`.
`facts` = the question's `fact_idxs` plus every distractor's `fact_idxs`. Rejection order when several gates fail: Gate 1, then 2, then 3. Missing ids: one more call with attempt = 1, then fail closed.
Gate 1, 2 and 3 failures share the ONE batched regeneration call (CLAUDE.md rule 5).

`gate_results` adds `"gate2":{"passed":true,"verdicts":[{"option":1,"verdict":"FALSE"},…],"reason":"…"}` (`option` in stored order).

After submit, each `AttemptResult.results[]` item adds `"misconceptions":[{"option":1,"misconception":"…","sources":[{"idx","text","page","section"}]}]`.
Before submit the distractors are never sent (CLAUDE.md rule 7). `MetricsOut.rejected_by_gate` adds `gate2`.

**quiz_hash v2** (`hash_version = 2`): as section 8, but the object is
```python
{"v": 2, "salt": salt, "questions": [{"qtype", "stem", "options", "answer_index", "fact_idxs", "distractors",
                                      "model_answer", "gate_results"} for q ordered by position]}
```
`distractors` as stored (`[]` for short answers); `model_answer` is null for MCQs. `/verify/quiz` recomputes with the
version stored on the quiz; Review 1 quizzes stay v1 and must still match (regression test on a stored v1 quiz).

### 9.3 R02 — Bloom's ladder
`BLOOM_LEVELS = remember, understand, apply, analyze`. New targets alternate remember / understand (as now).
Retest (tiers 2–4 and review mode): `last_correct = true` → one level up (cap `analyze`); `false` → one level down (floor `remember`).
Tier 3 (asked, never answered): one level up. If that equals the earlier level (cap or floor), use the neighbouring level so the fingerprint differs.
The question stores the ladder's level; the generator's echoed `bloom_level` is ignored.
The stem cosine check (SPEC 4) does not compare a retest with earlier questions of the same target fact at another level: they ask about the same fact by design, and the fingerprint already differs. It still compares with every other earlier stem, and with the same target at the same level.
Gate 1 output adds `"bloom":"apply"` (the checker's own judgement, no extra call; it is not told the asked level) → `gate_results.gate1.bloom`, `null` if missing or not one of the four. A mismatch is logged as a `generation_log` row `gate="bloom_mismatch"`, `passed=true`, not dropped, and is not counted in `rejected_by_gate`.
`MetricsOut` adds `"bloom_levels":{"remember":4,"understand":3,"apply":2,"analyze":1}` and `"bloom_mismatches":2` (accepted questions; a `null` label is not a mismatch).

### 9.4 R03 — Mastery (BKT) and gap report
DB `mastery`: user_id, document_id, concept, p_mastery float, answered int, updated_at — pk (user_id, document_id, concept).
Update on every final grade, using the concept of the question's **target** fact:
```
correct:   p' = p(1−s) / (p(1−s) + (1−p)g)        wrong or partial: p' = p·s / (p·s + (1−p)(1−g))
then       p  = p' + (1−p')·t                     p_init 0.2, t (learn) 0.15, s (slip) 0.10, g (guess) 0.25 MCQ / 0.05 short
```
Status: `untested` (answered 0), `weak` (< 0.40), `learning` (0.40–0.95), `mastered` (≥ 0.95).
```
GET /documents/{id}/mastery -> MasteryOut
MasteryOut = {"document_id":"uuid","summary":{"mastered":3,"learning":5,"weak":4,"untested":20},
  "concepts":[{"concept":"Phishing","section_id":3,"section":"3.2 Social engineering","p_mastery":0.31,"answered":3,
               "status":"weak","fact_idxs":[211,212],"badge_id":"uuid|null"}]}
  // order: weak (lowest first), learning, untested, mastered.
```
Concepts match case-insensitively (trimmed, lower case): `mastery.concept` and `concepts[].concept` use the spelling of the
concept's lowest-idx fact; `section_id` / `section` (heading) come from that fact; `fact_idxs` = every fact of the concept.
Untested concepts show `p_mastery` = p_init 0.2. Within a status: lowest `p_mastery` first (untested: document order).
Every final grade goes through one hook (`app/learn/grading.py on_final_grade`): coverage + mastery in the same
transaction (FSRS R05 and short answers R06 plug in there). `api/scripts/backfill_mastery.py` rebuilds the table by
replaying all attempts in `created_at` order (idempotent).

### 9.5 R04 — Revision notes
DB `revision_notes`: id, user_id, document_id, concept, sentences jsonb `[{"text","fact_idxs"}]`, dropped int, created_at.
```
POST /documents/{id}/revision {"concepts":["…"]|null}  -> RevisionOut   (null = the 3 weakest weak/learning concepts; 409 if none)
GET  /documents/{id}/revision                           -> RevisionOut   (latest note per concept)
RevisionOut = {"notes":[{"concept":"Phishing","sentences":[{"text":"…","fact_idxs":[211]}],"dropped":1,"created_at":"iso"}]}
```
One generator call for all requested concepts, given only their facts → `{"notes":[{"concept","sentences":[{"text","fact_idxs"}]}]}`.
Each sentence's `fact_idxs` ⊆ that concept's facts, else dropped. One batched Gate 1 call (gate `revision_gate1` in
`generation_log`) checks each sentence against its facts; `NOT_SUPPORTED` → dropped and counted.
Details (R04): the generator gets each concept's facts as `{"concepts":[{"concept","facts":[{"idx","text"}]}]}` and writes
3–6 plain sentences per concept. Dropped and counted before the checker: empty or > 400-char text, `fact_idxs` empty or not
⊆ the concept's facts, any sentence after the 6th. Gate 1 here is a statement form of the Gate 1 prompt
(`{"items":[{"id","facts","sentence"}]}` → SUPPORTED / NOT_SUPPORTED); ids without a verdict get one retry, then count as
NOT_SUPPORTED. `generation_log` rows: quiz_id null, candidate_id = the note id. Concepts match case-insensitively (as 9.4);
one note per requested concept is stored, even if all its sentences were dropped. Errors: 404 not owner, 409 document not ready or
no weak/learning concept, 422 unknown concept or not 1–5 concepts, 429 daily LLM limit, 502 other LLM failure (nothing stored).
GET orders the notes like the gap report (weakest first).

### 9.6 R05 — FSRS review mode
DB `review_cards`: user_id, fact_id (facts.id), card jsonb (`fsrs` `Card.to_dict()`), due timestamptz, last_rating int — pk (user_id, fact_id).
Updated from the target fact on every final grade: wrong → `Again`, partial → `Hard`, correct → `Good` (default `Scheduler`).
`POST /quizzes` adds `"mode":"practice"|"review"` (default `practice`; `quizzes.mode` column).
Review mode selects only cards with `due ≤ now`, most overdue first, max 2 per concept, Bloom ladder applied, all gates
as usual. Fewer due than requested → a shorter quiz; none due → 409 `{"detail":"Nothing due for review","next_due":"iso|null"}`.
```
GET /documents/{id}/review -> {"due_now":4,"next_due":"iso|null","cards":37}
```
Practice selection (section 4, CLAUDE.md rule 4) is unchanged. In review mode the fingerprint check (section 4) runs only
within the new quiz, not against earlier quizzes: a fact reviewed many times runs out of the 4 Bloom levels, and a
repeat question is expected there. The stem-embedding backup check is skipped in review mode for the same reason.
Details (R05): `fsrs==6.3.3`, default `Scheduler()` (learning steps 1 min and 10 min, fuzzing on). A new card is due
after 1 min on `Again`, 5.5 min on `Hard`, 10 min on `Good`. `Card(card_id=facts.id)`. A null (skipped) MCQ answer is
`wrong`. The 409 comes before any quiz row or LLM call. The Bloom level of a review target is `next_bloom(last_bloom,
last_correct)` from `fact_coverage` (SPEC 9.3). Spares in review mode are only further due cards. `QuizOut` adds
`"mode"`. `api/scripts/backfill_mastery.py` also deletes and replays the review cards of each user + document, at
each attempt's `created_at`.

### 9.7 R06 — Open-ended (short-answer) questions
DB: `questions.qtype` (`mcq`/`short`, default `mcq`), `questions.model_answer text null`, `questions.dependence_score`
becomes nullable (null for short), `attempts.grading_status` (`final`/`pending_review`, default `final`),
table `answer_grades`: id uuid, attempt_id, question_id, answer_text, verdict, confidence int, reason, fact_idxs int[],
deferred bool, educator_id null, educator_verdict null, graded_at null.
`POST /quizzes` adds `"num_short":2` (0–3; review mode allows it too). The generator writes short items as
`{"target_idx","qtype":"short","stem","model_answer","fact_idxs","bloom_level"}`; stored with `options: []`, `answer_index: -1`.
Short questions run Gate 1 (model answer supported) and Gate 3s (checker: facts + stem + model answer → `ANSWERABLE` /
`AMBIGUOUS`); no Gate 2 or 4. `QuizOut` questions add `"qtype"`; short ones have `"options":[]`.
Attempt `answers` items: int|null for MCQ, string|null (≤ 500 chars) for short.
Grading on submit: one batched checker call
`{"items":[{"id","facts":[{"idx","text"}],"stem","model_answer","answer"}]}` → `{"grades":[{"id","verdict":"correct|partial|incorrect","confidence":0-100,"fact_idxs":[211],"reason"}]}`
(`generation_log` gate `grade_short`). `fact_idxs` ⊆ the question's facts. Confidence < 70, or no verdict after one
retry → `deferred`; the attempt is `pending_review` until an educator grades it. Score: correct = 1, partial and incorrect = 0;
deferred answers count only once graded. Mastery, FSRS and coverage update when a grade is final.
`AttemptResult` adds `"grading_status"` and `"pending_review":1`; a short result item has `"qtype":"short"`, `"answer_text"`,
`"model_answer"`, `"grade":{"verdict","confidence","reason","deferred","by":"checker|educator"}`, and `chosen`/`correct_index` null.

Details (R06): `num_short` ≤ `num_questions` (else 422). The `num_short` short targets are spread evenly over the first
N targets; spares stay MCQ. A generator item for a short target carries `"qtype":"short"` (MCQ items stay unmarked).
`model_answer` ≤ 60 words; `fact_idxs` follow the MCQ rules. Gate 3s is stored as
`gate_results.gate3 = {"passed","verdict":"ANSWERABLE|AMBIGUOUS","reason"}` and logged as `gate3`; a short item that
fails Gate 1 or 3s always joins the one batched regeneration (even when the MCQ spares would already fill N).
`dependence_score` null and `flagged_general` false for short. Attempt answers are strict per position (`true` and `"1"`
are not MCQ answers → 422). An empty or null short answer is `incorrect` (confidence 100, "No answer given") with no
LLM call. A grade is also deferred when its `fact_idxs` are empty or not ⊆ the question's facts, or when the checker
call fails (daily limit included): the submit never fails on grading. Hook grades: correct → `correct`, partial →
`partial`, incorrect → `wrong` (mastery uses `qtype` `short`, guess 0.05). A short result's `grade` adds
`"fact_idxs"` (CLAUDE.md rule 1); while pending, `grade.verdict` and `grade.by` are null and `correct` is false; after
an educator grades it, `by` is `educator` and `deferred` stays true. `generation_log` gets one `grade_short` row per graded
answer (candidate_id null, passed = not deferred). `MetricsOut` adds `short_questions` (accepted) and
`deferred_grades` (answer_grades ever deferred); `avg_dependence` covers MCQs only. Internal
`app.learn.shortgrade.apply_educator_grade(db, grade_id, verdict, educator)` finalizes one deferred grade (R08 adds
the endpoint and role check), runs the hook, rescores the attempt, and sets `grading_status` final when none are pending.

### 9.8 R07 — `SmartQuizCredentials.sol` (second contract; the registry is unchanged)
```solidity
constructor(address initialOwner, address registry)    // Ownable(owner = issuer), ERC721("SmartQuiz Concept Badge","SQB"), EIP712("SmartQuizCredentials","1")
function addEducator(address e) external onlyOwner;    function removeEducator(address e) external onlyOwner;   function isEducator(address) view returns (bool)
function anchorResults(bytes32 batchId, bytes32 root, uint32 count) external onlyOwner;       // event ResultsAnchored; reverts if batch exists
function verifyResult(bytes32 batchId, bytes32 leaf, bytes32[] calldata proof) external view returns (bool);
function getBatch(bytes32 batchId) external view returns (bytes32 root, uint32 count, uint64 anchoredAt);
function mintBadge(address to, bytes32 docId, bytes32 conceptHash, bytes32 evidenceHash) external onlyOwner returns (uint256 tokenId); // emits Locked(tokenId)
function locked(uint256 tokenId) external view returns (bool);                                 // ERC-5192: always true; interface id 0xb45a3c0e
function getBadge(uint256 tokenId) external view returns (bytes32 docId, bytes32 conceptHash, bytes32 evidenceHash, uint64 issuedAt, bool revoked);
function revokeBadge(uint256 tokenId, bytes32 reasonHash, bytes calldata educatorSig) external onlyOwner;   // EIP-712 RevokeBadge(uint256 tokenId,bytes32 reasonHash)
function coSignDocument(bytes32 docId, bytes32 factRoot, bytes calldata educatorSig) external onlyOwner;    // EIP-712 CoSign(bytes32 docId,bytes32 factRoot); factRoot must equal the registry's
function getCoSign(bytes32 docId) external view returns (address educator, uint64 at);
function revokeDocument(bytes32 docId, bytes32 reasonHash, bytes calldata educatorSig) external onlyOwner;  // EIP-712 RevokeDocument(bytes32 docId,bytes32 reasonHash)
function isDocumentRevoked(bytes32 docId) external view returns (bool);
```
- Every transfer reverts (soulbound); minting is the only `_update` with `from == 0`. Revoked badges are kept and marked, not burned.
- Signatures are recovered with OpenZeppelin `ECDSA` over the EIP-712 digest and must come from an educator; the issuer
  submits the tx and pays gas, so the educator wallet needs no POL. A bad signer reverts `NotEducator`.
- `tokenURI` is a `data:application/json;base64` with a name and the hex hashes only, no text.
- `deploy-credentials.ts`: owner = issuer, registry = REGISTRY_ADDRESS, `addEducator(address of EDUCATOR_PRIVATE_KEY)`,
  writes CREDENTIALS_ADDRESS to `.env` only for `--network amoy` (same rules as section 6).

**Details (R07, as built):**
- Errors take arguments: `NotEducator(address signer)`, `BatchExists(bytes32)`, `UnknownBatch(bytes32)`, `Soulbound()`,
  `RootMismatch(bytes32 registryRoot, bytes32 given)`, `AlreadyRevoked()` (badge or document), `UnknownToken(uint256)`.
- `verifyResult` reverts `UnknownBatch` for a batch that was never anchored; `getBatch` returns zeros for it.
- `locked`, `getBadge` and `tokenURI` revert `UnknownToken`. Token ids start at 1. `approve` and `setApprovalForAll`
  revert `Soulbound` too (no approval could ever be used).
- `coSignDocument` reverts `RootMismatch` also for an unregistered document (registry root 0). A document may be co-signed
  again (the latest co-sign is kept); `revokeDocument` does not require the document to be registered.
- Events: `EducatorAdded`, `EducatorRemoved`, `ResultsAnchored(batchId, root, count)`, `BadgeMinted(tokenId, to, docId,
  conceptHash, evidenceHash)`, `Locked(tokenId)`, `BadgeRevoked(tokenId, reasonHash, educator)`,
  `DocumentCoSigned(docId, factRoot, educator)`, `DocumentRevoked(docId, reasonHash, educator)`.
- `domainSeparator()` view for off-chain signers. `tokenURI` JSON keys: `name` ("SmartQuiz Concept Badge #<id>"),
  `doc_id`, `concept_hash`, `evidence_hash` (0x hex) and `revoked` (bool).
- Compiled with `evmVersion: "cancun"` (OpenZeppelin 5.6 `Strings` uses `mcopy`); Amoy supports Cancun.
- Python side: `app/chain/credentials.py` (attempt_hash, batch_chain_id, concept_hash, evidence_hash, reason_hash,
  EIP-712 `sign` / `recover`) and `merkle.result_leaf`; ABI in `app/chain/abi/SmartQuizCredentials.json`.

### 9.9 R08 — Credentials API
DB: `users.role` (`learner`/`educator`, default learner; set by `api/scripts/make_educator.py <email>`),
`users.wallet_address` null; `attempts.attempt_hash`, `attempts.attempt_salt`, `attempts.batch_id` null;
tables `result_batches` (id uuid, batch_id hex, root, count, anchor_tx, created_at), `badges` (id uuid, user_id,
document_id, concept, token_id null, holder_address, custodial bool, concept_hash, evidence_hash, mint_tx, revoked bool,
revoke_tx, revoke_reason, created_at), `cosignatures` (document_id pk, educator_id, educator_address, signature,
cosign_tx, created_at); `documents.revoked bool`, `documents.revoke_tx`, `documents.revoke_reason`.

Hashes (lowercase hex with 0x):
- attempt_hash = keccak256(canonical JSON, section 8 rules, of `{"quiz_id","answers","score","total","grades":[verdict|null per position],"salt"}`); computed when grading is final.
- result leaf = keccak256(bytes.concat(keccak256(abi.encode(bytes32 attempt_hash)))); tree as section 8, leaves in
  batch order (attempts by created_at); batch_id on chain = keccak256(utf-8 batch UUID).
- concept_hash = keccak256(utf-8(document UUID + "|" + concept)); evidence_hash = keccak256(concatenated bytes of the
  sorted attempt hashes that tested the concept); doc_id as section 8.
- Custodial address: the address of private key keccak256(utf-8(CUSTODY_SECRET + "|" + user UUID)). The key is never stored or used to sign.
  Custodial mints are refused (503) while `CUSTODY_SECRET` is empty; it must never change once a custodial badge exists.
Only hashes and addresses go on chain (CLAUDE.md rule 6).

```
GET  /auth/me                         -> adds "role", "wallet_address"
PUT  /auth/me/wallet {"wallet_address":"0x…|null"}  -> user   (checksummed; 422 if invalid)
POST /badges {document_id, concept}   -> BadgeOut  (409 unless mastered; anchors this user's unanchored final attempts first if needed)
GET  /badges                          -> [BadgeOut]
BadgeOut = {"id":"uuid","document_id":"uuid","concept":"…","token_id":7,"holder_address":"0x…","custodial":false,
  "concept_hash":"0x…","evidence_hash":"0x…","mint_tx":"0x…","explorer_url":"…|null","revoked":false,"chain_status":"confirmed","created_at":"iso"}

EDUCATOR ONLY (403 otherwise):
POST /educator/anchor                        -> {"batch_id","root","count","anchor_tx","explorer_url","chain_status"}  (409 if nothing to anchor)
GET  /educator/grading                       -> [{"grade_id","attempt_id","question_id","stem","model_answer","answer_text","checker":{"verdict","confidence","reason"},"facts":[…]}]
POST /educator/grading/{grade_id} {"verdict":"correct|partial|incorrect"}  -> {"grade_id","attempt_id","grading_status"}
GET  /educator/documents                     -> [DocumentOut + {"cosign":…|null,"revoked":bool}]
POST /educator/documents/{id}/cosign         -> {"educator_address","signature","cosign_tx","explorer_url","chain_status"}
POST /educator/documents/{id}/revoke {"reason"}   -> DocumentOut   (reason kept off chain; keccak256(reason) on chain)
POST /educator/badges/{id}/revoke {"reason"}      -> BadgeOut

PUBLIC:
GET /verify/attempt/{attempt_id} -> {"attempt_id","quiz_id","score","total","attempt_hash","recomputed_hash","leaf","proof":[],
  "batch_id","onchain_root","match":true,"verified_on_chain":true,"anchor_tx","explorer_url","chain_status"}   (409 until anchored)
GET /verify/badge/{token_id}     -> {"token_id","holder_address","document_id","concept","concept_hash","evidence_hash",
  "evidence_attempts":["uuid"],"onchain":{"concept_hash","evidence_hash","issued_at","revoked"}|null,"match":true,"revoked":false,"chain_status","explorer_url"}
VerifyQuestionOut adds "cosign":{"educator_address","at","cosign_tx"}|null and "document_revoked":bool|null.
```
`chain_status` / null rules as section 2. Learner answers and answer keys are never returned by `/verify/*`.

**Details (R08, as built):**
- Extra column `badges.evidence_attempt_ids uuid[]` (the attempts behind `evidence_hash`, in created_at order), so
  `/verify/badge` can list and recompute the evidence later. `attempts.attempt_salt` = 16 random bytes, 32 hex chars.
- `grades` in attempt_hash: one entry per position, the final verdict of a short answer, null for an MCQ.
  Attempts that were final before R08 get their hash when first anchored.
- Batches: `POST /educator/anchor` takes every final, unanchored attempt (all users); `POST /badges` anchors this
  user's. Leaves in (created_at, id) order. The anchor tx is sent first; on any failure nothing is marked anchored
  (503), so a retry builds a new batch. The anchor batch is kept even if the following mint fails.
- A badge exists only on chain: `POST /badges` returns 503 when the chain or CREDENTIALS_ADDRESS is unavailable, even
  with `CHAIN_OPTIONAL=true`. Order of checks: 404 document / concept, 409 document revoked, the live (unrevoked)
  badge for the concept is returned without a new mint, 409 not mastered, 503 custodial without CUSTODY_SECRET,
  then anchor + mint. Evidence = the user's final attempts on the document with a question whose target fact has the
  concept. A revoked badge does not block a new claim. `MasteryOut.badge_id` = the live badge.
- `PUT /auth/me/wallet`: `0x` + 40 hex; a mixed-case address must carry a valid EIP-55 checksum; the zero address is
  refused; stored checksummed. `null` clears it. Signup / login `user` also carry `role` and `wallet_address`.
- Educator actions: chain reverts `RootMismatch` / `AlreadyRevoked` / `BatchExists` / `UnknownToken` → 409, any other
  chain failure → 503. Co-sign: 409 if the document is revoked or not registered. Revoke document / badge: 409 if
  already revoked; `reason` 1–500 chars. `POST /educator/grading/{id}`: 404 unknown grade, 409 not deferred or already
  graded, 422 bad verdict. The educator wallet is the one server-held EDUCATOR_PRIVATE_KEY; `cosignatures.educator_id`
  records which educator user asked. `GET /educator/documents` lists every ready document (all users), cosign from
  the database. `POST /educator/documents/{id}/revoke` returns the `/educator/documents` item shape (DocumentOut +
  cosign + revoked).
- `/verify/attempt`: 409 until the attempt is in a batch. `match` = recomputed hash equals the stored one AND
  `verifyResult` of the recomputed leaf is true; a batch missing on chain gives `verified_on_chain` / `match` false.
- `/verify/badge`: `match` = evidence hash recomputes from the evidence attempts, concept hash recomputes, and the
  on-chain doc id, concept hash, evidence hash and `ownerOf` all equal ours. `revoked` comes from the chain when it is
  readable, else from the database. Unknown token → 404.
- `VerifyQuestionOut.cosign.at` is unix seconds from the chain; `cosign` and `document_revoked` are read only when the
  registry read succeeded and CREDENTIALS_ADDRESS is set (otherwise null).

**Added in R10 (read-only, educator only, for the educator page):**
```
GET /educator/results -> {"unanchored":n,"pending_grading":n,"batches":[{"batch_id","root","count","anchor_tx","explorer_url","created_at"}]}
                         (unanchored = final attempts in no batch; pending_grading = attempts still waiting for a grade; batches newest first)
GET /educator/badges  -> [BadgeOut + {"learner_name"}]   (every minted badge, all users, newest first; the name stays off chain)
```

### 9.10 R09–R10 — Web pages
- `/documents/[id]/mastery`: summary tiles, concept list by status with sections and Source chips, "Revision notes"
  (generate + view, every sentence with fact chips), "Claim badge" on mastered concepts.
- `/documents/[id]/review`: due now / next due, "Start review quiz".
- `/quiz/[id]`: short-answer textarea; results show each wrong choice's misconception with its source, and short-answer
  grades (verdict, confidence, "waiting for educator" when deferred).
- `/profile`: wallet address form (custodial notice when empty), my badges with explorer and Verify links.
- `/educator` (role guard): tabs Documents (co-sign, revoke), Grading queue, Results (Anchor now), Badges (revoke).
- `/verify`: tabs Question, Quiz, Result (attempt ID), Badge (token ID); revoked and co-signed states visible.
- Header shows Profile always and Educator for educators. Every chain view keeps the "chain offline" badge.

### 9.11 Environment (new)
`CREDENTIALS_ADDRESS` (filled by the Amoy deploy), `EDUCATOR_PRIVATE_KEY` (testnet-only educator wallet, signs only),
`CUSTODY_SECRET` (long random string; changing it changes every custodial address).

### 9.12 Redesign additions (2026-12-01, read-only, owner only)
```
GET /attempts?limit=50        -> [AttemptSummaryOut]   (newest first; limit 1–200)
GET /documents/{id}/source    -> the original upload (application/pdf or text/plain), 404 if not stored
```
```json
AttemptSummaryOut = {"attempt_id":"uuid","quiz_id":"uuid","document_id":"uuid","filename":"sample.pdf",
  "mode":"practice|review","score":7,"total":10,"time_taken_sec":134,"grading_status":"final|pending_review",
  "anchored":false,"created_at":"iso"}
```
- Uploads are kept in `api/.uploads/<file_sha256><.pdf|.txt>` (git-ignored, never sent to an LLM or the chain). Files
  uploaded before this change have no copy: `/source` answers 404 until the same file is uploaded again (the upload
  returns the existing document and stores the copy; nothing is re-ingested).
- The web uses `/attempts` for the dashboard (recent activity, consistency by day) and `/source` to open the PDF at a
  fact's page (`#page=N`).
