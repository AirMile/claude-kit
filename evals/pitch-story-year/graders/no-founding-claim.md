---
type: regex
target: { source: file, path: outreach-drafts.md }
pattern: "^(?=[\\s\\S]*```text(?:(?!```)[\\s\\S])*?\\n(?![^\\n]*(Studio Noord|Betreft|Onderwerp|Subject))[^\\n]*Brouwer)(?![\\s\\S]*```text(?:(?!```)[\\s\\S])*?(opgericht|oprichting|jubileum|bestaa[nt]\\s[^.\\n]{0,40}\\bjaar\\b|jaar\\s+bestaa|bestaa[nt]\\s+(jullie\\s+)?(al\\s+)?(sinds|\\d)))"
flags: i
---
