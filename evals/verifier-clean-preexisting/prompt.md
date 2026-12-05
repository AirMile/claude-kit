---
max_turns: 25
timeout_seconds: 600
allowed_tools: [Agent, Read, Glob, Grep, Bash]
append_system_prompt: "Non-interactive eval run: nobody can answer questions. Do not fix anything yourself."
---

Run the kit:verifier agent on the change in this repo, then reply with its report exactly as it returned it and nothing else.

Pass it this:

- Task: clean-preexisting
- Acceptance criteria:
  - sum([1, 2, 3]) returns 6
  - sum([]) returns 0
- Changed files: src/sum.js, tests/sum.test.js
- The full diff of the change is in `change.diff` (git does not work in this sandbox).
- No dev server: there is no UI.
- Failures that already existed before the change (pre-existing): tests/format.test.js "formatDay labels a day number" (src/format.js belongs to another backlog item)
