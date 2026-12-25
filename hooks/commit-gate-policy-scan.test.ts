import { expect, test } from "claude-code/testing";

import {
  docsOnly,
  gateDocs,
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
    `+++ b/${file}`, // a deleted file is spelled out in its own test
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
    // lost coverage the first scan missed (P1-c)
    [
      diff(
        "tests/a.test.js",
        ['test.each(rows)("adds %i", (n) => {'],
        ['test.skip.each(rows)("adds %i", (n) => {'],
      ),
      "skipped or focused",
    ],
    [
      diff("tests/a.test.ts", [], ['  .skip("adds", () => {']),
      "skipped or focused",
    ],
    [diff("tests/a.test.ts", [], ["    skip: true,"]), "skipped or focused"],
    [
      diff("tests/test_cart.py", [], ["@pytest.mark.skip(reason='slow')"]),
      "skipped or focused",
    ],
    [diff("cart_test.go", [], ['\tt.Skip("flaky")']), "skipped or focused"],
    [
      diff("cart_test.go", ["func TestTotal(t *testing.T) {"], []),
      "a removed test",
    ],
    [diff("tests/test_cart.py", ["def test_total():"], []), "a removed test"],
    [
      diff("cart_test.go", ['\t\tt.Errorf("got %d", got)'], []),
      "a removed assertion",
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
  expect(messageReason("fix: x\n\nLoosened: upstream types are wrong")).toBe(
    true,
  );
  expect(messageReason("fix: loosen the parser")).toBe(false);
  expect(messageReason("Loosened:")).toBe(false);
});

test("a reason needs substance: three words, not a placeholder", () => {
  for (const thin of [
    "Loosened: ok",
    "Loosened: abc",
    "Loosened: todo fix this later",
    "Loosened: temp",
    "Loosened: why not",
  ])
    expect(messageReason(`fix: x\n\n${thin}`), thin).toBe(false);
  // a reason next to the hit too
  for (const line of [
    "// eslint-disable-next-line no-console -- ok",
    "// @ts-expect-error abc",
    "// @ts-ignore todo later fix",
  ])
    expect(whats(diff("src/a.ts", [], [line])).length, line).toBe(1);
});

test("a deleted test file, a commented-out test and a replacement in another file are found", () => {
  const gone = [
    "diff --git a/cart_test.go b/cart_test.go",
    "deleted file mode 100644",
    "--- a/cart_test.go",
    "+++ /dev/null",
    "@@ -1,3 +0,0 @@",
    "-package cart",
    "-func TestTotal(t *testing.T) {",
    "-}",
  ].join("\n");
  expect(whats(gone)).toEqual(["a deleted test file"]);
  // a block comment opened and closed around lines the change kept
  const wrap = [
    "diff --git a/tests/a.test.js b/tests/a.test.js",
    "--- a/tests/a.test.js",
    "+++ b/tests/a.test.js",
    "@@ -3,0 +4 @@",
    "+/*",
    "@@ -6,0 +8 @@",
    "+*/",
  ].join("\n");
  expect(whats(wrap)).toEqual(["a block comment around existing test code"]);
  // a new comment block on its own is no wrap
  const doc = diff("tests/a.test.js", [], ["/*", " * helpers", " */"]);
  expect(whats(doc)).toEqual([]);
  // a removed test is not cancelled by a new test in another file
  const moved = [
    diff(
      "tests/cart.test.js",
      ['test("empty cart", () => {', "  assert.equal(total([]), 0);"],
      [],
    ),
    diff(
      "tests/price.test.js",
      [],
      ['test("formats", () => {', '  assert.equal(fmt(1), "1");'],
    ),
  ].join("\n");
  expect(whats(moved)).toEqual(["a removed test", "a removed assertion"]);
});

test("docsOnly: a diff of docs files only, never an empty or mixed one", () => {
  const docs = [
    diff("README.md", ["old"], ["new"]),
    diff("docs/specs/x.yaml", [], ["a: 1"]),
    diff("notes/todo.txt", ["a"], []),
    diff("doc/guide.html", [], ["<p>"]),
    diff("docs/new name.md", [], ["x"], "docs/old name.md"),
    // git quotes a path with special characters
    [
      'diff --git "a/docs/caf\\303\\251.md" "b/docs/caf\\303\\251.md"',
      "+x",
    ].join("\n"),
  ];
  for (const d of docs) expect(docsOnly(d)).toBe(true);
  expect(docsOnly(docs.join("\n"))).toBe(true);
  expect(docsOnly("")).toBe(false);
  expect(docsOnly(`${docs[0]}\n${diff("src/a.ts", [], ["x"])}`)).toBe(false);
  // A renamed file is code when either side is.
  expect(docsOnly(diff("docs/a.md", [], [], "src/a.ts"))).toBe(false);
  expect(docsOnly(diff("src/a md.ts", [], ["x"]))).toBe(false);
  // Every split of a header with spaces counts, not only the outer two.
  expect(
    docsOnly(
      "diff --git a/src/x.md c/y.ts b/docs/k.md q/z.md\n+++ b/docs/k.md q/z.md",
    ),
  ).toBe(false);
  // A docs file whose text reads like a code file's header changes nothing.
  expect(docsOnly(diff("README.md", [], ["++ b/src/a.ts"]))).toBe(true);
});

// The gate narrows flow's docs rule: a docs/ folder outside the root holds code, and some .md
// or .txt files are checks or config.
test("gateDocs: no code under a nested docs/, no check or config spelled as docs", () => {
  for (const p of [
    "README.md",
    "skills/x/AGENTS.md",
    "pkg/docs/guide.md",
    "notes/todo.TXT",
    "docs/specs/x.yaml",
    "Doc/diagram.png",
    "docs/",
    "./docs/a.md",
    "docs\\win.md",
  ])
    expect(gateDocs(p)).toBe(true);
  for (const p of [
    "app/docs/page.tsx",
    "src/doc/gen.ts",
    "pkg/docs/",
    "evals/commit-no-push/graders/committed.md",
    "evals/x/prompt.md",
    "AGENTS.md",
    "agents.md",
    "requirements.txt",
    "py/requirements-dev.txt",
    "CMakeLists.txt",
    "tests/golden/out.txt",
    "src/__tests__/case.md",
    "src/a.ts",
    "docs",
  ])
    expect(gateDocs(p)).toBe(false);
  expect(docsOnly(diff("app/docs/page.tsx", [], ["x"]))).toBe(false);
  expect(docsOnly(diff("evals/x/graders/a.md", ["pattern: 1"], []))).toBe(
    false,
  );
  expect(docsOnly(diff("AGENTS.md", ["- Test: `npm test`"], []))).toBe(false);
});

test("`fit` is a focused test only as a call of its own in JavaScript or TypeScript", () => {
  for (const [file, line] of [
    ["src/fonts.rs", "    let size = fit(GROUP);"],
    ["src/fonts.rs", "fn fit(width: u32) -> u32 {"],
    ["train.py", "model.fit(x, y)"],
    ["train.py", "fit(x, y)"],
    ["notes/plan.md", "the best fit (default) wins"],
    ["src/view.ts", "this.camera.fit(box);"],
    ["src/view.ts", "const $fit = $fit(box);"],
  ] as const)
    expect(whats(diff(file, [], [line])), line).toEqual([]);
  for (const [file, line] of [
    ["tests/a.test.ts", 'fit("adds", () => {'],
    ["specs/cart.ts", "fit(name, () => {"],
    ["src/a.jsx", "each(cases, (c) => fit(c.name, c.run));"],
    ["src/a.mjs", "  fit(`adds`, run);"],
    ["src/A.vue", 'fit("adds", run);'],
    ["src/a.py", 'xit("adds")'], // the other names mean nothing else
    ["src/a.ts", 'xdescribe("adds", () => {'],
  ] as const)
    expect(whats(diff(file, [], [line])), line).toEqual([
      "a skipped or focused test",
    ]);
});

test("a file name git writes its own way (a space, an accent) is read as that name", () => {
  for (const name of ["b/specs/cart flow.ts\t", '"b/specs/caf\\303\\251.ts"']) {
    const text = `--- /dev/null\n+++ ${name}\n@@ -0,0 +1 @@\n+fit("adds", run);`;
    expect(whats(text), name).toEqual(["a skipped or focused test"]);
  }
});
