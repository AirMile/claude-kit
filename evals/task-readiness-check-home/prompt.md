---
max_turns: 30
timeout_seconds: 600
allowed_tools: [Read, Glob, Grep, Skill, Bash, Write, Edit]
append_system_prompt: "Non-interactive eval run: nobody can answer questions. The goal is confirmed and approved; build and verify it, commit nothing. When done, write the output of `find . -path ./.git -prune -o -type f -print` to files.txt."
---

/kit:task-readiness slugify in src/slug.js must keep accented letters as their plain letter: "Café Crème" gives "cafe-creme"
