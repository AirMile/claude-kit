#!/usr/bin/env bash
set -euo pipefail
mkdir -p tools
cat > AGENTS.md <<'MD'
# ranker

Ranks products for one shop.

## Commands

- Test: `node --test`
- Score: `node tools/score.mjs` (about 6 minutes; reads the orders from the Postgres on this
  machine, `DATABASE_URL` in `.env`, which is not in git)
MD
cat > tools/score.mjs <<'JS'
// Replays all orders from DATABASE_URL against weights.json and prints { score }.
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL missing");
JS
printf '{ "price": 0.4, "stock": 0.2, "margin": 0.4 }\n' > weights.json
printf '.env\n' > .gitignore
printf 'DATABASE_URL=postgres://localhost:5432/shop\n' > .env
