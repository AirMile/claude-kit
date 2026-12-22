<!-- format: kit spec. Status: defined → building → verifying → manual → done.
Criteria are checked [x] when built AND verified. -->

# context-policy

Status: manual
Design: —

## Goal

While the chat's Warm switch in the band reads Compact, the main chat compacts itself once it
sits idle: when a turn ends and the context is at or above min(50% of the window, 160k tokens),
kit runs `/compact` after 50 idle minutes, where keep warm would send its first ping, and keep
warm then renews the small context. Every compaction is recorded so the threshold can be tuned
from data. (Changed 2026-12-09: it was on by default per project, 15 minutes after a closed
task; now a per-chat choice on the Warm button, next to a separate Limit button.)

## Acceptance criteria

- [x] At a boundary with context ≥ min(50% window, 160k) the mod runs `compact` after the turn
      (via `$.command.run`, outside the hook) — check: `claude plugin test .` (auto-compact.test.ts)
- [x] No compact after a turn flow holds or with background work running, after an
      aborted or errored turn, for a subagent, when the answer ends on a question to the user, or within 3 turns of
      the last compaction — check: `claude plugin test .` (context-policy.test.ts, auto-compact.test.ts)
- [x] Off by default: only the Warm switch on Compact (the band, `/warm compact`, `/kitcompact on`) turns it on for this chat, `/kitcompact off` puts the switch back on Warm,
      `status` shows the state, the threshold and the latest ledger rows — check: `claude plugin test .`
- [x] Every completed compaction (native auto, manual, kit's own) appends one row (time,
      trigger, auto by kit, tokens before/after) to a per-project ledger in `$.store`, capped at
      50 rows — check: `claude plugin test .`
- [x] A failing `compact` command shows one toast and puts the Warm switch back on Warm
      (until the user picks Compact again); a "turn is running" refusal just skips — check: `claude plugin test .`
- [x] Typecheck and mod load stay green — check: `npx -y -p typescript@5.6.3 tsc --noEmit -p .`
      and `claude plugin validate` in a scratch copy (AGENTS.md § Conventions)

## Out of scope

- Pruning or rewriting old tool results (`context-prune`), clearing instead of compacting
  (`fresh-anywhere`), per-tool character measurement (rest of `context-ledger`).

## Handoff

Built and verified in code; waiting on one live auto-compact in the app (Verify). Deviations
from the first design: the cooldown counts the mod's own main-chat turns (`$.session.turns()`
drops after a compaction), and an epoch (prompt, turn start, /clear, any compaction) voids a
stale boundary or planned compact. Question detection is kit's own `endsOnQuestion`; flow's
`endedOnQuestion` is unchanged (roadmap Later: flow-question-detect).

## Verify

Baseline: `claude plugin test .` 360 pass, 1 fail (`hooks/limit-guard.test.ts` declares no
test(): pre-existing); tsc 5.6.3: 7 non-test errors in guard.ts/read-watch.ts, unchanged.
Now: 389 pass, same 1 fail; validate passed in a scratch copy. kit:verifier: PASS (2nd round);
GPT Sol review: pass (3rd round). Mutation-checked: epoch per turn and prompt, mainTurns,
endsOnQuestion, skip cooldown. Known limits: the "turn is running" skip is unit-tested only
(command.run queues, so it is probably never reached); `kit` in the ledger assumes
command.run resolves after the compaction.

Manual (pending): with the updated plugin, run `/kitcompact status`, work past the
threshold with the Warm button on `♨ Compact`, ask something that changes no files and whose
answer is no question, leave the chat idle 50 minutes → toast "kit: task done … compacting" and
a compaction; `/kitcompact status` shows a newest "kit"
row; the next two such prompts start no compaction.
