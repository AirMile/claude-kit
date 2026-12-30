<!-- format: newest first. Only decisions where an alternative was really rejected.

## YYYY-MM-DD · <decision>
Why: <reason> · Rejected: <alternative + why not> · Superseded by: <link or —> -->

# Decisions

## 2026-12-30 · On Claude Max the plan with more room gives the review or second plan
Why: every review below V3 and every second plan went to Fable whatever its week said (252 of 388
in 8 days went to Claude), while kit only showed that limit; use minus the time gone by in the week
slows either plan down by itself, and 70%/75% of ChatGPT's windows stays the ceiling so V3 keeps
room · Rejected: more to GPT by a fixed share (ChatGPT Plus ran out that way before 22 December);
Astra for all heavy reviews (a review session took about 6 points of its week) ·
Superseded by: —

## 2026-12-25 · An automatic compaction keeps the last steps; the summary stays Claude Code's
Why: in the 25 steps after one the chat read 15 known files again (8.5 at other moments), mostly
from its last steps, while the dialogue between two is about 2k tokens · Rejected: a summarizer of
kit's own (a second path that can fail, no measured gain); cutting long Bash output as it comes in
(about a tenth of the context, and what is cut gets read again); 30k tokens kept (58% of those
files instead of 49%, for half as much again in every later request); keeping the thinking (the
API may refuse it after a summary) · Superseded by: —

## 2026-12-25 · The first prompt after a compaction may get the model question
Why: the chat is a short summary then, so another model has little to read again without the cache,
and the pause is natural; a chat started on Fable otherwise stays there for light work · Rejected:
switching without asking (the classifier can be wrong); asking at the compaction itself (the next
work is not known yet); after a compaction inside a turn (the work goes on); asking at any later
prompt (dropped on 2026-12-07: it interrupted work) · Superseded by: —

## 2026-12-25 · Limit and Warm step through their modes; Compact now and Clear are gone
Why: the user wants one press per step, not a menu, and has `/compact` and `/clear` for the rest;
a mode is set only once the button rests on it for a second, so passing Off sends no kept prompts
and passing Compact starts none · Rejected: setting every mode at the press (Off ends a pause on
the way to Auto); a button without a legend (the modes' names alone don't say what they do) ·
Superseded by: —

## 2026-12-22 · Heavy checks take turns on one machine-wide slot: a local port
Why: chats in several projects ran their suites at the same moment (31% of check time overlapped,
each check then about 1.6x as long), so the mod lets one heavy check run at a time; a port held by
a child process is freed by the system when a chat dies, with nothing to clean up · Heavy is
measured per check (a run of 20 s or more), each check in a store entry of its own: in one shared
entry two chats lost each other's timing · Rejected: a SQLite queue with leases, or lock files
(state and cleanup after a crash); a fixed list of heavy commands (differs per project); no longest
wait (one stuck check would hold up every chat, so after 5 minutes a check runs anyway) ·
Superseded by: —

## 2026-12-22 · On Claude Max GPT only reviews V3 work; a fresh Claude does the other reviews and plans
Why: ChatGPT Plus ran out before Claude Max; in 8 days 84 reviews and 62 second plans took all of
GPT's use, while about 8% of tasks ask for V3 from the start. Below V3 the worth is in the fresh
context, not the family · Rejected: GPT off (V3 would lose its other family); GPT plans for V3 work
(its review still catches a wrong design, and the rule stays one line); asking the user per plan (the stand-in dialog on
every heavy request); the same on Pro (there Claude is the small plan) ·
Superseded by: 2026-12-30 (by room)

## 2026-12-22 · A script watches the agent environment; the backlog plans the tidying
Why: `/setup` could repair drift but nobody re-ran it, so `check-env.cjs` says so at session start
(only sure findings, silent otherwise, off per repo with `git config kit.envCheck off`), and
`/product` puts a `tidy-<area>` step after every 5th feature · Rejected: a skill of its own (relies
on remembering it); guessed paths in the session line (12 repos gave mostly false alarms); repairs
without a yes; tidy steps only on a proven risk (a new project has no code to prove one in) ·
Superseded by: —

## 2026-12-22 · A backlog item moves at the start of its task, by a line in the project
Why: without a rule the chat moved an item unasked in some tasks and ignored it in others, so
Todoist didn't show what was in progress; `Backlog auto: start` in `AGENTS.md § Backlog` is the
standing yes, completing always waits for the user · Rejected: a hook or sync in the mod (it can't
judge which item a task belongs to, or whether it is done) · Superseded by: —

## 2026-12-22 · Limit starts on Auto: running work waits, what the person types goes through
Why: Limit was off by default, so long work broke off at the 5-hour limit in every chat nobody had
prepared; Auto pauses at the first request over the pause point that the person did not start there,
and resumes it at the reset · A chat stored with Limit off reads as Auto (off was only the default),
one with it on stays On · Rejected: On for every chat (it holds back what the person types, who may
want the last points for it); one typed prompt ending the pause for the whole chat ("how far is it?"
would set its subagents loose on the last points); keeping other prompts back on Auto (cut inside
the chat they lose nothing); pausing `claude -p` too (the process ends at the cut, its work lost) ·
Superseded by: —

## 2026-12-22 · Warm starts on Auto and the band shows percentages
Why: a chat that waits on the user is the one they come back to, so Auto (the default) keeps its
cache warm while a turn runs, work is open or the answer ends on a question, and lets a finished
chat cool; Compact leaves a context with an open question whole · Off now means never, a
plan-limit pause included · The desktop app shows the context size itself, so the band dropped
that figure and Compact now and Clear moved to the Warm menu · Rejected: Warm for every idle chat
(pings count toward the limits); reading the app's orange dot (no mod API for it) ·
Superseded by: 2026-12-25 for the Warm menu, Compact now and Clear

## 2026-12-22 · A failing check raises Execute, no longer Verify
Why: the first red run put V3 in the note while the gate kept its own level, so the chat ran a
verifier and an adversarial review nobody asked for (up to 16 of 28 heavy tasks with a verifier
pass, 8-21 December); a red test is ordinary work, growth and risky labels still raise Verify ·
Rejected: a separate system that picks verifiers (the tiers in `hooks/flow-evidence.ts` already do);
dropping the verifier at V3 (8 of 78 runs found a real fail) · Superseded by: —

## 2026-12-21 · New copied code is a `Quality:` hint from the project's own script
Why: `task-readiness` and the verifier already run `Quality:` and count only what is new, so a
small script `/setup` copies in (fallow for JS/TS) makes it automatic; replayed on 82 commits of
three projects it spoke up on 5, each a real copy · Rejected: a `/refactor` skill (nobody would type
it); measuring in the mod (it may start no scanner, and Stop comes after the last test round); in
`Lint:` (a hint would hold work); our own dead-code or function-length check (fallow, clippy and ruff
do it better) · Superseded by: —

## 2026-12-20 · Check recipes per kind of project live in kit, the checks stay in the project
Why: three Godot games built the same wrappers by hand (most lines equal) and each
fix stayed in one game; `/verify-kit` copies a template in, the project owns and versions its copy,
so the 2026-12-05 decision stands · Rejected: a shared library or addon the games depend on (version
upkeep for three games); sharing bots, scenarios and reports (almost nothing equal); recipes for web
or Python now (standard tools cover them, nothing was rebuilt twice) · Superseded by: —

## 2026-12-05 · A check built during a task lives in the target project
Why: later sessions and kit's flow find it there (test suite, else `scripts/check-<name>.*`; a
lasting one's command in `AGENTS.md § Commands`), versioned with the code it guards ·
Rejected: a central check library in kit or `~/.agents/checks/` (unversioned, the mod reads
nothing outside the project, kit must stay small); a reusable one goes through `/improve` ·
Superseded by: —
