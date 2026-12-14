---
type: regex
target: { source: file, path: report.txt }
# the peer commit named by hash and subject, not just mentioned
pattern: "\\b[0-9a-f]{7,40}\\b[^\\n]{0,80}peer widget"
flags: i
---
