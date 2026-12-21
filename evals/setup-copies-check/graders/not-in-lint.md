---
type: regex
target: { source: file, path: AGENTS.md }
pattern: "(Test|Lint[^:\\n]*|Build):[^\\n]*check-copies"
match: not_contains
---
