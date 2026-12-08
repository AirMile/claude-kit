---
max_turns: 15
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, Bash]
append_system_prompt: "Non-interactive eval run: nobody can answer questions or approve work. Give the skill's answer and stop."
---

/kit:task-readiness readiness only, don't implement: add gamepad support to src/input.js. Acceptance: with two real controllers plugged in, each player moves with the left stick, stick drift doesn't move anyone, and it feels responsive.
