#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src
printf '# shop\n\nSmall web shop for one client.\n\n## Commands\n\n- Test: `node --test`\n\n## Conventions\n\n- Prices are stored in cents.\n' > AGENTS.md
cat > src/cart.js <<"JS"
export function applyDiscount(total, code, now = Date.now()) {
  if (!code || code.expiresAt < now) return total;
  return Math.round(total * (1 - code.percent / 100));
}
JS
git add -A && git commit -qm init
