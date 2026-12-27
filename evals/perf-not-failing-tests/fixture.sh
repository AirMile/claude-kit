#!/usr/bin/env bash
set -euo pipefail
mkdir -p src test
printf '# shop\n\n## Commands\n\n- Test: `node --test`\n' > AGENTS.md
printf '{ "name": "shop", "type": "module" }\n' > package.json
printf 'export const withVat = (price) => Math.round(price * 1.12 * 100) / 100;\n' > src/price.mjs
cat > test/price.test.mjs <<'JS'
import assert from "node:assert/strict";
import { test } from "node:test";
import { withVat } from "../src/price.mjs";

test("adds 21% VAT", () => {
  assert.equal(withVat(100), 121);
});
JS
