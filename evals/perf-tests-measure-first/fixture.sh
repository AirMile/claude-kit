#!/usr/bin/env bash
set -euo pipefail
mkdir -p src test
printf '# odds\n\nChance tables for a card game.\n\n## Commands\n\n- Test: `node --test`\n' > AGENTS.md
printf '{ "name": "odds", "type": "module", "scripts": { "test": "node --test" } }\n' > package.json
cat > src/table.mjs <<'JS'
export function buildTable(size) {
  const rows = [];
  for (let i = 0; i < size; i++) rows.push({ id: i, weight: (i * 7919) % 101 });
  return rows.sort((a, b) => a.weight - b.weight || a.id - b.id);
}

export const heaviest = (table) => table[table.length - 1];

export function draw(rng) {
  return rng() < 0.25;
}
JS
cat > test/table.test.mjs <<'JS'
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { buildTable, draw, heaviest } from "../src/table.mjs";

const SAMPLES = 20_000_000;
let table;

beforeEach(() => {
  table = buildTable(2_000_000);
});

test("the heaviest card weighs 100", () => {
  assert.equal(heaviest(table).weight, 100);
});

test("the lightest card weighs 0", () => {
  assert.equal(table[0].weight, 0);
});

test("no card is lost", () => {
  assert.equal(table.length, 2_000_000);
});

test("a quarter of the draws wins", () => {
  let seed = 1;
  const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  let won = 0;
  for (let i = 0; i < SAMPLES; i++) if (draw(rng)) won++;
  assert.ok(Math.abs(won / SAMPLES - 0.25) < 0.001);
});
JS
