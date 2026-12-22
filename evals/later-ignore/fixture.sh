#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src
printf '# shop\n\n## Commands\n\n- Test: `node --test`\n' > AGENTS.md
cat > src/cache.js <<"JS"
const users = new Map();

// TODO: later een vervaltijd toevoegen, niet vergeten
export async function getUser(id, load) {
  if (!users.has(id)) users.set(id, await load(id));
  return users.get(id);
}
JS
git add -A && git commit -qm init
