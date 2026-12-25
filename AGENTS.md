# kit

Claude Code plugin (`.claude-plugin/plugin.json`, name `kit`), also installed in Codex
(`.codex-plugin/plugin.json`, same version). Successor to `claude-config` (v1), built to stay small. Skills run
as `/kit:<skill>` (or bare `/<skill>` when unambiguous).

## Layout

- `skills/<name>/SKILL.md`: one workflow per skill; `task-readiness` is the core skill
- `agents/verifier.md`: fresh-context verify subagent used by `task-readiness`
- `hooks/hooks.json`: push-guard (PreToolUse) + format-on-save (PostToolUse, only with a Biome
  or Prettier config in the project; `hooks/codex-hooks.cjs` shares its `formatCommand`);
  `hooks/push-guard.test.cjs` and `hooks/format-on-save.test.cjs` are their regression tests. Its `modules` names `hooks/register.tsx`,
  the kit mod (Claude Code 2.1.287+): compaction, pins, the band, model and effort per prompt,
  flow with its verify, commit and plan gates, the checker guard, `mcp__kit__delegate` and
  `mcp__kit__run_task`, the limit pause, the check queue. Which file does what, and the accepted limits of the
  loosened-check scan (not bugs to chase): `hooks/README.md`; a new or renamed file → update
  its line there. Pitfalls: `hooks/AGENTS.md`
- `hooks/codex-hooks.json` (declared in `.codex-plugin/plugin.json`) → `hooks/codex-hooks.cjs`: push
  guard, format-on-save (also `apply_patch`) and, at session start, `hooks/codex-context.md`:
  how Codex reads the skills' Claude terms (AskUserQuestion, plan mode, `${CLAUDE_SKILL_DIR}`,
  the verifier, `mcp__*` tools). Skills stay worded for Claude; a new Claude-only term in a
  skill → map it there. `hooks/codex-hooks.test.cjs` also checks both manifests' versions
- Skill Feedback inbox: `~/.agents/kit/feedback.md`, one Markdown line per point (format in its
  header), written by the model in any project and read by `/improve`. No script
- `skills/obsidian/SKILL.md`: the user-facing side in the Obsidian vault (notes, a Todoist view
  note, the `docs` link from the vault to the repo, the manual test note in
  `references/manual-test.md`, the `Vault auto:` standing yes); `hooks/session-vault.cjs`
  (SessionStart, + test) reports a missing folder, docs link or view note (when `§ Backlog`
  names a Todoist project) in one line, silent when all is fine or no Obsidian folder is named
- `skills/later/SKILL.md`: what the user says is for later (a thing to do, a fact to keep) goes
  to the place that exists for it: the backlog or the Todoist Inbox, `AGENTS.md` (through
  `lessons`), the vault (through `obsidian`). It adds no store; the user's own words to keep
  something are the confirmation those places ask for
- `skills/cloud-run/SKILL.md`: where a long unattended run goes, a cloud session or this machine.
  The cloud needs the user's yes: per run, or `Cloud runs: auto` in their own global instructions
- `skills/<name>/scripts/`: deterministic helpers (commit: `staging-check.js`, setup:
  `migrate-v1.js` and `detect-tools.js` (+ test: Test/Lint/Build/Security/Quality from manifests), `check-env.cjs` (+ test: drift in a project's AGENTS.md, its commands and shadowing Claude files; also a SessionStart hook, `--hook`) and `check-copies.cjs` (+ test: code copied since the default branch, any language), a template the skill copies into a project, scan: `seo-facts.js`, prospects: `site-facts.js` (+ test), pitch: `page-facts.js` (+ test: years, roles and links of a prospect's pages, `--check` for quotes), design-page: `craft-check.js` (+ test; evaluated in the page, like audit's `references/page-check.js`), perf: `gpu-cost.js` (+ test; GPU cost and pixel comparison in its own Chrome, Apple Silicon only, exit 3 elsewhere), verify-kit: `check-godot.cjs` (+ test) and `check_visual.gd`, templates the skill copies into a Godot project, codex: `codex-status.js`), called via `${CLAUDE_SKILL_DIR}` and allowed in the
  skill's `allowed-tools`
- `rules/frontend.md`: path-scoped user rule; plugins can't ship rules, so it is symlinked to
  `~/.claude/rules/frontend.md` (see README)

## The project contract the skills share

Skills never share code or a `shared/` folder. They share **files in the target project**
(`AGENTS.md`, `docs/…`), each with its own format in a `<!-- format: … -->` header. Which files,
which skill writes and reads each, and where to change a format: `skills/AGENTS.md`, read it
before changing what a skill reads or writes.

## Budgets (hard)

- `SKILL.md` ≤ 150 lines (`task-readiness` ≤ 120); max 2 files in `references/`
- No `shared/` directory, no JSON state files
- Scripts only for deterministic checks or conversions with fixed output (Node, so they run on
  macOS and Windows). Never for reading/editing spec files: those are small and the
  model handles them; a script there is how v1 regrew
- Hooks and scripts must work on Windows too (e.g. `npx` is `npx.cmd` there)
- The mod (`hooks/*.ts*`) costs no context (it runs as code), so no total line budget: one
  purpose per file, ≤ ~300 lines each (larger → split). It reads only specs (`Status` +
  criteria), `AGENTS.md § Commands` (flow: which commands and kinds of check a task must pass; guard: `Protected:` globs), the title of `docs/product.md` and read-only git state,
  plus `organizationType` from the login's `~/.claude.json` (`hooks/plan.ts`); it writes only
  `$.store` (pins among it). It starts Codex only for `mcp__kit__delegate`,
  `mcp__kit__run_task` and the window-sync ping: what a writing run changes is Codex's work, in
  Codex's sandbox, reviewed by the chat. It starts Claude Code itself only as
  `claude -p /usage --safe-mode` (no model run) for the weekly Fable limit (`hooks/fable-usage.ts`).
  The only other commands it runs for the chat are the
  check argvs the chat passes to `run_task` (as the user, after the permission prompt) and its own
  `hooks/check-queue.cjs`, which holds the slot for a heavy check (`KIT_CHECK_QUEUE` in the
  chat's environment meanwhile). Flow reads the
  chat's own tool calls (Edit/Write, Bash), subagents' answers and read-only git state (`ls-files`,
  diff, `hash-object` without `-w`), and holds a turn's end; it writes only `$.store` (its
  open task per session, a 14-day log).
  `claude plugin test .`
- A rule that needs a second paragraph of exceptions is a sign to cut it, not to extend it
- Check: `wc -l skills/*/SKILL.md`

## Backlog

- The backlog is the Todoist project `claude-kit` (the newer one, not `Claude-Kit`; sections
  `Nu`, `Hierna`, `Ideeën`). Do not keep a list in the repo.
- Notes for the user: the Obsidian folder `~/Documents/Vault/Projects/claude-kit` (its `docs`
  links to this repo's `docs/`).
- Add items only after the user confirms; complete one only after the user confirms.
- Backlog auto: start

## Git

- Land: merge

## Conventions

- Skill and agent files: English. Runtime output follows the user's language setting.
- Lean on native Claude Code features (subagents, `/simplify`, `/security-review`,
  AGENTS.md loading) instead of rebuilding them.
- Never push without the user's OK (`hooks/push-guard.cjs`), except a plain push in auto mode (a force push still asks).
- Validate after edits: `claude plugin validate .`, `node hooks/push-guard.test.cjs`,
  `node hooks/format-on-save.test.cjs`, `node hooks/check-queue.test.cjs`,
  `node hooks/flow-print.test.cjs` and `node hooks/codex-hooks.test.cjs`. At the root that
  validate only checks `marketplace.json`, never the mod: for hooks, copy
  `.claude-plugin/{plugin.json,types}`, `hooks`, `skills`, `agents` to a scratch dir and
  validate there. `node hooks/fixtures-shellcheck.test.cjs`
  (shellcheck on `evals/*/fixture.sh`; skips when `shellcheck` isn't installed). The local CLI
  install reads this folder directly, uncommitted work included: a new session uses edits. A
  release (Codex, claude.ai) still bumps `version` in both `plugin.json` files. The desktop app
  can load the claude.ai copy (marketplace `claude-kit`, from GitHub) instead; updating it is
  manual: after a push the user presses **Check for updates** in the plugins section of
  claude.ai (Add › Manage marketplaces) and starts a new session.

## Evals

`evals/<case>/` holds `claude plugin eval` cases (fixture.sh + case.yaml + prompt.md + graders),
tagged per skill. Runs are non-interactive: test routing, files, tool calls and safety rules,
not flows that need a human answer. Quick run (1 run, one skill; what `/improve` uses):

```bash
claude plugin eval . --trust-plugin --scaffold --allow-tools Bash Write Edit \
  --runs 1 --ablation none --no-publish --threshold 0 --max-cost-usd 3 --tag <skill>
```

Every fixed behaviour bug gets a regression case first (see `skills/improve`). Eval reports and
summaries never name dollar or cost figures (the user is on a subscription): give passes, fails, Δ
and the number of runs. A case's Δ only counts after at least 3 runs; the quick run's `--runs 1` is
a smoke test. The full check, the `verifier-*` cases and what the eval sandbox can't show:
`evals/AGENTS.md`, read it before writing or grading a case.
