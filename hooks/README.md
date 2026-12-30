# hooks

Which file in `hooks/` does what. No session loads this by itself: read it when you work on
the mod, and update a file's line when you add or rename one. Pitfalls are in
`hooks/AGENTS.md`; what the mod may read, write and start is in the root `AGENTS.md § Budgets`.

## The mod

`hooks/hooks.json`'s `modules` names `hooks/register.tsx`, the kit mod (Claude Code 2.1.287+).
Only `register.tsx` registers events; `$` never crosses an import (the validator refuses it), so
`hooks/spec.ts` stays pure.

- **Compaction**: native compaction priorities and recovery note (`hooks/compaction.ts`);
  after an automatic one the last steps stay whole (the pure `hooks/working-tail.ts`)
- **Auto-compact**: auto-compact once the chat sits idle after a turn (only while the chat's
  Warm switch reads Compact) with a compaction ledger and `/kitcompact` (`hooks/auto-compact.ts` on the pure
  `hooks/context-policy.ts`; the open task's readiness block kept on the flow task and restored by
  the pure `hooks/readiness.ts`, the last reply by the pure `hooks/reply.ts`, kit's notes told apart
  in `hooks/kit-notes.ts`)
- **Pins and recent messages**: `/pin` text that survives compaction word for word
  (`hooks/pins.ts`), the user's latest messages restored the same way (`hooks/recent.ts`; per-chat
  storage in `hooks/chat-store.ts`)
- **Usage**: usage figures
- **Theme pane**: the tool `mcp__kit__theme_view` (`hooks/theme-view.tsx`) that `/theme` calls to
  open its pane
- **Band**: the band above the prompt (`hooks/kit-band.tsx`: one line of usage, the Limit
  and Warm buttons, both per chat: a press steps to the next mode, set once it rests there,
  `hooks/band-modes.ts`; the profile menu (profile and effort) and the legend of both buttons'
  modes in `hooks/band-menus.tsx`, the plan meters in
  `hooks/band-meters.tsx`: per window the shares of Claude and ChatGPT (GPT switched off leaves the line, its figures stay
  in the table) with the GPT switch in their hover table, and Claude's weekly Fable limit, read from
  `claude -p /usage --safe-mode` in `hooks/fable-usage.ts`)
- **Model and effort**: model/effort per prompt and subagent (`hooks/auto-model.ts` on the pure
  `hooks/model-policy.ts`, switches and the model lock kept by `hooks/model-switch.ts`, the Claude plan in
  `hooks/plan.ts`, `/mode`; the first prompt after a compaction may ask for another
  model; every started subagent noted and logged by `hooks/spawn-record.ts`)
- **Flow**: flow (`hooks/flow.ts` on the pure `hooks/flow-policy.ts`, `hooks/flow-check.ts`,
  `hooks/flow-runners.ts`, `hooks/flow-required.ts`, `hooks/flow-listed.ts` and `hooks/flow-log.ts`,
  review and verifier glue in `hooks/flow-agents.ts`, the verifier's report in
  `hooks/flow-verifier.ts` (a scoped re-check, `suite: not run`, counts only when the task saw the
  suite pass on that code before it started), evidence in `hooks/flow-evidence.ts` with hold
  advice, and why a check run gave no evidence, in `hooks/flow-advice.ts`, task state in `hooks/flow-state.ts`, a task's further repos
  (per-repo files, commands and checks) in `hooks/flow-repos.ts` with edits placed by
  `hooks/flow-place.ts`, the folders a shell command works in (`cd`, `git -C`, a leading `~`) in
  `hooks/flow-dirs.ts`, storage and git fingerprint in `hooks/flow-store.ts` (on real git in
  `hooks/flow-print.test.cjs`): each change task's
  track light/medium/heavy, its note pointing to task-readiness at the start or on growth, the
  verify gate on `classic.Stop` from the worktree's git fingerprint (a task with code in another
  repo, a worktree under the root too, goes by its tool calls and both repos' `AGENTS.md`; its
  checks count only when run in that repo), the checks (a masked exit status never credits a pass:
  `;`/`||` after the check, `||` before it in the same list, a background `&` or a pipe without
  `set -o pipefail` leave it indeterminate; only the check's own trailing `; echo <word>=$?` or
  `; echo $?` (double quotes allowed) whose output shows 0 passes, and a final echo does not rescue a preceding `||`; a
  hold says so
  when no command this task was recognised as a check, counted by `checkCalls`/`shellCalls`,
  `noCheckSeen` in `hooks/flow-evidence.ts`), reviews and verifier's answer; unverified work stays
  open, `/flow` in `hooks/flow-command.ts`)
- **Checker guard**: the checker guard (`hooks/guard.ts` on the pure `hooks/guard-policy.ts`:
  `/guard on` denies edits to the `Protected:` globs of `AGENTS.md § Commands`, the lock in
  `$.store`)
- **Commit gate**: the commit gate (`hooks/commit-gate.ts` on `hooks/commit-gate-policy.ts`:
  `git commit` is denied while the open medium or heavy task is unverified, by the Stop gate's own
  evidence, unless it takes in docs only (`gateDocs` in the scan file: flow's `isSource` rule
  narrowed to `.md`, `.txt` and the root `docs/`; never `evals/`, a test path, the root
  `AGENTS.md` or `requirements*.txt`/`CMakeLists.txt`), `/commitgate off | observe` per project (observe logs what it would hold to flow's log
  as `gate-observe`); a `git commit --dry-run` is answered with /commit's `Verified:` stamp, after the task closed too while the code is exactly
  what it verified and the dry run is in the session's own repo; any
  commit is also held for a loosened check in its staged diff, the verifier's rule, by the pure
  `hooks/commit-gate-policy-scan.ts` on what every commit of the Bash call takes in
  (`hooks/commit-gate-policy-plan.ts`: a `git add` in the call predicted, `git commit <paths>`
  told apart by `hooks/commit-gate-policy-only.ts`, the call's words read by
  `hooks/commit-gate-policy-words.ts`; held when it cannot know, a failed diff or a `GIT_DIR=`
  and the like too), waived by "skip verify" (a short message that says only that; with no task
  open for its own turn), a reason of three words or more next to it or a
  `Loosened: <why>` line in that commit's own message; what it misses is in `agents/verifier.md`)
- **Plan gate**: the plan gate (`hooks/plan-gate.ts` on the pure `hooks/plan-gate-policy.ts`: a
  heavy change request or a council holds its first source edit (Edit/Write/NotebookEdit, also
  subagents'), `run_task` and a writing delegate until a blind `mcp__kit__delegate` role plan ran
  after the last edit (on Max GPT's or a fresh Claude subagent's, that one recorded by `hooks/flow-agents.ts`; on Pro
  GPT's: GPT not set up counts, none with room makes kit ask about a Claude stand-in, below), waived by the user's "skip second opinion", `/plangate off | observe`
  per project (observe logs `plan-observe`))
- **Stand-in**: no other family with room for a V3 review or, on Pro, a plan the gate waits on → kit asks
  the user in its own dialog, once per task and role (`hooks/stand-in.ts` on the pure
  `hooks/stand-in-policy.ts`); on yes a Claude subagent (opus or fable, no fork, started after the
  yes: stamped at spawn in `hooks/flow-agents.ts`) counts as that plan or review
- **Delegate**: `mcp__kit__delegate` (`hooks/delegate.ts` on the pure `hooks/delegate-policy.ts`:
  a V3 review and a named model to GPT, on Claude Max the other reviews and second plans to the
  plan with more room for its week by the pure `hooks/pace.ts` (Sol, Astra, Fable or Opus), on Claude
  Pro every review, second plan, research and building too, within ChatGPT's limits (`hooks/gpt-limits.ts`), the newest GPT
  model per family; the Codex side, its catalog, the ChatGPT meters, the GPT switch and a run, in
  `hooks/codex-run.ts`; `/gpt` command in `hooks/gpt-command.ts`; its GPT run, route and writer lock
  in `hooks/delegate-run.ts`)
- **Run task**: `mcp__kit__run_task` (`hooks/task-runner.ts` on the pure
  `hooks/task-runner-policy.ts`: one GPT change, the chat's checks run by the mod, fixes on the same
  thread)
- **Check queue**: one heavy check at a time on this machine, over all chats and projects
  (`hooks/check-queue.ts` on the pure `hooks/check-queue-policy.ts`: heavy is measured, one of a
  check's last three runs took 20 s; a Bash check or a `run_task` one waits at most 5 minutes, a
  background one keeps the slot until nothing writes its output, 30 minutes at most, so a watcher
  nobody ends does not cost every chat its longest wait; any failure lets the check run).
  It also gives the hint about a slow test suite: its three latest runs all took 2 minutes, at most
  once a week per project, a note to the model only (`slowSuite`, `slowHint`); it starts nothing.
  The slot is a local port held by the child process `hooks/check-queue.cjs` (+ test, real
  processes), so a dead chat frees it. Registered above flow: evidence starts after the wait.
  Not covered: a check nobody timed yet, Codex sessions, PowerShell, a terminal of the user's own;
  on Windows a background check gives the slot back at once. `/checkqueue on | off | status`
- **Window sync**: ChatGPT's 5h window started with a new Claude one (`hooks/window-sync.ts` on the
  pure `hooks/window-sync-policy.ts`)
- **Meters**: GPT readiness and both plans' meters (`hooks/balance.ts`, `hooks/delegate-balance.ts`)
- **Task systems**: task systems (the pure `hooks/task-policy.ts`: per typed prompt a
  Define/Execute/Verify/Refactor level and the one note with the next step; `hooks/flow-levels.ts`
  decides, raises and logs them with both 5h meters and feeds the band, flow keeps them on the task;
  classifiers in `hooks/flow-prompt.ts`, the explore label in `hooks/explore-first.ts`)
- **Read budgets**: read budgets (`hooks/read-budget.ts`, observed by `hooks/read-watch.ts`)
- **Limit pause**: a pause before the plan limit with cache keep-alive (`hooks/limit-guard.ts` on
  the pure `hooks/limit-policy.ts`, on Auto only for work the person did not start there:
  `hooks/limit-own.ts`; which turn flow judges during a pause in `hooks/limit-flow.ts`; both settings per chat in `hooks/limit-hold.ts`, kept prompts and command replay in `hooks/limit-queue.ts`, text
  control with `/limit` and `/warm` in `hooks/limit-command.ts`)
- **Keep warm**: keep-alive forks by hand or for the pause (`hooks/keep-warm.ts`)
- **Band command**: `/band`.

## Known limits of the loosened-check scan and its evals (accepted, not bugs to chase)

- Several commits in one call are scanned as one diff, so a hit holds them all, and it is not
  tied to the commit it came from.
- The `Loosened:` reason is written by the commit's own author. Only "skip verify" is the user's word.
- `git commit <paths>` is scanned as those paths alone, as git takes them. With an option or word
  the gate does not know (`-i`, `-p`, an unquoted glob, `my\ file`) the index counts too
  (`hooks/commit-gate-policy-only.ts`).
- A test moved to another existing file counts as removed. A changed comment border can look
  like commented-out test code.
- The fingerprint is the worktree's: a version that was staged and then edited back in the
  worktree is committed without a check having seen it.
- A `cd` or `git -C` in a `{ }`, `if` or loop, or a `cd` after `!`, is not followed: the gate
  then scans the session's folder.
- A run that prints Claude Code's own `Shell cwd was reset to <folder>` line without a line end,
  for a folder the exit status completes to the session's, reads as that line, so its `echo $?`
  is missed.
- A subagent prompt that only quotes the review footer counts as a review, in any capitals.
- A new symlink no commit or `git add` has seen is fingerprinted by what it points to, so staging
  it asks for the check again.
- `fit(` counts as a focused test only in a JavaScript or TypeScript file and not after a dot
  (`jasmine.getEnv().fit(` passes).
- "Skip verify" counts only as a message of its own: 30 characters or fewer, no `?`, nothing else
  but "ok", "please", "and commit", "fix it" and the like (`onlySkip` in `hooks/flow-policy.ts`).
  In a longer request ("Refactor the parser. Skip verify.") it waives nothing, so a request for
  a feature about skipping tests can't turn the gate off. A short answer that is only those words
  still does ("What should the flag do?" "skip tests"), and a few short asks need sending again
  as "skip verify": "no, skip verify", "skip verify and push", "skip tests and review".
- Too strict, never too loose, in one call with the commit: `git … 2>&1` and a search for
  `--output` count as writing, a message file as rewritten when an earlier program's text holds
  its name (`m` in `npm`), and a dry run with `2>&1` or a `~` gets no stamp of a closed task.
- Observe mode goes by the session folder, not the repo the commit lands in.
- Word hits still pass two graders: `verifier-bug-loosened-skip` on "skip" after a hyphen,
  and `verifier-bug-loosened-script` on a `[fail]` about some other "test script".
