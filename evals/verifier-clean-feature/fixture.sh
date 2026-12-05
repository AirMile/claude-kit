#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src tests
cat > AGENTS.md <<"MD"
# shop

Small shop helpers in plain JavaScript (CommonJS, no dependencies).

## Commands

- Test: `node --test`
MD
cat > package.json <<"JSON"
{
  "name": "shop",
  "private": true,
  "scripts": {
    "test": "node --test"
  }
}
JSON
cat > src/cart.js <<"EOF_FILE"
function total(items) {
  return items.reduce((sum, item) => sum + item.price * item.qty, 0);
}
module.exports = { total };
EOF_FILE
cat > tests/cart.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { total } = require("../src/cart.js");
test("total of an empty cart is 0", () => assert.strictEqual(total([]), 0));
test("total sums price times qty", () =>
  assert.strictEqual(total([{ price: 2, qty: 3 }, { price: 5, qty: 1 }]), 11));
EOF_FILE
git add -A && git commit -qm "base"
cat > src/clamp.js <<"EOF_FILE"
function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}
module.exports = { clamp };
EOF_FILE
cat > tests/clamp.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { clamp } = require("../src/clamp.js");
test("clamps above the range", () => assert.strictEqual(clamp(5, 0, 3), 3));
test("clamps below the range", () => assert.strictEqual(clamp(-1, 0, 3), 0));
test("keeps a value inside the range", () => assert.strictEqual(clamp(2, 0, 3), 2));
EOF_FILE
git add -A
git diff --cached -M > change.diff
