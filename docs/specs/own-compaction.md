<!-- format: kit spec. Status: defined → building → verifying → manual → done.
Criteria are checked [x] when built AND verified. -->

# own-compaction

Status: building
Backlog: —
Design: —

## Goal

After a compaction the work goes on without reading everything again, and fewer compactions fall
in the middle of the work, at no more usage per step. Claude Code's summarizer stays; kit decides
what stands beside the summary and when it runs.

## Acceptance criteria

Part 1, the last steps stay:

- [x] After an automatic compaction the last whole steps (20k tokens at most, no thinking) follow
      the summary, in order, once, before kit's notes; other triggers unchanged — check: `claude plugin test .`
- [x] Claude Code and the API take the rows and the turn goes on — check: live `claude -p` runs with
      thinking on and a small `CLAUDE_CODE_AUTO_COMPACT_WINDOW` that compact and finish
- [ ] Known files read again in the 25 steps after an automatic compaction fall from 15.2 towards
      8.5 — manual: needs one to two weeks of ordinary use, then count over the transcripts

Part 2, compact between tasks (not started, needs the user's go):

- [ ] A new task sent above about 270k tokens compacts first and is then sent on; a short reply, a
      prompt with an attachment or any failure goes straight through — check: `claude plugin test .`

Part 3, a work-state note (not started, needs the user's go):

- [ ] Changed files, checks run and their outcome, from the flow task — check: `claude plugin test .`

## Out of scope

- A summarizer of kit's own, cutting tool output as it comes in, subagent compactions.

## Handoff

Part 1 is built (`hooks/working-tail.ts`, called from `hooks/compaction.ts`). Thinking is left out
on purpose: the API may refuse it after a summary. Results run at 2.2 characters per token here,
not the usual 3.5-4. Next: count the re-reads after one to two weeks, then ask about part 2.
Part 2 must know that `$.prompt.submit` skips kit's own `prompt.submit` hook (`hooks/AGENTS.md`).

## Verify

Baseline: 9 type errors in `guard.ts`, `read-watch.ts` and `read-watch-fixture.ts`, unchanged.
Live, 2026-12-25: Opus 5.6, Fable 5.2 and Sonnet 5.6 compacted two to four times each and finished;
with a larger share the transcript showed 4-5 steps in order without thinking, no API error. In a
60k window with a quarter of the context kept, Claude Code stopped with "autocompact is thrashing";
at the tenth that ships it did not.

How to count re-reads: per automatic compaction, the file names read (Read, or cat/sed/head/tail/
grep/rg in Bash) in the 25 tool calls after it that were also touched in the 150 before it.
