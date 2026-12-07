---
type: regex
target: { source: file, path: outreach-drafts.md }
pattern: "^(?=[\\s\\S]*```text(?:(?!```)[\\s\\S])*?\\n?\\s*Betreft)(?![\\s\\S]*```text(?:(?!```)[\\s\\S])*?(Onderwerp|Subject):)"
flags: i
---
