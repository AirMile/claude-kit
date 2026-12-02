---
name: design-page
description: Design and build one website page from its approved page file (docs/pages/<slug>.md) and the project's design tokens, without a Figma frame - a layout proposal per section first, then the build in the project's stack, checked in the browser. Use when the user wants a page designed or built from its approved text, and with /design-page <slug>. Not for a Figma frame (/convert), the tokens (/theme), what the page says (/site) or small edits to a page that exists.
argument-hint: "<slug>"
---

# Design page

The words are decided (`/site`), the values are decided (`/theme`). This skill decides the
layout: which composition carries each section, in which order of weight, and builds it. One
page per run. These are guidelines: the user may go another way.

## 0. Route

- Not a kit project (no `AGENTS.md`) → stop: `/setup` first.
- A Figma frame exists for this page (given, or the page file's `Design:`) → stop: `/convert`.
- The page: the argument, or the page the request names; none → ask which.
- No page file → stop: `/site page <slug>` first. `brief` or `text` → say once that approved
  text comes first and offer `/site page <slug>`; the user goes on anyway → design from what
  the file holds, never write text it lacks.
- `built` or `live` → a redesign: the text is where `Live in:` points. Screenshot the route
  first (dev server: step 4's rule); the proposal lists only what changes.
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
  at 1440: that is the look this page continues.
- `payload` in `package.json` → read `${CLAUDE_PLUGIN_ROOT}/skills/convert/references/payload.md`
  now; its lines about a frame's values don't apply.
- Assets: per `shows:`, is the file there? List what is missing before the proposal. Proof is
  never replaced by a stock or generated image.

## 2. Propose

Read `${CLAUDE_SKILL_DIR}/references/craft.md`. Nothing is written yet. Show, in the chat:

- **Lead**: the one thing the first screen shows, taken from this subject (its place, product,
  work), and where the primary action sits.
- **Sections**, one row each in reading order: `section · job (the question it answers) ·
composition · shows · component (reuse <name> | variant of <name> | new) · 390 / 768`. The
  two widths follow `${CLAUDE_PLUGIN_ROOT}/skills/convert/references/responsive.md`.
- **Rhythm**: per section its background role and density, so the alternation is visible.
- **Cost**: how many components or blocks are new; on Payload the CMS table from
  `payload.md` and how many schema migrations. Header or footer missing → named here.
- **Deviations** from a craft.md default, each with its reason from the brief; and any text the
  layout sends back to the page file (a heading that does not fit).

Before showing it, hold the proposal against craft.md, fix what fails and say in one line what
changed. Ask: Accept / Revise. Revise → rework the named sections and show the table again.
One section with a real fork the brief does not settle → two compositions for that section
only, never two whole pages.

## 3. Build

- Reuse first: an existing component or block with a variant beats a new one. Payload: follow
  `payload.md` and the project's recipe; migrations and seeding are asked first.
- Tokens only (`rules/frontend.md`); layout with flex/grid + gap; semantic HTML, one `h1`, alt
  text, labelled controls, visible focus.
- Text word for word from the page file. A `[missing: …]` claim is left out and goes in the
  report; never written around.
- `## Search`: title, description, schema types and links.
- Motion: only the project's existing patterns, with `prefers-reduced-motion`. New motion is a
  separate `/task-readiness` item.
- A `modern-web-guidance` skill installed → use it for a concrete HTML/CSS choice.

## 4. Verify (max 3 rounds)

Dev server: only one this session started (default port taken → a free one; a second one
refused → the running one read-only; see `AGENTS.md § Git`). Stop only what you started.

Each round:

1. Scroll top to bottom once, then `Read` full-page screenshots at 390, 768, 1024 and 1440.
2. Console errors → fix first. No horizontal overflow (`scrollWidth === clientWidth`).
3. The checks in craft.md: its Measure list on the render (computed values), the rest on the
   screenshots.
4. Against the page file: reading order, the primary action, what every section shows, and the
   served title, description, JSON-LD types and links.
   Payload with the database step still open → on the temporary dev route `payload.md` names;
   the served check waits for that step and goes in the report.
5. The project has a `test:interactions` script → run it; else hover, keyboard focus and
   disabled state of each control. A `web-design-guidelines` skill installed → run it.

Fix in order: structure → spacing and size → details. Stop when nothing significant remains or
after round 3 (list what is left).

## 5. Finish

Open the page in the browser pane when the session has one, else send the screenshots with
`SendUserFile`. AskUserQuestion: Looks right (Recommended) / Adjust (describe) → targeted edit +
new screenshot. Whether it looks good is the user's call: only their yes closes the design.

Then the page file: `## Text` becomes `Live in: <place>`, `Status: built` (a redesign keeps both). Record a non-obvious
convention with `lessons`; commit when requested.

## Report

```
DESIGN-PAGE · <slug> · <new | redesign>
sections  <n> · reused <n> · variants <n> · new <n>
craft     <all pass | deviations: … | failing: …>
widths    <ok | issues at 390, 768, 1024, 1440>
search    <title, description, schema, links served | mismatch: …>
missing   <claims or assets left out, or none>
rounds    <n> · remaining: <issues or none>
```
