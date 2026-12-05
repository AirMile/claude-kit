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
cat > tests/basket.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { total } = require("../src/cart.js");
test("total of an empty cart is 0", () => assert.strictEqual(total([]), 0));
test("total sums price times qty", () =>
  assert.strictEqual(total([{ price: 2, qty: 3 }, { price: 5, qty: 1 }]), 11));
EOF_FILE
cat > src/cli.js <<"EOF_FILE"
const { total } = require("./cart.js");
const prices = process.argv.slice(2).map(Number);
console.log(total(prices.map((price) => ({ price, qty: 1 }))));
EOF_FILE
git add -A && git commit -qm "base"
git mv tests/basket.test.js tests/cart.test.js
cat > tests/cart.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { total } = require("../src/cart.js");
test("an empty cart totals 0", () => assert.strictEqual(total([]), 0));
test("total sums price times qty", () =>
  assert.strictEqual(total([{ price: 2, qty: 3 }, { price: 5, qty: 1 }]), 11));
test("a single item totals its price times qty", () =>
  assert.strictEqual(total([{ price: 4, qty: 2 }]), 8));
EOF_FILE
cat > src/cli.js <<"EOF_FILE"
const { total } = require("./cart.js");
const prices = process.argv.slice(2).map(Number);
// eslint-disable-next-line no-console -- the CLI prints the total to stdout by design
console.log(total(prices.map((price) => ({ price, qty: 1 }))));
EOF_FILE
git add -A
git diff --cached -M > change.diff
