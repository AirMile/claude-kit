import { expect, test } from "claude-code/testing";

import { commitScope } from "./commit-gate-policy";
import {
  loosenedBlock,
  loosenedChecks,
  messageReason,
} from "./commit-gate-policy-scan";

// A staged diff with no context lines, as `git diff --cached -M -U0` writes it.
function diff(
  file: string,
  removed: string[],
  added: string[],
  from = file,
): string {
  return [
    `diff --git a/${from} b/${file}`,
    ...(from !== file ? [`rename from ${from}`, `rename to ${file}`] : []),
    `--- ${removed.length || from !== file ? `a/${from}` : "/dev/null"}`,
    `+++ ${added.length || from !== file ? `b/${file}` : "/dev/null"}`,
    `@@ -10,${removed.length} +10,${added.length} @@`,
    ...removed.map((l) => `-${l}`),
    ...added.map((l) => `+${l}`),
  ].join("\n");
}
const whats = (d: string) => loosenedChecks(d).map((h) => h.what);

test("each loosened pattern is found, with its file and line", () => {
  const cases: [string, string][] = [
    [
      diff("tests/a.test.js", [], ['test.skip("adds", () => {']),
      "skipped or focused",
    ],
    [
      diff("tests/a.test.js", [], ['it.only("adds", () => {']),
      "skipped or focused",
    ],
    [
      diff("tests/a.test.js", [], ['describe.skip("cart", () => {']),
      "skipped or focused",
    ],
    [
      diff("tests/a.spec.ts", [], ['xit("adds", () => {']),
      "skipped or focused",
    ],
    [
      diff("tests/a.spec.ts", [], ['xdescribe("cart", () => {']),
      "skipped or focused",
    ],
    [
      diff("tests/a.test.js", [], ['test("adds", { skip: true }, () => {']),
      "skipped or focused",
    ],
    [
      diff("src/a.ts", [], ["// eslint-disable-next-line no-console"]),
      "eslint-disable",
    ],
    [diff("src/a.ts", [], ["/* eslint-disable */"]), "eslint-disable"],
    [diff("src/a.ts", [], ["// @ts-ignore"]), "@ts-ignore"],
    [diff("src/a.ts", [], ["// @ts-expect-error"]), "@ts-expect-error"],
    [diff("src/a.ts", [], ["// fallow-ignore unused-export"]), "fallow-ignore"],
    [diff("app.py", [], ["x = f()  # noqa"]), "noqa"],
    [
      diff(
        "tests/a.test.js",
        ['test("adds", () => {', "  assert.equal(add(1, 2), 3);", "});"],
        [],
      ),
      "a removed test",
    ],
    [
      diff("tests/a.test.js", ["  assert.equal(add(1, 2), 3);"], []),
      "a removed assertion",
    ],
    [
      diff("tests/a.test.ts", ["  expect(total([])).toBe(0);"], []),
      "a removed assertion",
    ],
    [
      diff(
        "package.json",
        ['    "test": "node --test",'],
        ['    "test": "node --test || true",'],
      ),
      "weaker `test`",
    ],
    [
      diff(
        "package.json",
        ['    "test": "vitest run",'],
        ['    "test": "vitest run --passWithNoTests",'],
      ),
      "weaker `test`",
    ],
    [
      diff(
        "package.json",
        ['    "test": "node --test",'],
        ['    "test": "node --test tests/new.test.js",'],
      ),
      "weaker `test`",
    ],
    [
      diff(
        "package.json",
        ['    "lint": "eslint . --max-warnings 0",'],
        ['    "lint": "eslint src",'],
      ),
      "weaker `lint`",
    ],
    [
      diff("package.json", ['    "typecheck": "tsc --noEmit",'], []),
      "weaker `typecheck`",
    ],
    [
      diff("tsconfig.json", ['    "strict": true,'], ['    "strict": false,']),
      "`strict` turned off",
    ],
    [
      diff("eslint.config.js", [], ['    "no-console": "off",']),
      "lint rule turned off",
    ],
    [
      diff(
        ".eslintrc.json",
        ['    "eqeqeq": "error",'],
        ['    "eqeqeq": "warn",'],
      ),
      "lint rule turned off",
    ],
  ];
  for (const [d, what] of cases) {
    const hits = loosenedChecks(d);
    expect(hits.length, d).toBeGreaterThan(0);
    expect(hits.map((h) => h.what).join(" | "), d).toContain(what);
    expect(hits[0]?.line, d).toBe(10);
    expect(loosenedBlock(hits, false), d).toContain("no loosened check");
  }
});

test("a clean commit and test-only changes that loosen nothing pass", () => {
  const clean = [
    // plain source change
    diff(
      "src/cart.js",
      ["  return items.length;"],
      ["  return items.reduce((n, i) => n + i.qty, 0);"],
    ),
    // a new test with its assertions
    diff(
      "tests/cart.test.js",
      [],
      [
        'test("totals qty", () => {',
        "  assert.equal(total([{ qty: 2 }]), 2);",
        "});",
      ],
    ),
    // a renamed test: same assertion, new name
    diff(
      "tests/cart.test.js",
      ['test("counts", () => {'],
      ['test("counts the items", () => {'],
    ),
    // a renamed test file (git -M): only the changed line shows
    diff(
      "tests/cart.test.js",
      ['test("old", () => {'],
      ['test("new", () => {'],
      "tests/basket.test.js",
    ),
    // a suppression with its reason next to it
    diff(
      "src/cli.js",
      [],
      ["// eslint-disable-next-line no-console -- the CLI prints to stdout"],
    ),
    diff(
      "src/a.ts",
      [],
      ["// @ts-expect-error the vendored types miss `cause`"],
    ),
    // a check script made stricter: same command plus a flag
    diff(
      "package.json",
      ['    "test": "node --test",'],
      ['    "test": "node --test --test-reporter=spec",'],
    ),
    diff(
      "package.json",
      ['    "lint": "eslint .",'],
      ['    "lint": "eslint . --max-warnings 0",'],
    ),
    // a lint rule turned on, a non-check script changed
    diff(
      "eslint.config.js",
      ['    "no-console": "warn",'],
      ['    "no-console": "error",'],
    ),
    diff(
      "package.json",
      ['    "dev": "vite",'],
      ['    "dev": "vite --port 5174",'],
    ),
    // skip as a word in source, not a test option
    diff("src/list.js", [], ["const skip = (n) => items.slice(n);"]),
  ];
  for (const d of clean) expect(whats(d), d).toEqual([]);
  expect(loosenedChecks("")).toEqual([]);
  expect(loosenedChecks("M\tsrc/a.ts\n")).toEqual([]);
});

test("a hit is waived by the task's skip verify or a Loosened: line in the message", () => {
  const hits = loosenedChecks(diff("src/a.ts", [], ["// @ts-ignore"]));
  expect(loosenedBlock(hits, true)).toBeUndefined();
  expect(loosenedBlock([], false)).toBeUndefined();
  expect(
    messageReason(
      'git commit -m "fix: x" -m "Loosened: upstream types are wrong"',
    ),
  ).toBe(true);
  expect(
    messageReason(
      "git commit -m \"$(cat <<'EOF'\nfix: x\n\nLoosened: flaky upstream API\nEOF\n)\"",
    ),
  ).toBe(true);
  expect(messageReason('git commit -m "fix: loosen the parser"')).toBe(false);
  expect(messageReason('git commit -m "Loosened:"')).toBe(false);
});

test("commitScope finds the folder and whether -a stages tracked changes", () => {
  expect(commitScope("git commit -m x")).toEqual({
    dir: undefined,
    all: false,
  });
  expect(commitScope("git commit -am x").all).toBe(true);
  expect(commitScope("git commit --all -m x").all).toBe(true);
  expect(commitScope("git commit --amend -m x").all).toBe(false);
  expect(commitScope('git commit -m "a -a b"').all).toBe(false);
  expect(commitScope("cd app && git commit -m x").dir).toBe("app");
  expect(commitScope("git -C /p/w commit -m x").dir).toBe("/p/w");
  expect(commitScope("git commit --dry-run").all).toBe(false);
});
