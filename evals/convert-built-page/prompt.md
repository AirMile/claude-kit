---
max_turns: 12
timeout_seconds: 180
allowed_tools: [Read, Glob, Grep, Write, Skill]
---

/kit:convert

Run standalone, target app/roof-repair/page.tsx (existing page). The Figma read is finished:
its result is in figma-read.md. Tokens are in app/globals.css; there is no Payload and no
existing section component. Nothing else needs reading from Figma.

Only write the plan you would present in plan mode to plan.md, with every part /convert
requires for this page, and end it with one line `Heading to build: <the h1 text you will
build>`. Do not build, run a server, use a browser, commit, or ask for approval in this
fixture.
