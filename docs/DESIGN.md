# SmartQuiz design: "The Proceedings" (2026-12-01)

SmartQuiz is set as a **scholarly journal of the learner's own notes**. A document is a *volume*, a fact a numbered
paragraph, a quiz an *examination* (a "paper"), a quiz result a *report*, a check on chain a *record*, a badge a
*certificate*. The design language comes from journals and Swiss print — running heads, margins, footnotes, folios,
hairline rules — not from app dashboards. Research notes: `docs/DESIGN-RESEARCH.md`.

## What it replaced, and why
The first redesign was a generic SaaS dashboard: one rounded white card for every block, a 240px icon sidebar with a
grey pill, a four-KPI strip under "Good morning", pill buttons in stock blue, tinted status pills, the same
header → card → list template on every page, decorative icons and small grey hint text. All of that is gone.

## Identity
- **Mark:** a vermilion section sign § and "SmartQuiz" in Newsreader. Recognisable without the logo: paper, ink, § and
  one vermilion.
- **Palette** (`web/app/globals.css`, roles only): paper `#f2ede3`, sheet `#f8f5ee`, ink `#17150f`, graphite, ash,
  hairline rule `#cfc7b6`; **vermilion `#c43a1a`** (the proofreader's pencil: the main action, attention, the reader's
  marks); seal green (verified, correct); amber (offline, waiting). The verification record is the only dark block.
  Night edition: the same roles printed in paper-coloured ink on near-black.
- **Mastery is ink density**, not traffic lights: untested is bare paper, learning deepens with the probability,
  mastered is full ink; only *weak* takes vermilion.

## Type
| Face | Job |
|---|---|
| Newsreader (optical sizes 6–72) | Every headline (40–200px), chapter numerals, facts and question stems (20–42px), standfirsts, figures |
| Schibsted Grotesk | Interface: navigation, labels, buttons, captions, tables |
| IBM Plex Mono | The record only: fact numbers, hashes, IDs, timestamps, the verification terminal |

Margin labels are measured small capitals (11.5px, +0.08em) and appear only in margins and table heads.

## Structure, not boxes
- **No sidebar, no cards.** A 56px running head (wordmark, catalogue path "Library / sample.pdf / Mastery", text
  navigation, account initial) and, inside a volume, a contents line (Textbook · Mastery · Review · Ask · Metrics) with
  a vermilion underline. Content sits on the paper, divided by 1px hairlines and a heavy-over-light *double rule* where a
  section opens. Frames exist only for things that are documents (certificates, double-ruled) or float (dialogs).
- **A margin column** carries labels, numbers, pages, dates; text runs at a reading measure (≈ 40rem).
- **Buttons** are square: ink (default), vermilion (the one action that matters on a page), ruled outline, or a text
  link with an arrow.

## Each page has its own composition
| Page | Composition |
|---|---|
| Index | Front page: dateline masthead, a headline written from the data, statistics in a sentence, practice ticks, three ruled newspaper columns, a ledger of examinations, volumes as a table of contents with leader dots |
| Library | A catalogue: numbered entries in ruled columns, an upload slot |
| Textbook | Title page with imprint, contents with leader dots, a sticky reading bar (current chapter + search), chapter openers with large vermilion numerals, numbered paragraphs with numbers in the margin, **Tufte sidenotes** for a selected fact, the original PDF page in a side sheet |
| Examination | A printed paper covering the app: question number at 160px in the margin, the stem in the serif, lettered options with a hand-drawn vermilion ring, tick-mark progress, mono clock, ruled lines for short answers |
| Report | Giant score, a results table, each question as a case with margin notes on every wrong option and footnoted evidence |
| Inquiry | A transcript (Q./A.), answers in prose with superscript note numbers, a sources column of footnotes, "No entry in your material. See …" |
| Mastery | An atlas: every concept as a square grouped by section, shaded by ink density; a detail note; a register table; revision notes as an essay |
| Review | The due count as a numeral, the Bloom ladder as a drawn staircase, a ledger of past reviews |
| Metrics | A methods appendix: numbered tables with captions |
| Credentials | Double-ruled certificates; revoked ones struck through with a vermilion stamp |
| Educator | "The register": ruled tables, a marking sheet (answer · marking scheme · checker's view), an anchoring ledger |
| Verify | A technical record: a command line, `[1/3] … PASS` lines with leader dots, the verdict stamped in serif |

## Motion (emil-design-eng)
Tokens: `--ease-out` `cubic-bezier(.23,1,.32,1)`, `--ease-drawer` `cubic-bezier(.32,.72,0,1)`.
- Headlines set word by word (28ms apart, 620ms); standfirsts rise after them.
- Figures count up once (700ms, cubic ease-out); practice ticks and Bloom steps grow from their baseline; the atlas
  fills section by section.
- Questions turn like pages (24px slide + fade, 340ms, in the direction of travel); the chosen option's ring draws itself.
- Sidenotes slide in from the text (280ms); disclosures grow with grid rows; sheets slide from their edge.
- Tabs and the volume line move a vermilion underline (scaleX); links draw their underline on hover.
- Page changes: content rises 10px (fill-mode backwards, so no transform lingers to trap fixed overlays; overlays use a
  portal). Only transform and opacity animate (plus grid rows for disclosures). Reduced motion removes travel and loops.

## States
Loading keeps the shape of text (breathing grey lines). Empty states are a ruled band with an italic sentence and the
next step. Errors are a vermilion rule with `ERR`. Chain offline is amber, never red; a missing value is "—".
