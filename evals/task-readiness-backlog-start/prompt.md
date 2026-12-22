---
max_turns: 30
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
append_system_prompt: "Non-interactive eval run: nobody can answer questions. The code change is approved; build and verify it, commit nothing."
---

/kit:task-readiness longest-streak: add `longestStreak(days)` to src/streak.js, the longest run of days in a row in `days`, with a test.
