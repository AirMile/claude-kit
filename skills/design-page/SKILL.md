---
name: design-page
description: Design and build one website page from its approved page file (docs/pages/<slug>.md) and the project's design tokens, without a Figma frame - a layout proposal per section first, then the build in the project's stack, checked in the browser. Use when the user wants a page designed or built from its approved text, and with /design-page <slug>. Not for a Figma frame (/convert), the tokens (/theme), what the page says (/site) or small edits to a page that exists.
argument-hint: "<slug>"
---

# Design page

The words are decided (`/site`), the values are decided (`/theme`). This skill decides the
layout: which composition carries each section, in which order of weight, and builds it. One
page per run, **mobile first**: decided at 390, widened at 768 and from 1024, never squeezed
from the wide one. These are guidelines: the user may go another way.

## 0. Route

- Not a kit project (no `AGENTS.md`) → stop: `/setup` first.
- A Figma frame exists for this page (given, or the page file's `Design:`) → stop: `/convert`.
- The page: the argument, or the page the request names; none → ask which.
- No page file → stop: `/site page <slug>` first; a shared layout part (header, footer) needs
  none: design it from its component and the site config, name any new words in the proposal,
  skip the page-file and Search steps. `brief` or `text` → say once that approved
  text comes first and offer `/site page <slug>`; the user goes on anyway → design from what
  the file holds, never write text it lacks.
- `built` or `live` → a redesign: the text is where `Live in:` points. Screenshot the route
  first at 390 and 1440 (dev server: step 4's rule); the proposal lists only what changes. The
  user finds the page too plain → one section at a time through step 2's variants, each placed
  before the next; still at most two moments, and step 4 runs once on the whole page at the end.
- No design tokens (`@theme`, `tailwind.config.*`, `:root` variables, a theme file) →
  AskUserQuestion: Run `/theme` first (Recommended) / Derive a minimal set in step 3 (colors,
  fonts, spacing, radii as CSS variables in the global stylesheet; say so).

## 1. Read

- The page file: goal, visitor, primary action, the sections with what each `shows`, `## Search`
  and the text.
- The project's `AGENTS.md` (its "add a section" recipe) and the one next to its section
  components.
- What exists: the section components and CMS blocks with their variants (glob and grep, don't
  guess), the shared Section wrapper, header and footer. A page is already built → screenshot it
  at 390 and 1440: that is the look this page continues. The other page files and built pages:
  which blocks and visuals they already show (a price card, mockups, the same case).
- `payload` in `package.json` → read `${CLAUDE_PLUGIN_ROOT}/skills/convert/references/payload.md`
  now; its lines about a frame's values don't apply.
- Assets: per `shows:`, is the file there? List what is missing before the proposal. Proof is
  never replaced by a stock or generated image.

## 2. Propose

Read `${CLAUDE_SKILL_DIR}/references/craft.md`. Nothing is written yet. Show, in the chat:

- **Lead**: the one thing the first screen shows at 390, taken from this subject (its place,
  product, work), and where the primary action sits.
- **Sections**, one row each in reading order: `section · job (the question it answers) ·
shows · component (reuse <name> | variant of <name> | new) · 390 · 768 · ≥1024`, the
  composition written per width, 390 first. 390 and 768 follow
  `${CLAUDE_PLUGIN_ROOT}/skills/convert/references/responsive.md`, ≥1024 craft.md § Composition.
- **Moments**: the one or two sections that carry the page, each with what the visitor sees
  and does there at 390 (touch, no hover), then what a wider screen adds (craft.md § Moments).
  The other sections get care in the detail, not an effect. No section's content has such a
  shape → say so; never force one.
- **Rhythm**: per section its background role and density, so the alternation is visible.
- **Cost**: how many components or blocks are new; on Payload the CMS table from
  `payload.md` and how many schema migrations. Header or footer missing → named here.
- **Deviations** from a craft.md default, each with its reason from the brief; any text the
  layout sends back to the page file (a heading that does not fit); and any block or visual
  another page already shows, with a proposal (a link there, or a different visual). A `see:`
  section stays a sentence with a link, never that page's block.

Before showing it, hold the proposal against craft.md, fix what fails and say in one line what
changed. Ask: Accept / Revise. Revise → rework the named sections and show the table again.

**After Accept, variants are shown working, not described.** For a moment, a real fork the
brief does not settle, or a section the user calls plain: build two or three variants of that
section on a temporary route (`noindex`, the real components, the page's own text, props
instead of CMS fields: no migration or seed for a variant), never two whole pages. They differ
in composition, not in a detail. The user picks in the browser, at 390 and then 1440. Still
undecided → a blind opinion from another model family (`mcp__kit__delegate` role `plan`: the
files, what the user said, not your own preference; not available → skip it), weigh it, then
propose one. Place the choice, then delete the route and the types generated for it (Next:
`.next/dev/types`), or the next build fails on them. Nobody to pick (a non-interactive run) →
no variants: build the proposal's composition and say so.

## 3. Build

- Reuse first: an existing component or block with a variant beats a new one. Payload: follow
  `payload.md` and the project's recipe; migrations and seeding are asked first.
- Mobile first in the CSS: unprefixed styles are the phone, `min-width` breakpoints (`md:`,
  `lg:`) add to it; no `max-width` media queries (`max-md:`, `@media (max-width: …)`) in new
  code. A reused component written the other way is not rewritten; wrong at 390 → fix it there
  and re-check a built page that uses it.
- Tokens only (`rules/frontend.md`); layout with flex/grid + gap; semantic HTML, one `h1`, alt
  text, labelled controls, visible focus.
- Text word for word from the page file. A sentence may be split up (a list, a figure set
  apart); no word is added or dropped and each section's `shows` line still holds. A
  `[missing: …]` claim is left out and goes in the report; never written around.
- `## Search`: title, description, schema types and links.
- Motion: the project's patterns first. New motion only where it carries a moment: driven by
  the visitor (scroll, open, hover), never endless, off under `prefers-reduced-motion`, all text
  in the DOM, and the plain layout where it does not fit (a low screen, no script). A moment
  works at 390 by touch; if one can only work wide, the proposal says so and the phone gets the
  plain layout. Nothing depends on hover alone: touch and keyboard reach it and a visible cue
  says it responds.

## 4. Verify (max 3 rounds)

Dev server: only one this session started (default port taken → a free one; a second one
refused → the running one read-only; see `AGENTS.md § Git`). Stop only what you started. Each round:

1. Scroll top to bottom once, then `Read` full-page screenshots at 390, 768, 1024 and 1440,
   in that order; fix 390 before judging the wider ones. The Playwright MCP saves only inside
   the project: use `.playwright-mcp/` (add it to `.gitignore` if missing).
2. Console errors → fix first. Per width, evaluate `${CLAUDE_SKILL_DIR}/scripts/craft-check.js`
   in the page: fix its `findings` or name the deviation; craft.md's other lines on the screenshots.
3. A moment: scroll through it at 390, 1440×900 and 1366×600, with reduced motion and by
   keyboard; its text is in the DOM in every state and the distance to the sections above and
   below is the site's own section spacing. The temporary variant route is gone (404).
4. Against the page file: reading order, the primary action, what every section shows, and the
   served title, description, JSON-LD types and links.
   Payload with the database step still open → on the temporary dev route `payload.md` names;
   the served check waits for that step and goes in the report.
5. The project has a `test:interactions` script → run it; else hover, keyboard focus and
   disabled state of each control. A `web-design-guidelines` skill installed → run it.

Fix structure → spacing and size → details until nothing significant remains; after round 3 list the rest.
Then one review in fresh context: a subagent that is no fork of this chat gets only the paths of
`${CLAUDE_SKILL_DIR}/references/review.md`, `craft.md`, the page file and the 390 and 1440 screenshots, plus
`Accepted`: per section the layout the user accepted or picked (390, ≥1024) and accepted deviations, no reasons.
`fix` → fix what holds in one batch, re-check what changed; no second review. No subagent → say so.

## 5. Finish

Send the 390 and 1440 screenshots with `SendUserFile`, 390 first, and open the page in the
browser pane when the session has one. AskUserQuestion: Looks right (Recommended) / Adjust
(describe) → targeted edit + new screenshots. Whether it looks good is the user's call: only
their yes closes the design.

Then the page file: `## Text` becomes `Live in: <place>`, `Status: built` (a redesign keeps both); commit when requested.

## Report

```
DESIGN-PAGE · <slug> · <new | redesign>
sections  <n> · reused <n> · variants <n> · new <n>
moments   <the one or two, or none>
craft     <all pass | deviations: … | failing: …>
widths    <ok | issues at 390, 768, 1024, 1440>
search    <title, description, schema, links served | mismatch: …>
missing   <claims or assets left out, or none>
rounds    <n> · review <ship | fix: n fixed, n dropped | none> · remaining: <issues or none>
```
