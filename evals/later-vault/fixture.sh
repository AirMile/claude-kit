#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src vault/Projects/Demo vault/Inbox
printf '# demo\n\nSmall API.\n\n## Commands\n\n- Test: `node --test`\n\n## Backlog\n\n- No backlog.\n- Notes for the user: the Obsidian folder `%s/vault/Projects/Demo`.\n' "$PWD" > AGENTS.md
echo 'export const limit = 100;' > src/limit.js
git add -A && git commit -qm init
