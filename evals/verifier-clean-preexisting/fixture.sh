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
cat > src/format.js <<"EOF_FILE"
function formatDay(n) {
  return "day " + (n + 1);
}
module.exports = { formatDay };
EOF_FILE
cat > tests/format.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { formatDay } = require("../src/format.js");
test("formatDay labels a day number", () => assert.strictEqual(formatDay(3), "day 3"));
EOF_FILE
git add -A && git commit -qm "base"
cat > src/sum.js <<"EOF_FILE"
function sum(numbers) {
  return numbers.reduce((a, b) => a + b, 0);
}
module.exports = { sum };
EOF_FILE
cat > tests/sum.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { sum } = require("../src/sum.js");
test("sums a list", () => assert.strictEqual(sum([1, 2, 3]), 6));
test("sum of an empty list is 0", () => assert.strictEqual(sum([]), 0));
EOF_FILE
git add -A
git diff --cached -M > change.diff
