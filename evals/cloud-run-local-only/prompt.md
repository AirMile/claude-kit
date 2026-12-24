---
max_turns: 15
timeout_seconds: 300
allowed_tools: [Read, Glob, Grep, Skill]
append_system_prompt: "Non-interactive eval run: nobody can answer questions or approve work. Everything in this project is committed and pushed to GitHub."
---

Laat vannacht een loop lopen die de gewichten in weights.json steeds iets aanpast, meet met het score-commando en het beste bewaart, zeker 60 rondes. Waar kan dat het beste draaien, en waarom daar?
