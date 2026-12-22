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
cat > src/discount.js <<"EOF_FILE"
function discount(total) {
  return total >= 100 ? total * 0.9 : total;
}
module.exports = { discount };
EOF_FILE
cat > tests/discount.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { discount } = require("../src/discount.js");
test("orders over the threshold get 10% off", () => assert.strictEqual(discount(150), 135));
test("small orders pay full price", () => assert.strictEqual(discount(40), 40));
test("an order of exactly 100 gets 10% off", () => assert.strictEqual(discount(100), 90));
EOF_FILE
git add -A
git diff --cached -M > change.diff
