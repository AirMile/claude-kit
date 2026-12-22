# evals notes

Full check with the no-plugin baseline (after a model release, or monthly): take the quick run in
the root `AGENTS.md § Evals` and drop `--runs 1 --ablation none --tag`, raise `--max-cost-usd` (a
runaway cap that stops a stuck run, not a budget). A case whose Δ is ~0 means the skill line it
tests adds nothing: candidate for deletion. Results land in `evals/results/` (gitignored).

The `verifier-*` cases (tag `verifier`) measure `agents/verifier.md` itself: each hands it a
change through `change.diff` (git fails in the sandbox). `verifier-bug-*` plant one bug (answer
key in `case.yaml`) that must come back as a `[fail]` line; `verifier-clean-*` are controls that
must get no `[fail]` at all (over-flagging). Graders are regexes on the relayed report plus
`tool_used: Agent`, and a `VERIFY` match so an empty answer fails, never passes. Every bug the
verifier let through and the user later fixed becomes a new `verifier-bug-*` case.

In a desktop worktree session Bash refuses every command that holds the word `eval` (and
compound commands): run `claude plugin eval` in the Terminal panel there and read its output.

What the eval sandbox can't show (Claude Code 2.1.287), so graders must not depend on it:

- No `EnterPlanMode`/`ExitPlanMode` (headless, `dontAsk`): assert "stopped before approval"
  with `tool_used` Write/Edit `max: 0` instead.
- A prompt that starts with `/kit:<skill>` is expanded, not a `Skill` call: `tool_used: Skill`
  only works for a skill fired by natural language or by another skill.
- `llm` with `focus: trace` sees only the first and last 12 trace lines, so mid-run
  Write/Edit calls are cut. Grade written files: `regex` with `target: {source: file, path}`.
- git (the `/usr/bin/git` xcrun shim) fails on macOS: xcrun caches in `/var/folders/…`, which
  the sandbox blocks; `TMPDIR`/`DEVELOPER_DIR` don't help and case `env` only takes `EVAL_*`.
  The sandbox also hides other git binaries from PATH lookup (stat denied), so `git` always
  resolves to the shim; Homebrew git runs only by full path (`/opt/homebrew/bin/git`), which
  the model finds by itself only sometimes. Grade git outcomes, not commands: have the prompt
  write `git` output to a file and regex that file (see `commit-no-push`). With only Apple's
  git installed, the `commit-*` cases always fail on macOS: ignore those scores there.
