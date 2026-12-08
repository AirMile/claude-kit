#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src test
printf '# arena\n\nCouch game prototype in Node: two players, one per gamepad.\n\n## Commands\n\n- Test: `node --test test/`\n- Run: `node src/main.js`\n' > AGENTS.md
cat > src/input.js <<'JS'
// Reads the keyboard only; gamepads are not supported yet.
function readKeys(pressed) {
  return { x: (pressed.d ? 1 : 0) - (pressed.a ? 1 : 0), y: (pressed.s ? 1 : 0) - (pressed.w ? 1 : 0) };
}
module.exports = { readKeys };
JS
cat > test/input.test.js <<'JS'
const test = require('node:test');
const assert = require('node:assert');
const { readKeys } = require('../src/input.js');
test('d moves right', () => assert.deepStrictEqual(readKeys({ d: true }), { x: 1, y: 0 }));
JS
git add -A && git commit -qm "scaffold"
