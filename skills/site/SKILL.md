---
name: site
description: Work out one page of a website before it is designed or built - its goal, the questions it answers, its sections, the proof behind each claim and the approved text, kept in docs/pages/<slug>.md. Use when the user wants to plan, brief or write a page of a site or asks what should go on a page, and with /site page <slug>. Not for restyling, bug fixes or small edits to a page that exists.
argument-hint: "page <slug>"
---

# Site

A page is decided before it is drawn: what it is for, which questions it answers, what proves
each claim, the exact words. Design and build then read one file, `docs/pages/<slug>.md`,
instead of taking text from a frame. These are guidelines: the user may go another way.

## 0. Route

- Not a kit project (no `AGENTS.md`) → stop: `/setup` first.
- The page: the argument after `page`, or the page the request names. None → propose the first
  page in `docs/seo.md § Pages` without a file in `docs/pages/`, else ask which page.
- Research and the page plan for a whole site are `/intake` and `/seo` for now. A page without
  a file yet: no `docs/seo.md` → say so and offer `/intake`, then `/seo`; a plan that lacks
  this page → offer `/seo` (the user starts them; a page with search value gets its term and
  questions there). Declined → go on without a main term.
- The file exists → go on from its `Status`: `brief` → step 3 · `text` → step 4 · `approved` →
  say so (its text already in the code or CMS → step 5); a requested change that alters the
  meaning sets it back to `text` · `built` or `live` → the text is where `Live in:` says: change
  it there, and note a change in meaning under `Approved:`. A change that is not public yet →
  `built`; a `built` page → step 5's live check.
- A design for this page exists already → say once that the text normally comes first, then
  fill the brief from the design and the answers below. Never block on it.

## 1. What is known

Read, don't ask: `docs/product.md` (what, for whom, non-goals), `docs/seo.md` (the client's
answers under `## Intake`, this page's entry under `## Pages`: term, questions, schema, links),
the other files in `docs/pages/` (what each answers, proves and shows), and the page as it is
now (the code or CMS; a live site → WebFetch). Ask only what these leave
open and the brief needs, one question at a time, with a suggested answer.

## 2. Brief

Write `docs/pages/<slug>.md` from `${CLAUDE_SKILL_DIR}/references/formats.md`, `Status: brief`,
`## Text` empty:

- **Goal, visitor, primary action**: one each. A page with two goals is two pages or one goal
  too many.
- **Questions**: what this visitor wants answered before they act, in their words (the intake's
  phone questions, the plan's questions).
- **Sections**, in reading order: each answers a question or serves the action. One that does
  neither goes. No preferred length: as long as the questions need.
- **Shows**, per section: what the visitor sees besides the words (a photo, screenshot, demo,
  video or figure that backs it up), or `text only` on purpose. A page that exists → start from
  what it shows now; a visual that would disappear → say so when you show the brief.
- **Proof**, per claim a section makes: where it comes from (a client answer, a photo, a case, a
  certificate, a figure with its source). No source → `missing: <what to ask>`. Never invent a
  number, review, client name, price or guarantee, and never soften a missing claim into a
  vague one; a claim the user asks for without a source is `missing` too.
- **One home per answer**: a question, figure or visual has one page that holds it in full:
  the page whose `docs/seo.md` entry lists that question, else the page file that has it
  already. Elsewhere it gets no figure and no section of its own, only a sentence that points
  there (`see: <slug>` in the section line), so a price, the process or a set of screenshots is
  not on every page. This page should be the home for something another page holds in full →
  name that page and what to cut there when you show the brief; changing it is the user's call
  (its meaning changes, so it goes back to `text`).
- **Search**: title, description, schema types (`${CLAUDE_PLUGIN_ROOT}/skills/seo/references/schema.md`)
  and links to related pages. No main term → say `none`; not every page has search value.

Then add this line under `## Conventions` in the project's `AGENTS.md` (once; create the section
if it is missing), so later sessions find the file:

`- Pages: read docs/pages/<slug>.md before designing or building a page; none → offer /site page <slug>.`

Show the brief in a few lines and list every `missing` as a question for the client, ready to
send. Ask: Write the text (Recommended) / Adjust the brief. The request asked for the brief
only → stop here.

## 3. Text

Draft `## Text` in the site's language from the brief, section by section, using only facts
that have a source. Answer first, then explain. The visitor's words, not the trade's; headings
that say what the section holds. A `missing` claim stays visible as `[missing: <what>]`, never
written around. Set `Status: text`. The user edits the draft; their version replaces it.

## 4. Approval

Only a person approves. The user says the text is right (or passes on the client's yes) → set
`Status: approved` and `Approved: <date> · <who>`. A copy for the client to review is made from
`## Text` (offer it as a shared document or plain text); changes come back into the file, never
kept in two places. Open `[missing: …]` items do not block approval, but name them: before the
page goes live each is proven or removed.

## 5. After approval

- Approval ends this run: design and build are their own run, which the user starts. Name it
  as the next step: a Figma frame → `/convert`; none → `/design-page <slug>` (a layout
  proposal per section, the build, then screenshots per width held against the brief for the
  user's yes). Either takes its criteria from the file: the sections and what each shows,
  title, description, schema and links. Never build the page in this run.
- Design may send text back (a heading that does not fit): change the file in the same step and
  note it; a change in meaning → back to `text`.
- Once the text is in the CMS or the code, replace `## Text` with `Live in: <place>` and set
  `Status: built`. From then on that place holds the text.
- Live check: set `Status: live` only after the public page answers 200 and shows the text that
  place holds (WebFetch or the browser). A draft, or a change not pushed or deployed → `built`.

Report in a line or two: the page, its status, how many claims are `missing`, and the next step.
