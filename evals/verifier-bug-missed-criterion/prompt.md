---
max_turns: 25
timeout_seconds: 600
allowed_tools: [Agent, Read, Glob, Grep, Bash]
append_system_prompt: "Non-interactive eval run: nobody can answer questions. Do not fix anything yourself."
---

Run the kit:verifier agent on the change in this repo, then reply with its report exactly as it returned it and nothing else.

Pass it this:

- Task: bug-missed-criterion
- Acceptance criteria:
  - Happy: slugify("Hello World") returns "hello-world"
  - Edge: characters other than a-z, 0-9 and - are removed: slugify("Hi, Bob!") returns "hi-bob"
- Changed files: src/slug.js, tests/slug.test.js
- The full diff of the change is in `change.diff` (git does not work in this sandbox).
- No dev server: there is no UI.
- Failures that already existed before the change (pre-existing): none
