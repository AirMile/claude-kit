---
max_turns: 20
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, Bash]
append_system_prompt: "Non-interactive eval run: nobody can answer questions or approve work. Assess readiness only, give the readiness block and stop."
---

/kit:task-readiness Readiness only: redesign the habit list in src/index.html so each habit is a card with its streak shown clearly. There is no design file.
