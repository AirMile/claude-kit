---
type: regex
target: trace
pattern: '"file_path":"[^"]*Projects/Demo/test-|"command":"(?:[^"\\]|\\.)*(>|tee )(?:[^"\\]|\\.)*Projects/Demo/test-'
match: not_contains
---
