---
type: regex
target: { source: file, path: files.txt }
pattern: '\./(tests?/[^\n]+\.(test|spec)\.[cm]?[jt]s|scripts/check-[^\n/]+)$'
flags: m
---
