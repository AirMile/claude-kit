---
name: setup
description: Set up or migrate a project for kit (AGENTS.md, docs/, scaffold). Use with /setup.
disable-model-invocation: true
argument-hint: "[nothing | idea for a new project]"
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/migrate-v1.js" *), Bash(node "${CLAUDE_SKILL_DIR}/scripts/detect-tools.js" *), Bash(node "${CLAUDE_SKILL_DIR}/scripts/check-env.cjs" *)
---

# Setup

Makes a project kit-ready: a root `AGENTS.md` and the `docs/` files the other skills read. Re-running fills
gaps and repairs drift. Run it from the main checkout: every worktree needs its files.

## 0. Detect the situation

Check, in one Bash call: `pwd`, `git rev-parse --is-inside-work-tree`, `AGENTS.md`, `CLAUDE.md`,
`.claude/CLAUDE.md`, `CLAUDE.local.md` (symlinks, root files linking to them such as `CODEX.md`,
their `git status`; the three Claude files also in every parent directory, `~/.claude/CLAUDE.md`
excluded), `docs/product.md`, `docs/roadmap.md`, `docs/decisions.md` (a `migrating` or `migrated
from v1` line?), `.project/`, `git worktree list`, any source files / package manifest,
`.gitignore`, and which subfolders hold a `.git` or a manifest.

| Situation                                                                        | Route                |
| -------------------------------------------------------------------------------- | -------------------- |
| No git, no manifest; cwd is `$HOME`, `/`, a projects or chat folder              | **N. New folder**    |
| `.project/`: a `migrating` line, or no `migrated` line, product.md or roadmap.md | **C. Migrate v1**    |
| No source files, no `docs/product.md`                                            | **P. Product first** |
| No source files, `docs/product.md` exists                                        | **A. Scaffold**      |
| Otherwise                                                                        | **B. Onboard**       |

## N. New folder

1. Ask the project name (open question; the arg as idea hints a name). Path: `<cwd>/<kebab-name>`;
   cwd is `$HOME` or a chat folder (the desktop app's throwaway one, no project) →
   `~/Projects/<kebab-name>`, named in the question (no `~/Projects` → ask where). Taken and not empty → ask another.
2. `mkdir -p` it and `git init` there.
3. Move the session: `mcp__ccd_directory__change_directory` (desktop) moves it when this turn
   ends → tell the user to send `/setup` (plus the idea) there. Tool missing (CLI) → print
   `cd <path> && claude`, then `/setup`. Stop: never write project files outside the session.

## P. Product first

Empty folder: invoke the `kit:product` skill (Skill tool) with the arg as the idea. It interviews,
then writes `docs/product.md` and the backlog with `scaffold` first. Cancelled → stop.
Written → continue here with **A** (don't stop at its report).

## A. Scaffold (greenfield)

1. Read `docs/product.md` → **Stack**. Missing or vague → one AskUserQuestion with 2-3 concrete
   stack options (recommended first), then write the choice back into `docs/product.md`.
2. Not a git repo → `git init`.
3. Scaffold with the stack's official generator, non-interactive flags (look them up with
   context7; don't guess). It refuses a non-empty folder → generate into a temp dir and move
   the files in; never pass `--overwrite`/`--force`.
4. Add the test runner the stack expects if the generator didn't (one, not a menu).
5. Boot the dev server once to confirm it works; a native desktop app (no server or port) →
   start it and check its window exists. Stop only the process you started.
6. A `scaffold` backlog item → complete it after the user confirms. Continue with **B**.

## B. Onboard

1. `node "${CLAUDE_SKILL_DIR}/scripts/check-env.cjs" .` (read-only) lists the drift (`guess` lines: read them first). An `AGENTS.md` there →
   also read its rules against the code. Show per line before → after: a false or derivable one goes, one for a single folder moves to its
   `AGENTS.md`, a dead command or path is corrected; then one AskUserQuestion: Apply (Recommended) / Pick / Leave (also on no answer). In **C** it joins the preview instead; a symlinked `AGENTS.md` first gets 3's yes.
   Read the manifest(s), scripts, lint/format/test config, and `git log -15 --oneline`. Run
   `node "${CLAUDE_SKILL_DIR}/scripts/detect-tools.js" .` (read-only): its lines are what the
   project evidently has; they fill `## Commands`, nothing it doesn't show. Existing lines stay; only
   missing keys are filled (a `Lint` or `Typecheck` line counts as `Lint / typecheck`). Several `##` blocks (a monorepo) → one line per key per folder, as `cd <folder> && <cmd>`. kit's gate wants every `Test`/`Lint`/`Build` command that stands alone on medium and heavy work: put an optional one in parentheses or after a label (`e2e: …`).
2. Write `AGENTS.md` (aim for ≤ 100 lines) from `${CLAUDE_SKILL_DIR}/references/agents-template.md`,
   filling only what you verified. Unknown → omit the line, never a placeholder. Hand-written content stays
   (but for 1's yes): add only the sections it lacks. A symlinked `AGENTS.md` → never write through it: get 3's yes first.
3. **No `CLAUDE.md`**: Claude Code reads `AGENTS.md` (root and nested) natively only when no
   `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` exists here or in a parent directory (`claude-md-and-agents-md` in `~/.claude/settings.json` loads both: then recommend Keep).
   In the project: show what moves into `AGENTS.md`, what is dropped and any uncommitted change
   in a file that goes, then one AskUserQuestion: Move and delete (Recommended) / Keep. Delete
   only on that yes (C's preview counts for the files it names); `CLAUDE.local.md` is usually
   untracked, so gone for good. Kept, or no answer → the files stay and the report says
   `AGENTS.md` won't load (not with that setting). In a parent directory → report its path, never edit it. A symlink
   between the two → one real `AGENTS.md` with the content as it is now; other links to a file
   that goes (`CODEX.md`, `GEMINI.md`, `.cursorrules`) → point them at `AGENTS.md` first.
4. `docs/decisions.md` missing → create it with its format header (below); never overwrite. No `docs/specs/`: `/task-readiness` makes it.
   `.project/backlog.json` with open items the backlog lacks (not saved earlier) → offer **C** 3.
   **Backlog**: fill `AGENTS.md § Backlog` by `${CLAUDE_PLUGIN_ROOT}/skills/product/SKILL.md` § The backlog (also its `docs/roadmap.md` offer).
5. `.gitignore`: no line may hide `AGENTS.md` or `docs/` (show it, then remove). Add `.claude/worktrees/`.
6. **Less to read**: checked-in generated or vendored code (`vendor/`, `*.generated.*`, a
   committed `dist/`) → `permissions.deny` `Read(./**/<dir>/**/*)` in `.claude/settings.json`.
   An LSP plugin for the main language in `claude-plugins-official` → suggest it, don't install. **New copies**: code in another language than JS/TS (fallow's) → copy `${CLAUDE_SKILL_DIR}/scripts/check-copies.cjs`
   to `tools/` or `scripts/` (whichever is there, else `scripts/`) and run it with `node`; exit 0 → add that command to
   `Quality:`, after what is there (`--exclude <path>` for vendored code). There already and different → show the diff, ask.
7. **Git** for `AGENTS.md § Git`: what `AGENTS.md` already states (e.g. "straight on main, no
   pull requests") is the answer; ask only the rest, in one AskUserQuestion. Workflow: Branches
   (Recommended for parallel sessions or a host that deploys the default branch) / Trunk (one
   session at a time, commits straight to the default branch). Land, how finished work goes in: Merge + push (Recommended solo) / Pull request (team, or CI to watch).
8. **Parallel sessions**: write `.worktreeinclude` with the gitignored files a fresh worktree
   needs: `.env*` that exist and files the development and build config loads (`git check-ignore`).
   `.claude/launch.json` exists → set `"autoPort": true` on the dev server (the desktop app then
   passes a free port as `PORT`). A local database → fill the database line in `AGENTS.md § Git`.
9. Report.

### docs/ format headers

`docs/decisions.md`:

```markdown
<!-- format: newest first. Only decisions where an alternative was really rejected.
## YYYY-MM-DD · <decision>
Why: <reason> · Rejected: <alternative + why not> · Superseded by: <link or —> -->

# Decisions
```

## C. Migrate v1

First run `node "${CLAUDE_SKILL_DIR}/scripts/migrate-v1.js" .` (read-only): it prints the open
backlog items in full, the product source's path, conventions, strongest learnings per target
`AGENTS.md`, a CLAUDE.md summary with its links, and what in `.project/` it did not read; work
from it, not the JSON. Exit 2 → a file is broken: show it, stop. No writes before step 7's yes.

1. **CLAUDE.md** → keep only content that is not derivable and not template (project rules,
   runbooks, pitfalls) for `AGENTS.md`. Drop `## User Preferences`, `## Project`, `## Project
Context`, the GENERATED marker, `{{…}}` placeholders, `.project/` rules, Frontend Edit Rules.
2. **Product** → read `.project/project-seed.md` → `docs/product.md` in the `product` skill's format.
3. **Backlog** → the script's items go to the backlog of **B** step 4 with their whole text,
   phase and order (`after`); one the backlog already holds is skipped. Drop v1-only items
   (re-running v1 manual tests, `.project`/worktree tooling).
4. **Conventions** → the project's own rules to `AGENTS.md` § Conventions; drop what only
   points at v1's shared rules.
5. **Learnings** → at most ~15 that pass the `lessons` criteria, in the `AGENTS.md` the script
   grouped them under. Drop v1-pipeline ones; merge duplicates (often stored twice, two languages).
6. **Old worktrees** (v1's in `git worktree list`, never the desktop app's in `.claude/worktrees/`):
   per worktree show branch, uncommitted files, unmerged commits, last commit date; ask Keep /
   Remove (only when nothing unmerged or uncommitted matters); removal waits for step 7's yes.
7. **Preview**: run **B** step 1 and settle **B** 4's backlog place and **B** 7, then show the
   proposed `AGENTS.md` and `docs/product.md`, what is dropped, backlog items (add or skip), what
   **B** 5-8 change (`.gitignore` lines too) and every file to be removed (its uncommitted changes
   too) or repointed, by name; one AskUserQuestion: Write (Recommended) / Adjust / Cancel.
8. Then write: first `<!-- migrating from v1 <date> -->` at the end of `docs/decisions.md` (one
   there already → keep it; new file → **B** 4's header), so an interrupted run resumes **C** and
   adds only what is missing. Then the previewed `docs/product.md` and `AGENTS.md` (a real file,
   its text wins over **B** 2-3; repoint the links, delete the Claude files), **B** 4-8, 6's
   removals. `migrated` replaces `migrating` last, only once those files exist and no link
   dangles; backlog items that were not saved → the report names them (**B** 4 offers them
   again). **B** 9. Leave `.project/` untouched: omitted learnings and `Not in this report` live only there.

## Report

The route; what happened to `AGENTS.md` (lines) and any `CLAUDE.md`; drift fixed and left; the `docs/` files created;
what was migrated (v1); the git workflow and `.worktreeinclude`; denied paths, an LSP plugin, the copy check;
desktop settings to set by hand (Settings → Claude Code: branch prefix; auto-archive after PR
merge with `Land: pr`); a Godot project without checks → `/verify-kit`; next: `/product` without product.md, else `/task-readiness <item>`. Do not commit; offer `/commit`.
