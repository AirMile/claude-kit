---
name: verify-kit
description: Give a project the checks it lacks - show which of five steps it can prove (starts, rules, looks, fast enough, plays or works as meant) and add the missing ones from a recipe for its kind (Godot games so far) as the project's own copy. Use when a project has no way to prove a change works, when its check scripts are being rebuilt by hand, when a new Godot game needs tests or screenshots, and with /verify-kit. Not for running checks that exist, writing tests for one feature (task-readiness) or finding what is slow (/perf).
argument-hint: "[nothing: the overview | a step: start, rules, looks, speed, play]"
---

# Verify kit

A project has to prove by itself that a change works. This skill finds what it cannot prove yet and
adds that, once. The checks live in the project, next to the code they guard; kit only keeps the
recipe. Nothing in the project may depend on kit being installed.

## 1. The overview

Read `AGENTS.md § Commands`, the manifests, the test folder and `scripts/` or `tools/`. Run the
checks that exist once, as they are (a slow one or one that opens a window: name it, ask first).
Then show the five steps:

| Step  | The question                             | Proven by                                          |
| ----- | ---------------------------------------- | -------------------------------------------------- |
| start | Does it start without errors?            | a build or boot that looks for a sign of life      |
| rules | Does it do what the rules say?           | the test suite                                     |
| looks | Does it look right?                      | pictures of fixed moments, read against a sentence |
| speed | Is it fast enough?                       | a measurement against a limit                      |
| play  | Does it work as meant, from end to end?  | simulated users or players, or an end-to-end test  |

Per step one of:

- **proven**: the command, passed just now
- **red**: it fails now; show the first reason. Repairing the project is not this skill's work
- **weak**: it passes, but would stay green on a broken project; say on what. Judge by reading the
  check: an exit code nobody looks behind, zero tests that count as a pass, no time limit, a picture
  of an earlier run
- **missing** · **unknown** (it cannot run here) · **not needed**: say why

Nothing missing or weak, or the user asked only for the overview in words → stop after the table. A
bare `/verify-kit` goes on to 2.

## 2. Choose

Recommend the steps worth adding now, in the order of the table, and no more: `start` and `rules`
for every project; `looks` once there is something to see; `speed` and `play` only when the user has
a question they answer ("is this fair", "can it get stuck", "does it stutter"). Ask once which to
add (the recommendation first), unless the request already names them.

**A check that works stays.** Never replace or reformat it. A weak one → propose the smallest fix in
that file. Moving a project with its own working scripts to the recipe only when the user asks.

## 3. Add it from the recipe

| Kind                              | Recipe                                                            |
| --------------------------------- | ----------------------------------------------------------------- |
| Godot 4 (`project.godot`)         | [references/godot.md](references/godot.md)                        |
| A web app, or anything else known | none needed: the stack's own tools (`vitest`, Playwright, `pytest`) |

No recipe → use the tools the stack ships or is known for, looked up with context7, one per step.
Don't build a runner of your own and don't write a recipe on the side. A package, download or
browser to install → ask first.

Then for each step added:

0. A file of that name is there already → never copy over it: read § 5 first.
1. Put the files where the project keeps its scripts (`tools/` or `scripts/`, else `scripts/`).
2. Fill in what is this project's own: names, scenes, limits. A limit comes from a measurement on
   this project plus room for noise, or from the user; never a made-up number.
3. Run it: it passes on the project as it is. It does not → that is a finding about the project.
   Report it and ask: fix the project, or leave the check out. Never bend the check until it passes,
   and don't list a red one under `Test:` or `Build:`.
4. **See it fail.** Break what it guards on purpose, run it, see red for that reason, put it back,
   see green. Work in a copy outside the project, or undo exactly your own line; never
   `git checkout` a file with the user's changes in it. A check that stays green is not added.

## 4. Write it down

- `AGENTS.md § Commands`: `Test:` the rules, `Build:` the start check. Those two must pass before
  kit lets medium and heavy work finish, so only what is quick and headless goes there. The rest
  under its own name with when to run it: `Looks: …` (say so when it opens a window), `Playtest (slow): …`.
  No `AGENTS.md` → the command lines go in the report: `/setup` first, then add them (it does not
  find them by itself).
- `Protected:` add the runner and its config to the line that is there (only the first such line
  counts): they define green. Not the scenarios: those grow with the project.
- A trap this project hit → `AGENTS.md § Pitfalls`, one line with its reason. Traps the script
  already catches don't need a line.

## 5. Update an older copy

The project has a recipe file already → `diff` it with the recipe's. Same → nothing to do.
Different, and `git log` shows one commit on the project's file and no uncommitted change → the
recipe is newer: replace it and rerun the steps it serves. Anything else, or in doubt → show the
difference and ask; a change other projects need too goes to
`/improve verify-kit`. The config and the scenarios are the project's: never overwrite them.

## Report

The table again with the new state, per added check: the command, what it looks at, what was broken
to see it fail. Then what is still not proven and what only a person can judge (feel, fun, taste).
Commit only when asked.

## A new recipe

Only after two projects built the same kind of check by hand, and only the part that was the same in
both. What knows the rules of one project (bots, scenarios, reports) stays in that project. A recipe
is proposed to the user, built in kit through `/improve`, tried on both projects, and replaces the
last row of § 3 for that kind. Only two reference
files fit in a skill, so a third kind needs a choice first.
