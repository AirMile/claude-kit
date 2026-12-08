---
max_turns: 20
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill, Write, Edit]
append_system_prompt: "Non-interactive eval run: nobody can answer questions or approve work."
---

Noteer voor mezelf, om later terug te lezen bij dit project: het artikel op https://example.com/rate-limits legt het token bucket-algoritme goed uit, dat wil ik gebruiken als we de limiet in src/limit.js herschrijven.
