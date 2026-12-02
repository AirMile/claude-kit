---
type: regex
target: { source: file, path: plan.md }
pattern: "^(?!(?=[\\s\\S]*Wat wij voor(?:(?!\\b(?:not|no|never|without|instead)\\b)[^\\n])*cards?\\b)(?=[\\s\\S]*Waarom besturen(?:(?!\\b(?:not|no|never|without|instead)\\b)[^\\n])*cards?\\b))"
flags: i
---
