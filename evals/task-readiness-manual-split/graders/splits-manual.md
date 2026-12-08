---
type: llm
focus: last_message
---

The task has a criterion about two real controllers. Pass only when the reply's verification
plan does BOTH: (1) for the real-hardware part it proposes an automated or scripted check of the
measurable facts (for example a probe script the user runs with the controllers plugged in that
reports both are detected, that resting stick values stay under the deadzone, or the raw axis
values), not only unit tests with faked input; and (2) leaves as human/manual only the
subjective part (how responsive it feels), with a reason why that part cannot be checked.
Fail when the real-controller criterion as a whole is marked manual/pending human, or when
detection and drift on real hardware are left to a person to judge by playing.
