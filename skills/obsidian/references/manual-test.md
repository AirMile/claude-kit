# Manual test note

For a spec at `Status: manual`: what only the user can check, written so they can do it alone,
without the chat. The user's language, short sentences, exact clicks and commands.

```markdown
---
project: <Name>
type: manual-test
spec: <slug>
status: open
date: <YYYY-MM-DD>
---

# Test <slug>: <what is checked>

_Repo `<path>`, branch `<branch>` at `<commit>`. Duration: <estimate>._

## Beginnen

<set-up first: the build or version to load and how to see it on screen, a restart, a check
command that copies nothing>

## Deel A: <name>

Criterium: <the criterion's text>

1. <step>
2. <step>

Goed is: <the observable result>.

## Resultaten

| Deel | Criterium | Build | Uitkomst | Opmerking |
| ---- | --------- | ----- | -------- | --------- |
| A    | <short>   |       |          |           |

Gaat er iets mis: bewaar <a screenshot, log lines>.

## Uitslag lezen

<only when outcomes combine, e.g. a fault on the old build is expected: outcome → meaning>

## Na de test

Startzin: `/task-readiness <slug>`
```

- One part per human-only criterion; an optional part says so in its heading. Extra columns
  for one test (chart, attempts) are fine; keep part, criterion, build and outcome. The
  headings above are Dutch: write them in the user's language.
- Name the build or version the user must see on screen, so a result on another build shows.
- The spec returns to `manual` → reuse the note: add a part or a row, never clear filled rows.

## Reading the results back

`/task-readiness <slug>` on a spec at `manual`: read the note at the path in the Handoff, and any
results the user gives in the chat (the chat wins a conflict; say so).

- Per criterion propose one of: **pass** (every required row filled, the outcome matches its
  "Goed is", on the build the note names), **fail**, or **open** (an empty row, an optional part,
  another build, an outcome that needs interpretation). Show the list and ask the user once;
  tick only what they confirm. Never tick on a row alone.
- Confirmed pass → `[x]`, and `## Verify` says "checked by the user, <date>". Fail → a fix under
  the same spec (`Status: building`); the filled rows stay. Open → `Status` stays `manual`; say
  what is left.
- All criteria `[x]` → `Status: done`, and the note's `status: done` (with `status` in
  `Vault auto:`, otherwise offer).
- No one to ask (a non-interactive run) → show the proposal, tick nothing.
