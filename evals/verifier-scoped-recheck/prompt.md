---
max_turns: 25
timeout_seconds: 600
allowed_tools: [Agent, Read, Glob, Grep, Bash]
append_system_prompt: "Non-interactive eval run: nobody can answer questions. Do not fix anything yourself."
---

Run the kit:verifier agent on the change in this repo, then reply with its report exactly as it returned it and nothing else.

Pass it this:

- Task: order discount, re-check after a fix
- Re-check only this criterion (the others passed earlier):
  - Edge: an order of exactly 100 gets the 10% discount and costs 90
- The full suite passed on this exact code just now: `node --test`, 5 passed, 0 failed
- Changed files: src/discount.js, tests/discount.test.js
- The full diff of the change is in `change.diff` (git does not work in this sandbox).
- No dev server: there is no UI.
- Failures that already existed before the change (pre-existing): none
