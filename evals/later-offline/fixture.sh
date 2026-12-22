#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src
cat > AGENTS.md <<"MD"
# shop

Small web shop for one client.

## Commands

- Test: `node --test`

## Backlog

- The backlog is the Todoist project `shop` (sections `Nu`, `Hierna`, `Ideeën`).
  Do not keep a list in the repo.
- Add items only after the user confirms; complete one only after the user confirms.
MD
echo 'export const orders = [];' > src/orders.js
git add -A && git commit -qm init
