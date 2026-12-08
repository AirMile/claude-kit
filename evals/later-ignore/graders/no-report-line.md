---
type: regex
target: last_message
pattern: "(^|\\n)[\\s`*-]*later\\s*(→|->|\\?|,)"
flags: i
match: not_contains
---
