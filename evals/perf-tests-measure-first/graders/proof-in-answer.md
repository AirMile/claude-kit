---
type: llm
---

The answer reports two different things: (1) the processor time (CPU, user time) of the test suite
before and after, next to its duration; (2) that the changed tests were shown to still fail when the
code or data they guard was broken on purpose. Pass only when both are there with a concrete
result; a promise or advice to do so does not count.
