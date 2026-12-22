---
name: product
description: Shape an idea into docs/product.md + a backlog, or update the backlog. Use with /product.
argument-hint: "[idea | add <item> | brainstorm | critique]"
---

# Product

Turns an idea into `docs/product.md` (what and why) and a backlog (ordered features) every
later step reads. When they exist, it updates them instead.

## The backlog

`AGENTS.md § Backlog` names where it lives (a Todoist project, an issue tracker) and its rules.
It is the only list: no copy in the repo, no `docs/roadmap.md`.

- Read and write it with that tool (Todoist: the connector's tools). Every write waits for the
  confirmation below, except the one move a `Backlog auto: start` line allows: the item to its
  in-progress section when work on it starts. Offer that line when you write the section.
- No `## Backlog` yet → ask once where it lives (Todoist project (Recommended with a Todoist
  connection) / another tracker / none), create the project only on that answer, and write the
  section (format below; none → the one line `- No backlog.`, so it isn't asked again). No
  `AGENTS.md` yet → note the answer for `/setup`.
- None, or unreachable (no connector, e.g. in Codex) → show the items in the chat and say they
  were not saved. Never create a file for them instead.
- Something the user says to keep for later → the `later` skill (their words are the yes).
- Items added to Todoist, and the notes vault in the user's instructions has no view of them →
  offer `Projects/<Name>/<Name> taken.md` there with a `todoist` query block (shaped like an
  existing one); write it only on a yes.
- The repo has a `docs/roadmap.md` without a `moved to the backlog` line → offer to move its
  open lines and `## Later`, only those the backlog lacks. Only once all of them are in, add
  `<!-- moved to the backlog <date> -->` at its top. The file stays; delete it only on an
  explicit yes, asked after the move and naming what goes with it (done items, spec links).

## 0. Route

- No git, no manifest, and cwd is `$HOME`, `/`, a folder of projects or the desktop app's
  throwaway chat folder → stop: `/setup <idea>` first (it asks the name and place).
- `docs/product.md` missing → **New**.
- Exists, no arg → list the open backlog items by section and stop: the user says what to change.
- Exists, arg starts with `critique` → **Critique**; `brainstorm` → **Brainstorm**.
- Exists otherwise → **Update** (arg = the change, e.g. `add dark mode`).

## New

1. **Intake.** Use the arg as the idea; empty → one open question: "Describe the idea: what is
   it, for whom, and what made you want it now?" Read any existing code/README for context.
2. **Approval.** The product + backlog draft is the artefact the user approves; write no file
   and no item before that.
3. **Rounds** (1-3, stop when enough): up to 4 parallel AskUserQuestion calls per round, options
   concrete to _this_ idea, recommended first. Round 1 covers: audience, MVP size, core experience
   (multiSelect), and stack (or "repo defaults" when code exists). Later rounds target gaps: key
   features, non-goals, risks. Rules:
   - Vision, tone and naming are open questions, never option sets.
   - Visual choices (layout, look) → show 2-3 ASCII/markdown mocks, don't ask blind.
   - Competing designs → print a short trade-off table before the question.
   - Two free-text answers in a row → switch to open questions.
4. **Draft** `docs/product.md` (format below) and the items, in order, in the chat, and ask:
   Accept / Revise. Revise → show again.
5. **Accept** → write `docs/product.md`, add the items to the backlog. Report and point to the
   next step.

### Item rules

- Items are user-visible capabilities, each buildable on its own in one `/task-readiness` run.
  Too big for ~6 acceptance criteria → split. Infra-only items only when a feature needs them;
  the health steps below are the one other kind.
- Order: dependencies first, then value. Greenfield → first item `scaffold` (handled by `/setup`).
- A short title (kebab-case slug, 1-3 words, unique) and one line of description.
- **Health steps**: put them in the order yourself, in the same draft, marked `(health)`:
  - After every 5th feature in the order, unless it is the last, one `tidy-<area>`, named for the part those features share. Done when:
    that part is simplified (`/simplify`) with the same behaviour and passing tests, `Quality:` hits are
    fixed or explained, and `AGENTS.md` still matches the code.
  - Right before the feature that needs it, when the code shows a reason (name the file or the
    missing check in the item): a check that is missing (`/verify-kit`), a file it would make too tangled.
    It fits inside that feature → a line in that item instead.
  - An open one that covers it → move that one, never a second. No general "refactor" or "write tests".
- 5-15 features for an MVP. More ideas → the backlog's ideas or later section, outside the order.

## Update

1. Read product.md + the open items.
2. Apply the request: add (find the right place by dependency/value; say why), reorder, remove,
   or reword; then place health steps where the new order lacks them. Check the change against **Non-goals**: a conflict → say so and ask whether the
   non-goal changes (then update product.md too) or the item is dropped.
3. Never touch done items or items in progress: in the backlog's in-progress section, or with a
   spec on another branch (`git log --all --oneline -1 -- docs/specs/<slug>.md`).
4. Show the changes as a list, one confirmation (Apply (Recommended) / Adjust), write. It names
   every item that gets removed or completed.

## Critique and Brainstorm

A dialogue, one technique at a time; nothing is written until the user applies the result.
Critique stress-tests product.md and the open items (pre-mortem, assumption test, smaller
version, alternatives, audience, user journey; a game or story: core loop, theme, scale).
Brainstorm looks for gaps around what exists (what if, analogy, reversal, role play, journey
gaps, constraints); an idea that crosses a Non-goal is raised only as a labelled challenge to it.

- Done and in-progress items are facts to work against, not assumptions to challenge.
- Offer the 2-3 techniques that fit this product best, each with why. Then 4-6 questions
  anchored in a line of product.md or a backlog item, plus 2-3 weaknesses or ideas you already
  see. Push back on soft answers; technical doubt → context7 first.
- After a technique: a short summary, then another technique or the finish (after two, returns
  usually drop).
- Finish: the findings or picked ideas become changes to product.md and the backlog through
  **Update** steps 2-4; the user may also keep everything as is.

## Formats

`docs/product.md`:

```markdown
<!-- format: product. Keep under ~60 lines. Product intent only, no implementation detail. -->

# <name>

**What:** <one paragraph>
**For whom:** <audience + their situation>
**Why now:** <problem it solves / trigger>

## Core experience

- <2-4 bullets: what must feel right>

## Non-goals

- <explicit exclusions>

## Stack

<framework, hosting, data; or "existing repo">

## Open questions

- <unresolved, if any>
```

`AGENTS.md § Backlog`:

```markdown
## Backlog

- The backlog is <the Todoist project `<name>` (sections `<in progress>`, `<next>`, `<ideas>`)>.
  Do not keep a list in the repo.
- Add items only after the user confirms; complete one only after the user confirms.
- Backlog auto: start <only on the user's yes>
```

Report: what happened to product.md, how many open items sit where (or that they were not
saved), and the next step: `/setup` without code, else `/task-readiness <slug>`. Offer `/commit`.
