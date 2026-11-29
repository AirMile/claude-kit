<!-- format: kit spec. Status: defined → building → verifying → manual → done.
Criteria are checked [x] when built AND verified. -->

# exact-gate

Status: done
Backlog: —
Design: —

## Goal

A medium or heavy task is verified only when the commands `AGENTS.md § Commands` lists passed on
the latest code. Another run of the same kind (ESLint alone, one test file) no longer stands in.
Step 1 of five from the 2026-11-29 quality review (Fable, GPT Astra).

## Acceptance criteria

- [x] When the `Lint` line names `npm run check`, a passing `npx eslint .` leaves it open and
      the hold names it; when the `Test` line names `npm test`, one test file does not stand
      in either — check: `claude plugin test .`
- [x] Every command on a `Test`/`Lint`/`Typecheck`/`Build` line that stands for itself is wanted;
      one in parentheses or after a label (`e2e: …`) is optional, as is a later one followed by
      words (the one a line opens with counts when flow knows it); a placeholder is never
      wanted — check: `claude plugin test .`
- [x] A listed command flow did not recognise (`npx fallow audit`, `npm --prefix app test`)
      counts as a check when run as written — check: `claude plugin test .`
- [x] Env assignments, redirects, `; echo exit=$?`, `npx`, `npm run test` for `npm test` and a
      `cd` into the folder it belongs to stay the same command; other arguments or another
      folder do not — check: `claude plugin test .`
- [x] A command red before the first edit counts while its failure is unchanged, also with two
      commands of one kind; a failing run of several listed commands credits none — check: `claude plugin test .`
- [x] `mcp__kit__run_task` check argvs count the same way — check: `claude plugin test .`
- [x] Light tasks, projects without `## Commands` and tasks stored earlier behave as before —
      check: `claude plugin test .`
- [x] The verifier fails an unexplained new suppression, skipped or removed test, or loosened
      rule or check command — check: read `agents/verifier.md`

## Out of scope

- `Quality:` and `Security:` in the gate (still `verify-evidence`'s decision).
- A script that stops early (`eslint && fallow audit` inside `check`): the project's script,
  step 2. Fallow config, hooks, CI and a `/quality` skill: steps 2-5.

## Handoff

Built and verified, uncommitted on `feat/exact-gate`. Noted limits: a script that stops early
(step 2); an unquoted `cd` or `pushd` used as an argument hides the run's folder (existing
`commandDir`); `mcp__kit__run_task` runs at the root, so a `cd` command is not credited there.

## Verify

Baseline 2026-11-29: `claude plugin test .` 645 pass / 0 fail, push-guard 20/20, codex-hooks
10/10, shellcheck 32 fixtures, plugin validate passes.
Final 2026-11-29: `claude plugin test .` 663 pass / 0 fail, the three node tests and plugin
validate pass, `tsc` shows the same error count as untouched HEAD. Review (Gemini): fail on
two P1s, fixed; re-review of the fix: pass.
