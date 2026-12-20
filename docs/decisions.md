<!-- format: newest first. Only decisions where an alternative was really rejected.
## YYYY-MM-DD · <decision>
Why: <reason> · Rejected: <alternative + why not> · Superseded by: <link or —> -->

# Decisions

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
