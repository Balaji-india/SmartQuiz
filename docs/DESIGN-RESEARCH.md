# SmartQuiz redesign — reference research (2026-12-01)

Visited in Chrome on 2026-12-01. Principles only; nothing is copied. "Not accessible" means we saw only what is public.

| Reference | What we actually saw | Principle we take for SmartQuiz |
|---|---|---|
| **Linear** (linear.app) | Marketing page with a live app frame: sidebar on the same ground as the canvas, sentence-case grey group labels ("Workspace", "Favorites"), active item a neutral grey pill, activity feed of one-line events with grey `· 2 min ago`, inline `code` chips. Two-tone statement headlines (ink sentence, then a grey continuation). Feature columns split by 1px verticals. The app itself needs a login (not inspected). | Sidebar that recedes; grey pill for the active route; event rows with grey meta; the two-tone sentence for page intros. |
| **Readwise Reader** (readwise.io/read) | Serif body text in the product shots, highlights as a tinted band behind the words with a note marker, the Daily Review card ("2 of 13", one passage, round actions). `read.readwise.io` showed only an empty login screen: not inspected. | Textbook in a reading serif at a 66-character measure; a cited fact gets a tinted band, not a box; review shows one item at a time with "n of N". |
| **Brilliant** (brilliant.org) | Warm off-white ground alternating with white bands, a serif headline, answers as tiles, feedback in pale tints, progress bars per day; content fades in as it enters. Lessons need an account. | Quiz options as large tiles with a quiet selected state; feedback after submit in pale tints with the reason, never a red slab. |
| **Vercel** (vercel.com, /dashboard) | The dashboard opened in the user's logged-in browser (only the layout was studied; no account data recorded): labelled sidebar with a `Find  F` shortcut box, usage as `20K / 1M` right-aligned beside a small ring, previews as rows with a status dot and short monospace hash chips, 1px bordered flat cards. | Chain data as short monospace chips with a status dot; numbers right-aligned in tabular figures; flat panels with a 1px edge. |
| **Notion** (notion.com) | Tight negative tracking on large sans headlines, black pill buttons, database rows with pale tinted property chips, skeleton shimmer while loading. | Pale tinted status chips; skeletons that keep the shape of what loads. |
| **Studio Size** (studiosize.com) | "This site has been temporarily disabled" — not inspected. | — |
| **LoveFrom** (lovefrom.com) | A single serif wordmark and one drawing on #fafafa, revealed after a slow fade; nothing else on the first screen. | Restraint: one serif moment per screen (the greeting / the document title), everything else quiet. |
| **Editorial New** (editorialnew.com) | A printed page as the hero, tilting in 3D on scroll; narrow serif at display size over small stats ("8 styles · 455 glyphs"); words in the body boxed with a hairline like annotations; a vertical "Table of contents" rail. | Citations as hairline-boxed inline markers in running text; small stats under a large serif title; a contents rail beside the reading column. |
| **Eszter Bial** (eszterbial.com) | Warm stone ground, visible column grid, condensed caps with a serif word, a small light/dark switch bottom-left, a side tab that slides out on hover. | A warm stone tint for the ground; a theme switch as a small control in the shell. |
| **Uncommon** (uncommon.studio) | Full-width navigation rows with arrows that open into a ruled four-column panel; transitions are quick slides, no bounce. | Expanding rows (evidence, proofs) open in place with a short height+opacity transition. |
| **Apple** (apple.com, /macbook-air) | Sticky local nav with an underline under the current tab; a paragraph that brightens from grey to ink as it scrolls in; bold lead sentence + grey continuation captions; swatch rings for the selected option. | Underline tabs for Verify and Educator; bold lead + grey continuation in explanations; a ring for the selected answer. |

## What we take, in one line each
1. **Evidence is the ornament.** The only decorative device is the citation itself: `F214` markers, page numbers, hashes. (Editorial New, Readwise)
2. **Reading first.** Facts and answers read in a serif at a comfortable measure; the chrome is a quiet sans. (Readwise, LoveFrom)
3. **Chrome recedes, data carries colour.** One accent on the main action and the main data; status in pale tints. (Linear, Vercel)
4. **Proof made legible.** Hashes are short monospace chips with copy; every chain claim shows a plain-language verdict first and the cryptography under it. (Vercel)
5. **Quiet motion.** Short fades and rises, height transitions for disclosures, nothing that loops; reduced motion respected. (Uncommon, Apple)
