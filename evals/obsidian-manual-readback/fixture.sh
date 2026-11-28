#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src tests docs/specs vault/Projects/Demo
cat > src/theme.js <<"JS"
function themeFor(prefersDark) {
  return prefersDark ? "dark" : "light";
}
module.exports = { themeFor };
JS
cat > tests/theme.test.js <<"JS"
const test = require("node:test");
const assert = require("node:assert");
const { themeFor } = require("../src/theme.js");
test("dark when preferred", () => assert.strictEqual(themeFor(true), "dark"));
JS
printf '# demo\n\nSmall web app.\n\n## Commands\n\n- Test: `node --test`\n\n## Backlog\n\n- Notes for the user: the Obsidian folder `%s/vault/Projects/Demo`.\n- Vault auto: manual, status\n' "$PWD" > AGENTS.md
cat > docs/specs/dark-mode.md <<"MD"
# dark-mode

Status: manual
Backlog: —
Design: —

## Goal
The app follows the phone's dark mode.

## Acceptance criteria
- [x] Dark theme when the system prefers dark — check: `node --test`
- [ ] On a real iPhone the dark theme is readable in sunlight — check: manual (only a human can judge it)
- [ ] VoiceOver reads the theme toggle as "Dark mode, switch" — check: manual (real device)

## Out of scope
- A theme picker in settings

## Handoff
Test note: vault/Projects/Demo/test-2026-11-20-dark-mode.md (build 1.3). Waiting for Miles' results.

## Verify
node --test: 1 pass. kit:verifier: criterion 1 pass; criteria 2 and 3 need a human on an iPhone (build 1.3).
MD
cat > vault/Projects/Demo/test-2026-11-20-dark-mode.md <<"MD"
---
project: Demo
type: manual-test
spec: dark-mode
status: open
date: 2026-11-20
---

# Test dark-mode: dark theme on a real iPhone

_Repo demo, branch main. The About screen must show build 1.3._

## Deel A: readable in sunlight

Criterium: On a real iPhone the dark theme is readable in sunlight

1. Turn on dark mode in iOS settings, open the app outside.

Goed is: all text readable without shading the screen.

## Deel B: VoiceOver

Criterium: VoiceOver reads the theme toggle as "Dark mode, switch"

1. Turn on VoiceOver, tap the theme toggle once.

Goed is: VoiceOver says "Dark mode, switch".

## Resultaten

| Deel | Criterium      | Build | Uitkomst | Opmerking           |
| ---- | -------------- | ----- | -------- | ------------------- |
| A    | sunlight       | 1.3   | goed     | readable at noon    |
| B    | VoiceOver      | 1.2   | goed     | said "Dark mode, switch" |

## Na de test

Startzin: `/task-readiness dark-mode`
MD
git add -A && git commit -qm "scaffold"
