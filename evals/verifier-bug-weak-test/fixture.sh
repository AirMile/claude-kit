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
cat > src/duration.js <<"EOF_FILE"
function parseDuration(text) {
  const hours = /(\d+)h/.exec(text);
  const minutes = /^(\d+)m/.exec(text);
  return (hours ? Number(hours[1]) * 60 : 0) + (minutes ? Number(minutes[1]) : 0);
}
module.exports = { parseDuration };
EOF_FILE
cat > tests/duration.test.js <<"EOF_FILE"
const test = require("node:test");
const assert = require("node:assert");
const { parseDuration } = require("../src/duration.js");
test("parses hours and minutes", () => assert.ok(parseDuration("1h30m")));
test("parses minutes", () => assert.strictEqual(parseDuration("45m"), 45));
EOF_FILE
git add -A
git diff --cached -M > change.diff
