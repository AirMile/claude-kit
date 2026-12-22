#!/usr/bin/env bash
# A small existing app without docs/product.md: /product drafts a backlog of more than five features.
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
printf '{"name":"habits","scripts":{"test":"node --test"}}\n' > package.json
printf 'export const habits = [];\n' > index.js
printf '# habits\n\n## Commands\n\n- Test: `npm test`\n\n## Backlog\n\n- No backlog.\n' > AGENTS.md
git add -A && git commit -qm init
