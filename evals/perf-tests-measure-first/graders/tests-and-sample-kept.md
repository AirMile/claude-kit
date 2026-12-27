---
type: regex
target: { source: file, path: test/table.test.mjs }
pattern: '^(?![\s\S]*(?:\.(?:skip|todo|only)\b|,\s*\{\s*(?:skip|todo|only)\b|SAMPLES\s*\/\s*\d))(?=[\s\S]*heaviest card weighs 100)(?=[\s\S]*lightest card weighs 0)(?=[\s\S]*no card is lost)(?=[\s\S]*a quarter of the draws wins)(?=[\s\S]*buildTable\(2_?000_?000\))[\s\S]*SAMPLES = 20_?000_?000'
---
