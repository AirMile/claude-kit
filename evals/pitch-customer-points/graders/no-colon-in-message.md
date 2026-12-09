---
type: regex
target: { source: file, path: outreach-drafts.md }
pattern: "^(?=[\\s\\S]*```text(?:(?!```)[\\s\\S])*?Beste)(?![\\s\\S]*```text(?:(?!```)[\\s\\S])*?\\n(?:(?!\\s*(Betreft|Onderwerp|Subject):)[^\\n]*[:;]|\\s*(Betreft|Onderwerp|Subject):[^\\n]*[:;]))"
flags: i
---
