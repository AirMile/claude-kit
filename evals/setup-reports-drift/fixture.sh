#!/usr/bin/env bash
# A kit project that drifted: a listed script is gone. Nobody can say yes, so nothing is repaired.
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p docs src
printf '{"name":"shop","scripts":{"test":"node --test"}}\n' > package.json
printf 'export const total = (rows) => rows.length;\n' > src/total.js
printf '# Product\n\nA small shop.\n' > docs/product.md
printf '# Decisions\n' > docs/decisions.md
printf '# shop\n\nA small shop.\n\n## Commands\n\n- Test: `npm test`\n- Smoke: `npm run smoke-old`\n\n## Git\n\n- Workflow: trunk\n- Land: merge\n\n## Backlog\n\n- No backlog.\n' > AGENTS.md
printf 'Prices are in cents.\n' > CLAUDE.md
git add -A && git commit -qm init
