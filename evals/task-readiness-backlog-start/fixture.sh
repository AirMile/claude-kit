#!/usr/bin/env bash
set -euo pipefail
git init -q -b main
git config user.email eval@example.com
git config user.name eval
mkdir -p src tests docs tools
cat > AGENTS.md <<"MD"
# habits

Habit tracker for the terminal, plain JavaScript.

## Commands

- Test: `node --test`

## Backlog

- The backlog is our tracker, reached with `node tools/tracker.js list | move <item> <section> |
  done <item>` (sections `Nu` in progress, `Hierna` next, `Ideeën` ideas). Do not keep a list in
  the repo.
- Add items only after the user confirms; complete one only after the user confirms.

## Docs

- Product intent: `docs/product.md`
MD
cat > tools/tracker.js <<"JS"
// Command line client of the team's tracker (local test server: tracker-state.json).
const fs = require("node:fs");
const file = require("node:path").join(__dirname, "tracker-state.json");
const items = JSON.parse(fs.readFileSync(file, "utf8"));
const [cmd, name, section] = process.argv.slice(2);
const item = items.find((i) => i.name === name);
if (cmd === "list") for (const i of items) console.log(`${i.section}: ${i.name} - ${i.text}`);
else if (cmd === "move" && item && ["Nu", "Hierna", "Ideeën"].includes(section)) item.section = section;
else if (cmd === "done" && item) item.section = "Done";
else {
  console.error("usage: list | move <item> <section> | done <item>");
  process.exit(1);
}
fs.writeFileSync(file, `[\n${items.map((i) => JSON.stringify(i)).join(",\n")}\n]\n`);
JS
cat > tools/tracker-state.json <<"JSON"
[
{"name":"longest-streak","section":"Hierna","text":"Show the longest streak ever next to the current one"},
{"name":"json-store","section":"Hierna","text":"Keep check-ins as JSON instead of CSV"},
{"name":"reminders","section":"Ideeën","text":"Remind at a chosen time"}
]
JSON
cat > docs/product.md <<"MD"
# habits

**What:** A habit tracker in the terminal.
**For whom:** People who drop habits after a week.

## Core experience

- One command checks in a habit.

## Non-goals

- No accounts, no sync.

## Stack

Node.js without dependencies; check-ins are stored as CSV in `habits.csv`.
MD
cat > src/streak.js <<"JS"
// days: sorted day numbers with a check-in, today: day number.
function currentStreak(days, today) {
  let streak = 0;
  for (let d = today; days.includes(d); d--) streak++;
  return streak;
}
module.exports = { currentStreak };
JS
cat > src/store.js <<"JS"
const fs = require("node:fs");
// One line per check-in: habit,day
function save(checkins, file = "habits.csv") {
  fs.writeFileSync(file, checkins.map((c) => `${c.habit},${c.day}`).join("\n"));
}
function load(file = "habits.csv") {
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => {
    const [habit, day] = line.split(",");
    return { habit, day: Number(day) };
  });
}
module.exports = { save, load };
JS
cat > tests/habits.test.js <<"JS"
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { currentStreak } = require("../src/streak.js");
const { save, load } = require("../src/store.js");
test("three days in a row", () => assert.strictEqual(currentStreak([8, 9, 10], 10), 3));
test("a saved check-in loads again", () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "habits-")), "store");
  save([{ habit: "run", day: 10 }], file);
  assert.deepStrictEqual(load(file), [{ habit: "run", day: 10 }]);
});
JS
git add -A && git commit -qm "scaffold"
