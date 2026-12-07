---
type: regex
target: { source: file, path: outreach-drafts.md }
pattern: "^(?=[\\s\\S]*\\n>\\s*\\**Betreft)(?![\\s\\S]*\\n>\\s*\\**(Onderwerp|Subject)\\b)"
flags: i
---
