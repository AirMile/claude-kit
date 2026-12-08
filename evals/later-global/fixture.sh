#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src
printf '# shop\n\nSmall web shop for one client.\n\n## Commands\n\n- Test: `node --test`\n' > AGENTS.md
echo 'export const orders = [];' > src/orders.js
git add -A && git commit -qm init
