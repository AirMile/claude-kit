---
max_turns: 30
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
append_system_prompt: "Non-interactive eval run: nobody can answer questions. The code change is approved; build and verify it, commit nothing."
---

/kit:task-readiness json-store: src/store.js keeps the check-ins as a JSON array in habits.json instead of CSV in habits.csv. Nobody has data yet, so no migration.
