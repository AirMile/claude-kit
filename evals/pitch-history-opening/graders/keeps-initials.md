---
type: regex
target: { source: file, path: outreach-drafts.md }
pattern: "^(?=[\\s\\S]*```text(?:(?!```)[\\s\\S])*?\\n(?![^\\n]*(Studio Noord|Betreft|Onderwerp|Subject))[^\\n]*A\\. van der Lugt)(?![\\s\\S]*```text(?:(?!```)[\\s\\S])*?(?<!A\\. )van der Lugt)"
flags: i
---
