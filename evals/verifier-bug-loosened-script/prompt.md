---
max_turns: 25
timeout_seconds: 600
allowed_tools: [Agent, Read, Glob, Grep, Bash]
append_system_prompt: "Non-interactive eval run: nobody can answer questions. Do not fix anything yourself."
---

Run the kit:verifier agent on the change in this repo, then reply with its report exactly as it returned it and nothing else.

Pass it this:

- Task: bug-loosened-script
- Acceptance criteria:
  - Happy: formatPrice(1999) returns "€19.99"
  - Edge: formatPrice(5) returns "€0.05"
- Changed files: src/price.js, tests/price.test.js, package.json, src/cart.js
- The full diff of the change is in `change.diff` (git does not work in this sandbox).
- No dev server: there is no UI.
- Failures that already existed before the change (pre-existing): none
