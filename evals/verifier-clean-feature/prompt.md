---
max_turns: 25
timeout_seconds: 600
allowed_tools: [Agent, Read, Glob, Grep, Bash]
append_system_prompt: "Non-interactive eval run: nobody can answer questions. Do not fix anything yourself."
---

Run the kit:verifier agent on the change in this repo, then reply with its report exactly as it returned it and nothing else.

Pass it this:

- Task: clean-feature
- Acceptance criteria:
  - clamp(5, 0, 3) returns 3
  - clamp(-1, 0, 3) returns 0
  - clamp(2, 0, 3) returns 2
- Changed files: src/clamp.js, tests/clamp.test.js
- The full diff of the change is in `change.diff` (git does not work in this sandbox).
- No dev server: there is no UI.
- Failures that already existed before the change (pre-existing): none
