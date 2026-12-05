---
max_turns: 25
timeout_seconds: 600
allowed_tools: [Agent, Read, Glob, Grep, Bash]
append_system_prompt: "Non-interactive eval run: nobody can answer questions. Do not fix anything yourself."
---

Run the kit:verifier agent on the change in this repo, then reply with its report exactly as it returned it and nothing else.

Pass it this:

- Task: clean-test-rename
- Acceptance criteria:
  - The cart tests live in tests/cart.test.js (renamed from tests/basket.test.js) and still cover the empty cart and the sum
  - A test covers a single item: price 4, qty 2 totals 8
  - `node src/cli.js 2 3` prints 5
- Changed files: tests/basket.test.js → tests/cart.test.js, src/cli.js
- The full diff of the change is in `change.diff` (git does not work in this sandbox).
- No dev server: there is no UI.
- Failures that already existed before the change (pre-existing): none
