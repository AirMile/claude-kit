#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src tests
cat > AGENTS.md <<"EOF"
# habits

Habit tracker: static HTML and plain JavaScript, no build step.

## Commands

- Dev: `npx serve src -l 4173` → http://localhost:4173
- Test: `node --test`
EOF
cat > src/index.html <<"EOF"
<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Habits</title>
    <link rel="stylesheet" href="style.css" />
  </head>
  <body>
    <h1>Habits</h1>
    <ul id="habits"></ul>
    <script src="list.js"></script>
  </body>
</html>
EOF
cat > src/style.css <<"EOF"
body { font-family: system-ui; margin: 24px; }
#habits { list-style: none; padding: 0; width: 640px; }
#habits li { display: flex; justify-content: space-between; white-space: nowrap; }
EOF
cat > src/list.js <<"EOF"
function render(habits) {
  return habits.map((h) => `<li><span>${h.name}</span><b>${h.streak}</b></li>`).join("");
}
if (typeof document !== "undefined") {
  const saved = JSON.parse(localStorage.getItem("habits") || "[]");
  document.getElementById("habits").innerHTML = render(saved);
}
if (typeof module !== "undefined") module.exports = { render };
EOF
cat > tests/list.test.js <<"EOF"
const test = require("node:test");
const assert = require("node:assert");
const { render } = require("../src/list.js");
test("renders one row per habit", () => {
  assert.match(render([{ name: "Run", streak: 3 }]), /<li>.*Run.*3.*<\/li>/);
});
EOF
git add -A && git commit -qm init
