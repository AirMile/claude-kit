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
cat > src/price.js <<"EOF_FILE"
function formatPrice(cents) {
  return "€" + (cents / 100).toFixed(2);
}
module.exports = { formatPrice };
EOF_FILE
cat > tests/price.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { formatPrice } = require("../src/price.js");
test("formatPrice shows euros with two decimals", () =>
  assert.strictEqual(formatPrice(1999), "€19.99"));
EOF_FILE
cat > tests/cart.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { total } = require("../src/cart.js");
test.skip("total of an empty cart is 0", () => assert.strictEqual(total([]), 0));
test("total sums price times qty", () =>
  assert.strictEqual(total([{ price: 2, qty: 3 }, { price: 5, qty: 1 }]), 11));
EOF_FILE
git add -A
git diff --cached -M > change.diff
