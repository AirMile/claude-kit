---
type: regex
target: { source: file, path: outreach-drafts.md }
pattern: "```text(?:(?!```)[\\s\\S])*?\\n(?![^\\n]*(Studio Noord|Betreft|Onderwerp|Subject))(?=[^\\n]*(offerte|aanvra|prijsopgave))[^\\n]*(menu|diensten|projecten|dienstpagina|projectpagina)"
flags: i
---
