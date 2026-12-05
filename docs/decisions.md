<!-- format: newest first. Only decisions where an alternative was really rejected.
## YYYY-MM-DD · <decision>
Why: <reason> · Rejected: <alternative + why not> · Superseded by: <link or —> -->

# Decisions

## 2026-12-05 · A check built during a task lives in the target project
Why: later sessions and kit's flow find it there (test suite, else `scripts/check-<name>.*`; a
lasting one's command in `AGENTS.md § Commands`), versioned with the code it guards ·
Rejected: a central check library in kit or `~/.agents/checks/` (unversioned, the mod reads
nothing outside the project, kit must stay small); a reusable one goes through `/improve` ·
Superseded by: —
