---
name: task-readiness
description: Prepare and execute a code change: establish the goal, required tools, acceptance checks and approval points. Use before adding a capability, changing a shared interface, migrating data, or starting work with unclear scope or verification; also use to assess task readiness or resume a spec by slug (`/task-readiness SLUG`). Skip small, obvious local edits and routine bounded fixes with clear checks. For readiness-only requests, assess without implementing.
argument-hint: "[task or slug]"
---

# Task readiness

Make the goal and the infrastructure right, then let the model work: after the readiness block
the route is the model's call. Look in the repo first; ask only what it cannot tell you.

## 1. Goal

- Size it from the repo (files and lines it touches), not from the request's words. A size that
  contradicts the words (a "proof of concept" of a whole application) → say so, propose a slice.
- End result and how we know it is good: acceptance criteria (observable, never "code is
  clean"), an example if there is one, what is out of scope. Read `docs/product.md` non-goals and
  `docs/decisions.md`; a change that brings back a rejected alternative → say so first.
- It changes what a user sees or does → read [references/ui.md](references/ui.md): a reference first.
- List the assumptions the goal rests on; test each first or report it as untested. An unknown
  the running app can answer (a timing, a count) → measure it, don't guess.
- Cannot state it → interview: one question at a time, the most blocking first, with a suggested
  answer, only questions whose answer changes the work. Stop when the goal fits in three lines
  and the user confirms. Never invent requirements to avoid asking.

## 2. Tools

List what the task needs beyond files, search and the terminal (a browser, a database, a port,
another system). Probe an uncertain one with a small, safe command. Per gap, propose the smallest
fix: a CLI, a small script, an approved MCP server. Install or configure nothing without approval.

## 3. Verification

One exact check per criterion, from `AGENTS.md § Commands` first (`Test`, `Lint / typecheck`,
`Build`, then `Security` and `Quality`): the command and what it is compared against.

- Run the existing checks once before the first edit. What already fails is **pre-existing**:
  list it, never fix it in this task. `Security`/`Quality` output now = baseline; only new ones count.
- A new check must be seen failing on the wrong state (a bug: reproduce it first; a repro that
  passes before the fix proves nothing). A criterion with no check → list the tests and
  `scripts/check-*` first and extend one that fits, else build it (test suite first, else
  `scripts/check-<name>.*`). One that keeps guarding gets its command in `AGENTS.md § Commands`
  (optional or slow: after a label, `e2e: …`); one that doesn't is deleted at Finish; too big → propose a backlog item.
- A green check proves only what it measures (green lint says nothing about tests); no pipes that hide an exit code.
- No commands in `AGENTS.md` → say so and suggest `/setup` (it runs `detect-tools.js`).
- Manual last: a criterion only a human can judge (taste, feel, a real device) → split off what
  a check can measure (a test; a probe the user runs, its output read back as the check); pending
  human only for the rest, with its reason on the criterion line.
- Work outside the repo (a vault note, an external tool) → check it on that target; a review
  brief names those paths and excludes the repo's changes; a few lines of config need none.

## 4. Approval points

- During: stop only on real doubt, a disproved assumption, or effort beyond what was agreed.
- Always before irreversible steps: delete, push, deploy, migrate data, send messages.
- At the end: the evidence (check output), not just "done".

## Output

Reply with this block (all four already clear from the request and the repo → one line instead).
Goal confirmed (by request or user) and Open "none" → go on at once, else wait.

```
Goal:        <end result + how we know it is good · UI: the reference + what must stay>
Size:        <files, lines, what was measured>
Assumptions: <each: tested | untested>
Tools:       <ready | missing: X → proposed fix>
Verify:      <criterion → exact command (seen failing: yes | no) · pending human: … + why>
Baseline:    <failures that already exist, or "clean">
Approvals:   <where you will stop>
Open:        <questions left, or "none">
```

## Then work

`AGENTS.md § Git` says `branches` and you are on the default branch → `git switch -c
feat/<slug>` (or `fix/<slug>`) before the first edit; on another branch (a worktree session),
stay. A real fork → name two or three options, pick one with a reason. Library API you are
unsure of → context7.

- **Backlog item** (found by slug or title in `AGENTS.md § Backlog`'s place) → its in-progress
  section before the first edit: at once with `Backlog auto: start` there, else propose the move
  in the block, without waiting. No such section → leave it; out of reach → say it wasn't moved.
- **Use GPT as the mod's notes say.** Ask `mcp__kit__delegate` role `review` or `plan` for a
  heavy task's review, a heavy request's plan (its first edit waits for one), a design fork or
  after failed fixes; GPT otherwise only on a note or the user's ask. Read its diff.
- **Bugs:** reproduce first, state the cause as a hypothesis with what you expect to see, get it
  cheaply (targeted log tagged `[DBG:<slug>]`, one screenshot), fix the proven cause. After a failed
  fix, new evidence before the next. Done = the repro is green and every `DBG` line is gone.
- **Verify before you finish:** a heavy task gets a review (`mcp__kit__delegate` role `review`):
  P0/P1 findings are fails. Only deleting whole project folders needs no review unless a flow hold
  asks. Without GPT room a fresh Claude reviewer counts below V3; at V3 (and for the plan gate)
  kit asks the user whether Claude stands in: follow its answer; no → wait, or "skip verify". `kit:verifier` (fresh context; criteria, changed files,
  baseline) is needed only at V3, without a test run passed on the final code, or without a
  reviewer; at V3 start it with the first review and fix both in one go. After a fix re-run the
  failing checks and full suite; the flow hold names what else reruns (docs-only: nothing).
  Re-review only the fix diff; the verifier redoes only touched criteria (tell it the full suite passed, once it did). A P2 in a passing review
  or a finding outside the criteria → a noted limit; more rounds only on request.
- **A live peer session edits this checkout** (changed files you didn't write) → propose a
  worktree. Staying → edit only your own lines; checks on HEAD (`git worktree add --detach`)
  plus your files; no `run_task`; review only your paths; note it in the Handoff.
- A criterion or an out-of-scope line must change → stop, show the delta, ask once.

## Spec file (only for work that outlives this chat)

Work that spans chats keeps `docs/specs/<slug>.md` ([template](references/spec-template.md)):
backlog item, goal, criteria with their check, out of scope, Handoff. `/task-readiness <slug>`
resumes from it: read `Status`, `Handoff`, the open criteria and `git status`, say where you pick
up. Move `Status` along (`defined` → `building` → `verifying` → `manual` → `done`), rewriting
Handoff each time; on reaching or resuming `manual`, and at `done`, load the `obsidian` skill (its
test note). A spec on another branch (`git log --all --not HEAD --oneline -1 --
docs/specs/<slug>.md` prints a commit) is in progress there: say which branch, don't restart it.

## Finish

Criteria `[x]` only once you or the verifier saw the check pass, or the user said yes to a manual
one (a filled row isn't one); `Status: done` only when all are. Backlog item: complete it on
their yes. A `docs/product.md` line this change made untrue (stack, non-goal, core experience) →
show it old and new, write it on their yes. Surprising lesson → `lessons`. Commit (`commit`
skill) only when asked or the flow note allows it; never push unasked.
