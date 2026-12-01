# SmartQuiz — Summary of work (final, Review 2)

As of 2026-11-27. A short overview of everything built. Detail lives in `docs/STATUS.md` (log), `docs/SPEC.md`
(shapes) and `docs/PLAN.md` (scope). This file summarises them and adds no new decisions.

## The idea in one line
SmartQuiz turns an uploaded PDF or text file into a closed-book textbook of numbered facts, then generates cited
quizzes from it. **Proof of Grounding:** anyone can verify that a question came from a specific fact of a specific
document, passed verification gates, and was committed on chain before the attempt. Review 2 adds learning
(mastery, revision, spaced review, short answers) and credentials (anchored results, soulbound concept badges,
educator co-signing and revocation), all verifiable on the public Verify page.

## Research basis (`docs/RESEARCH.md`)
| Our feature | Built from | What is new |
| --- | --- | --- |
| Textbook Mode (section → concept → atomic fact) | HALOGEN, RAPTOR, K12-KGraph | Each fact has an exact quote, page and offsets in the source, and a hash |
| Independent verification gates | Hallucination-free MCQ gen (2601.14280), CaLM, MCQGen | Checker is a different model family from the generator; every gate result is logged |
| Distractor falsity gate + misconceptions | MCQ distractor studies | Each wrong option cites the facts that make it false and names the misconception |
| Document Dependence Score | Our own | Blind test: can the question be answered without the notes? |
| No repeats by design | KAQG, KT4EQG, dedup studies | Coverage ledger picks unused facts first; fingerprint + cosine 0.85 as backup |
| Bloom's ladder, BKT mastery, FSRS review | Bloom, Corbett & Anderson BKT, FSRS | Every level, mastery update and review card is tied to a cited fact |
| Closed-book chat that abstains | Corrective RAG | Calibrated threshold, "not covered" + 2 nearest sections |
| Proof of Grounding + credentials on chain | Gap in blockchain-exam work | Fact root, quiz hash before the attempt, Merkle-anchored results, ERC-5192 badges, EIP-712 co-sign and revocation |

## What is built
| Step | What it delivered |
| --- | --- |
| Review 1 (P00–P11) | Monorepo, auth, ingestion with `gate0_fact`, registry contract on Amoy, chain service, quiz generation with Gates 1/3/4, commit before attempt, attempts + coverage, closed-book chat, public verify API, web screens, seed + end-to-end test |
| R00 cleanup | Code and security review fixes, `GET /attempts/{id}`, pinned packages, section headings shown to `gate0_fact`, issuer = registry owner |
| R01 Gate 2 | Distractor falsity gate, distractor facts + misconceptions, quiz hash v2 (v1 quizzes still verify) |
| R02 Bloom | Four-level ladder, retests climb or drop a level, Bloom label checked in Gate 1 |
| R03 mastery | BKT per user + concept, gap report (weak, learning, untested, mastered) |
| R04 revision | Revision notes for the weakest concepts, every sentence cited and checked by Gate 1 |
| R05 FSRS | Review card per fact, review quiz of due facts only |
| R06 short answers | Short-answer questions graded by the checker from the cited facts; confidence < 70 goes to an educator |
| R07 credentials contract | `SmartQuizCredentials.sol`: result batches, soulbound badges (ERC-5192), EIP-712 co-sign and revocation; Amoy `0xe1B32EAfa2673E775bcdFB67F4816aF90DA40f4E` |
| R08 credentials API | Roles, wallet, anchoring, badges (wallet or custodial), co-sign, revocation, `/verify/attempt`, `/verify/badge` |
| R09–R10 web | Mastery, revision, review, short answers, misconceptions; profile + badges, educator page, Verify Result and Badge tabs |
| R11 final | Fresh Fedora database, two rehearsals of all 12 demo steps on Amoy (13 of 13 checks each), Review 2 end-to-end test, new seed, 3 fixes |

## Results on our chapter (`samples/sample.pdf`, real Groq models, Polygon Amoy, fresh DB 2026-11-27)
| Measure | Review 1 (2026-11-04) | Final (2026-11-27) |
| --- | --- | --- |
| Sections / facts kept | 50 / 482 | 50 / **548** |
| Source text covered by fact quotes | 74.1% | **81.3%** |
| Facts rejected by `gate0_fact` | 100 (17%) | **34 (6%)**; section headings now shown to the checker |
| Gate rejections (chapter, 94 candidates → 55 accepted) | Gate 1 and Gate 3 only | Gate 1: 2 · **Gate 2: 7** · Gate 3: 1 · generator format errors: 18 |
| Average document dependence (MCQs) | 0.19–0.20 (0.33 over all Review 1 quizzes on Fedora) | **0.26** over 45 MCQs, per quiz 0.20–0.43 (v1 quizzes in the dev DB 0.35, v2 0.26) |
| Repeated target facts between practice quizzes | 0 | **0** |
| Chat threshold | 0.69, 0 of 20 misplaced | in-scope 0.75–0.89, out-of-scope 0.40–0.69; at 0.69, 1 of 20 is misplaced (0.72 would give 0) |
| Same-family checker fallback used | No | **No** (0 same-family gate calls) |
| Bloom levels accepted | — | remember 30, understand 25, apply 0, analyze 0; 15 mismatches flagged by Gate 1 |
| Short answers graded / deferred to an educator | — | 10 / 0 (the checker was confident on all, even half-right answers) |
| Quiz generation (10 questions incl. 2 short) | ~48 s | 117–168 s (TPM throttle of the free tier); review quiz 70–158 s; 4-question quiz 27–81 s |
| Ingestion | 30 s cached, ~3.5 min cold | ~12 min cold (first run of the new `gate0_fact` prompt), 7 s cached |
| LLM requests per 10-question quiz | ~3 + 3 | ~1–2 generator + ~10–15 checker (gates, regeneration, grading) |
| Rehearsals (API time, steps 1–12) | 206 s, 253 s (6 steps) | **256 s, 321 s**, 13 of 13 checks each |
| POL spent (seed + 2 rehearsals, 19 tx) | ~0.003 per tx | **0.1153 POL**: register 0.0048, commit 0.0065, co-sign 0.0051, anchor 0.0048, mint 0.0103, revoke 0.0034 |
| Tests | pytest 204, Hardhat 13 | **pytest 375** (with a local Hardhat node), Hardhat 46, web build + lint clean |

## Final cut list
| # | Item | State |
| --- | --- | --- |
| 1 | R00 cleanup + Gate 2 distractor gate | Done |
| 2 | Mastery + gap report | Done |
| 3 | Result anchoring + concept badge (wallet or custodial) | Done (MetaMask address and custodial both minted on Amoy) |
| 4 | Bloom's ladder | Done; accepted questions reach "understand" only (no retest climbed further in the demo), and the checker labels most items "remember" |
| 5 | Revision notes | Done |
| 6 | FSRS review mode | Done |
| 7 | Open-ended grading with deferral | Done; live deferral not seen (0 of 10), covered by tests |
| 8 | Educator co-signing | Done |
| 9 | Revocation | Done (badges and documents); a revoked document still allows new quizzes |
| 10 | ZK proof of passing | Not done (stretch; report only) |

## Key references
| Item | Value |
| --- | --- |
| Registry (Amoy, chain 80002) | `0x4093F5F19Eacf69Fc8144A1d39A3f6838D4dc518` |
| Credentials (Amoy) | `0xe1B32EAfa2673E775bcdFB67F4816aF90DA40f4E`; educator wallet `0x6C25595bbcdE46DF391bE795fA6D558Eb7bF8B57` |
| Issuer wallet | `0x6fa045726eF3F0d84eb100e159517930C249b665`, 0.576 POL after R11 |
| Final database | `smartquiz_final` (Fedora). Learner `demo@example.com`, educator `educator@example.com` |
| Chapter (final DB) | `1722ec4e-30b7-47ba-9700-b07615bf33f5`, root `0xe09b13e9f1c6c44e1b08506dff1f3eb805a2a4b6c4163cb7a68da1bcc3fcf586`, [registration](https://amoy.polygonscan.com/tx/0x57b1de93bbaa568a5f2794371f27fe89ee83c6f18e942e17f6aa28aca72478d9), [co-sign](https://amoy.polygonscan.com/tx/0x481a1786ea52933534dd24e88948e7637b928142bf276ca699ccf3ab5f7f8934) |
| Mastery excerpt (final DB) | `f99a3133-1626-45e9-b2a5-85536f362f2d` (`samples/mastery_excerpt.txt`, 10 facts) |
| Stage quiz 1 | re-run `seed_demo.py` before the demo; it prints the current unstarted quiz |

## Open issues
- **Dependence is still low** (0.26 average): the blind checker knows general cyber security. The lever now is choosing target facts with case-specific detail, not distractors (team decision, changes SPEC 4).
- **Mastery on the full chapter takes many quizzes** (548 facts in ~450 concepts, a fact is retested only after the unused ones run out), so the badge demo uses a one-section excerpt of the chapter.
- **No live deferral:** the Qwen checker was confident on every short answer, so the educator grading queue may be empty on stage.
- **Generator format errors** (18 of 94 candidates, e.g. empty model answer, too many context facts) cost regeneration calls; quizzes still reach 10 accepted.
- **Free-tier speed:** the 8,000 TPM checker limit makes a cold ingestion about 12 minutes and a quiz about 2 minutes.
- **Single vendor:** both models run on Groq, so a Groq outage stops both roles.
- One server-held educator wallet signs for every educator; Next.js 16.4.4 shows a security advisory on build (upgrade is a team decision).
