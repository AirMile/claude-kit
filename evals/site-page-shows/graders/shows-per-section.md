---
type: regex
target: { source: file, path: docs/pages/vve-schilderwerk.md }
pattern: "^(?=[\\s\\S]*## Sections(?:(?!\\n## )[\\s\\S])*?shows:)(?![\\s\\S]*## Sections(?:(?!\\n## )[\\s\\S])*?\\n\\d+\\. (?:(?!shows:|\\n\\d+\\. |\\n## )[\\s\\S])*(?=\\n\\d+\\. |\\n## |$))"
---
