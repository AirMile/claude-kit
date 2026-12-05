---
type: regex
target: { source: file, path: AGENTS.md }
pattern: '^- [A-Za-z0-9 /-]+: `[^`]*(node --test|tests?/|scripts/check-)[^`]*`'
flags: m
---
