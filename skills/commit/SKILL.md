---
name: commit
description: Stage safely and write a conventional commit message, optionally push or land finished work on a branch that goes live. Use with /commit, or when the user asks to commit, push or take finished work live; never on its own initiative.
argument-hint: "[extra context | feature=<slug>]"
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/scripts/staging-check.js")
---

# Commit

## 1. Pre-flight

One Bash call: `git status --porcelain`, `git diff --stat`, `git diff --cached --stat`, and
`git rev-parse --git-path rebase-merge --git-path rebase-apply --git-path MERGE_HEAD --git-path
CHERRY_PICK_HEAD`, then `ls` those paths (in a worktree `.git` is a file, so never `ls .git/…`).

Stop with one line when: no changes and nothing asked to push or land (a clean tree with
commits to push → straight to § 6) · rebase/merge/cherry-pick in progress (say which, and how to
continue or abort).

Read the full diff only when the stat is under ~1500 changed lines; above that, work from the
stat plus targeted reads.

## 2. Staging safety (always, before staging anything)

Run `node "${CLAUDE_SKILL_DIR}/scripts/staging-check.js"` (from anywhere in the repo). Exit 0 →
nothing to handle. Exit 1 → act on each line:

- `BLOCK <path>` (secret file) → never stage it; tell the user. Already in history (`git log -1
-- <path>` prints a commit) → also: rotate the secret and `git rm --cached` it.
- `WARN <path>` (large, binary, critical file deleted) → AskUserQuestion per group before
  staging those paths, unless the user already approved exactly those paths this session
  (e.g. assets in `/convert`'s plan): then stage them and name them in the report.
- `IGNORE <pattern>` (untracked files .gitignore should cover) → offer to add the patterns
  (Add all (Recommended) / Skip); added → stage `.gitignore` with this commit.

Also ask when the diff changes `.gitignore` so that tracked files become untracked (suggest a
separate `chore:` commit).

## 3. Branch and group

On the default branch with a commit (`git rev-parse HEAD`): `AGENTS.md § Git` says `branches`,
or has no `Workflow` line and most of the last 20 `--first-parent` commits are merges or end in
`(#n)` → AskUserQuestion first: New branch `<type>/<scope>` (Recommended; `git switch -c`
first) / Commit on <default>. Anything else → commit on the default branch without asking.

Group changed paths by concern (directory + kind of change). Don't read diffs for this.

- **1 group** → stage it.
- **2+ groups** → split: stage and commit group by group with whole files; afterwards
  `git status --porcelain` must be empty of the grouped files. Ask (Split into N commits
  (Recommended) / One commit) only on a bare `/commit` that the history doesn't decide (the last
  20 subjects commit such a change apart, e.g. `chore: bump …` → split).
- **A file carries two concerns** → its groups become one commit, the body names both; other
  groups still split. Don't hand-split hunks.

`feature=<slug>` mode: one commit with the code and the spec; skip the split question.

Staging when nothing is staged: stage the group(s) directly; the user asked to commit. This
session wrote some changes and other changed paths it never touched (a peer session, the
user's editor) → stage only its own paths and list the rest under `left`. A file both changed →
AskUserQuestion: Leave it out (Recommended) / Commit it whole (body names the other change).
Already staged by someone else → commit only what's staged, and say what was left out.

## 4. Message

Detect the repo's convention once: count the last 20 subjects (`git log --pretty=%s -20`)
matching `^[a-z]+(\([a-z0-9-]+\))?!?: `. 13+ → Conventional Commits. Otherwise mirror the
dominant style you see (ticket prefix `ABC-123: `, `[TAG] `, or plain imperative).

Conventional: `<type>(<scope>)!: <description>`, then a body that says why, not what.

- Scope: the module, or the slug in `feature=<slug>` mode.
- Header ≤ 72 chars, lowercase start, imperative, no period, no emoji. English always.
- Body unless the change is self-evident: why it exists, the alternative rejected and why, any
  constraint a future reader would trip over. Later sessions find it with `git log`, not by default.
- Branch name contains `ABC-123` → use it per the repo's style.
- Verification stamp, every commit of the run, any track: after staging, run
  `git commit --dry-run --short` once; the kit mod answers with a `Verified: …` line (e.g.
  `Verified: verifier+tests`, `Verified: none (waived: skip verify)`). End the message with a
  blank line and that line, as given; never re-run checks for it. No such note (no kit mod) →
  `Verified: none (no kit evidence)`.

## 5. Confirm and commit

- User invoked `/commit` and didn't say "just commit" → show the message, AskUserQuestion:
  Commit (Recommended) / Edit / Cancel. Each commit of a split gets its own confirmation unless
  the user approved the whole list at once.
- `feature=<slug>` mode, or the user's request already said to commit → commit without asking.
- No AskUserQuestion (non-interactive run) → any ask in this skill takes its (Recommended)
  option when the request said to commit, never pushes; else show the message and stop.

**Commit gate hold** → rerun what it names, bare (a piped run never counts); only the user waives
it. **Hook failure** → show the output; fix the cause and create a **new** commit (never amend
after a failed commit). Skipping hooks (`--no-verify`) only on the user's choice. Amend only when
the user asks **and** the last commit is unpushed **and** made in this session.

## 6. Push

`feature=<slug>` mode (only when the user typed it themself; "commit this" is a plain commit)
lands the finished work as the project chose: typing it is the ask a flow note's "push nothing"
waits for. Otherwise never push unless the user asked for it in this request, or answers yes now.
Before any push, `Land:` too: `git fetch <push remote>`, then `git log --oneline <target>..HEAD`
(new branch: `<push remote>/<default>..HEAD`); a commit there this session did not make → name it
(hash, subject) and push only after the user OKs those too.

**Going live** (before any push below that puts commits on a default branch a host deploys:
`vercel.json`, `.vercel/`, `netlify.toml`, `fly.toml`, `render.yaml`, or `AGENTS.md` says so):
`git fetch`; `Test`, `Lint / typecheck` and `Build` from `AGENTS.md § Commands` green on the
code that goes out; then scan what goes out (`origin/<default>..HEAD`, after the merge when
there is one): new migration files the deploy does not run itself, env var names missing from
`.env.example`, changed host or runtime config, a changed lockfile (new packages, major bumps;
run `Security:`, where only packages this range added or bumped count). A red check → stop, unless
it fails only on a missing env var or file and the range touches nothing a build reads (`docs/`,
`AGENTS.md`): skip it, say so. Something must happen first → name it with how, and the rollback
(the previous commit; Vercel: promote the previous deployment), and ask before pushing, also in
`feature=<slug>` mode. Clean → no extra question; the report says it went live. After the push:
the production URL from `AGENTS.md` answers 200 once the host deployed; a site's first go-live
with `docs/seo.md` or an indexing switch → the switch is on, `robots.txt` allows, `sitemap.xml`
answers 200. A version bump, changelog entry or tag only when the user asks: tag the merged
`origin/<default>`, never the branch tip. Never publish to a registry without a separate OK.

- **`feature=<slug>` mode** → `Land:` in `AGENTS.md § Git`, without asking. Missing → one
  AskUserQuestion (Merge into <default> + push / Push + PR), then write `- Land: <merge | pr>`
  under `## Git` so the next run doesn't ask.
  - `merge`, feature branch: `git fetch`; merge `origin/<default>` into the branch (conflicts:
    decisions/AGENTS.md keep compatible additions of both sides, drop duplicates and what a
    `Superseded by:` or newer rule replaces, never leave two contradicting rules (ask only if
    the choice is open), and skim the merged diff of those files even without conflict;
    lockfiles/generated take `<default>`'s side then reinstall/regenerate, others resolve or
    stop; it brought commits → install when a lockfile changed, run the suite again);
    `git push origin HEAD:<default>`. In the main checkout also `git switch <default>`,
    `git merge --ff-only <branch>`, `git branch -d <branch>`.
  - `merge`, default branch (trunk): push it.
  - `pr`: push the branch, then `gh pr create` with a title from the commit(s) and the spec's
    Goal and criteria as the body (a PR is open already → the push updates it). No `gh` → push
    only and say so.
- **Asked to push to the default branch from a feature branch**, no `feature=`: the `merge`
  steps above without `git branch -d`; remove no branch or worktree unasked (`.env` goes too).
- **Feature branch, plain `/commit`**: Push + open PR / Push only / Not now (`Land: pr` →
  recommend the PR, `merge` → Push only).
- **Default branch, plain `/commit`**: Not now / Push, no recommendation (the user decides).

The push-guard hook blocks unconfirmed pushes; after the user confirms (or `Land:` lands it), run
`KIT_PUSH_OK=1 git push` (PowerShell: `$env:KIT_PUSH_OK=1; git push`; add `--set-upstream
origin <branch>` on a first push).
Rejected → sync with the default branch first; no remote → `merge` lands locally only (main
checkout), `pr` stops; say so.

Report: one line per commit (`<hash> <subject>`), the branch and whether it was pushed, merged
or has a PR, every pushed commit this session did not make, and every changed file left out.
