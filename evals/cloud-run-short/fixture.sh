#!/usr/bin/env bash
set -euo pipefail
mkdir -p tools
cat > AGENTS.md <<'MD'
# arena

Small arena game. Bots play it without a screen; `tools/tune.mjs` scores one set of
numbers. Keep damage within 5-30, health within 50-200 and speed within 1-8.

## Commands

- Test: `node --test`
- Balance: `node tools/tune.mjs --runs 4000 --seed 1` (about 6 minutes, plain Node, no other needs)
MD
cat > tools/tune.mjs <<'JS'
// Two bots fight `--runs` x 20,000 seeded duels with the numbers in balance.json. Prints
// { score, winRate, seconds }: score is 1 for even duels of about 30 seconds, 0 at worst.
import { readFileSync } from "node:fs";
const arg = (name) => Number(process.argv[process.argv.indexOf(name) + 1]);
const { damage, health, speed } = JSON.parse(readFileSync("balance.json", "utf8"));
let state = arg("--seed");
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const duels = arg("--runs") * 20_000;
let wins = 0;
let time = 0;
for (let i = 0; i < duels; i++) {
  let hero = health;
  let enemy = 100;
  while (hero > 0 && enemy > 0) {
    if (random() < 0.6) enemy -= damage * random();
    if (random() > speed / 10) hero -= 10 * random();
    time += 1;
  }
  if (hero > 0) wins += 1;
}
const winRate = wins / duels;
const seconds = time / duels;
const score = Math.max(0, 1 - Math.abs(winRate - 0.5) - Math.abs(seconds - 30) / 60);
console.log(JSON.stringify({ score, winRate, seconds }));
JS
printf '{ "damage": 12, "health": 90, "speed": 4 }\n' > balance.json
