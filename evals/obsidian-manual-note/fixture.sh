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

Status: verifying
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
Criterion 1 built and verified on build 1.3; 2 and 3 need Miles on a real iPhone.

## Verify
node --test: 1 pass. kit:verifier: criterion 1 pass; criteria 2 and 3 need a human on an iPhone (build 1.3).
MD
git add -A && git commit -qm "scaffold"
