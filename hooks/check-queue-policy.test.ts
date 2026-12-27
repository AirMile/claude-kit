import { expect, test } from "claude-code/testing";

import {
  backgroundFile,
  HEAVY_MS,
  isHeavy,
  KEEP_RUNS,
  queueKey,
  readSlot,
  type Runs,
  SLOW_MS,
  slotNote,
  slowSuite,
  statusText,
  withRun,
} from "./check-queue-policy";

test("a check is remembered by its project and its own words", () => {
  const root = "/u/Projects/app";
  for (const [command, key] of [
    ["npm test", "app: npm test"],
    ["npm run test > /tmp/o.txt 2>&1; echo exit=$?", "app: npm test"],
    ["npm test | tail -5", "app: npm test"],
    ["npm run lint && npx tsc --noEmit", "app: npm run lint && tsc --noEmit"],
    ["cd /u/Projects/game && tools/test.sh sim", "game: tools/test.sh sim"],
    ["(claude plugin test . > o.txt) & wait", "app: claude plugin test ."],
    [
      "for t in a b; do node hooks/$t.test.cjs; done",
      "app: node hooks/$t.test.cjs",
    ],
    ["cd ../web && npm test", "web: npm test"],
    ["cd packages/ui && npm test", "ui: npm test"],
    ["sh tools/playtest.sh 50", "app: sh tools/playtest.sh 50"],
    [
      "tools/.venv/bin/python tools/mt5_compile.py",
      "app: tools/.venv/bin/python tools/mt5_compile.py",
    ],
    [
      "godot --headless --path . --import",
      "app: godot --headless --path . --import",
    ],
  ] as const)
    expect(queueKey(command, root)).toBe(key);
  const tree = `${root}/.claude/worktrees/x`;
  expect(queueKey("npm test", tree)).toBe("app: npm test");
  expect(queueKey("cd packages/ui && npm test", tree)).toBe("ui: npm test");
  expect(queueKey("make integration", root)).toBe(undefined);
  expect(queueKey("make integration", root, true)).toBe(
    "app: make integration",
  );
});

test("no check, no key", () => {
  for (const command of [
    "ls -la",
    "cat tools/test.sh",
    "echo npm test",
    "npm run dev",
    "sleep 60",
    "docker ps",
    "scripts/deploy.sh prod",
    "sh scripts/dev.sh",
    "git commit -m 'npm test'",
  ])
    expect(queueKey(command, "/p/app")).toBe(undefined);
});

test("a long run makes a check heavy, enough quick ones make it light again", () => {
  expect(withRun(undefined, HEAVY_MS - 1, 1)).toBe(undefined);
  expect(isHeavy(undefined)).toBe(false);
  let runs: Runs = withRun(undefined, HEAVY_MS, 1)!;
  for (let i = 0; i < KEEP_RUNS; i++) {
    expect(isHeavy(runs)).toBe(true); // one that stopped early changes nothing yet
    runs = withRun(runs, 900, 2 + i)!;
  }
  expect(isHeavy(runs)).toBe(false);
});

test("only the helper's own line gives a slot", () => {
  expect(readSlot('{"slot":"held","waited":12}\n').slot).toBe("held");
  for (const line of ["", "oops", '{"slot":"all"}', "null"])
    expect(readSlot(line)).toEqual({ slot: "none", waited: 0 });
});

test("a short wait goes unsaid; a long one and a run beside another do not", () => {
  expect(slotNote({ slot: "held", waited: 900 })).toBe(undefined);
  expect(slotNote({ slot: "none", waited: 9000 })).toBe(undefined);
  expect(slotNote({ slot: "held", waited: 65_000, by: "game: t.sh" })).toMatch(
    /waited 1m 5s .*\(game: t\.sh\)/,
  );
  expect(slotNote({ slot: "busy", waited: 300_000 })).toMatch(/beside it/);
});

test("a background run is told by its id, its output file by the answer", () => {
  const text =
    "Command running in background with ID: b1. Output is being written to: /t/my app/tasks/b1.output. You will be notified";
  expect(backgroundFile({ backgroundTaskId: "b1" }, text)).toEqual({
    file: "/t/my app/tasks/b1.output",
  });
  expect(backgroundFile({ backgroundTaskId: "b1" }, "")).toEqual({});
  expect(backgroundFile({ stdout: text }, text)).toBe(undefined);
});

test("only a test suite that is long every time counts as slow", () => {
  const long = { ms: Array(KEEP_RUNS).fill(SLOW_MS), at: 1 };
  const of = (own: string) =>
    slowSuite(queueKey(own, "/p/app") ?? "no: check", long);
  for (const own of [
    "npm test",
    "tools/.venv/bin/pytest tools/tests",
    "cargo test",
    "scripts/test.sh",
    "bash tools/test.sh",
    "npx vitest run && npx playwright test",
  ])
    expect(of(own)).toBe("app");
  for (const own of [
    "npm run build",
    "tools/playtest.sh 50",
    "scripts/check-boot.sh",
    "claude plugin eval .",
    "python tests/data/make.py",
    "tools/playtest.sh --scenario fixtures/test.json",
    "node scripts/eval.js data/test.jsonl",
    "claude plugin eval evals/test.json",
    "npm run build && npm test",
  ])
    expect(of(own)).toBe(undefined);
  const key = "app: npm test";
  expect(slowSuite(key, undefined)).toBe(undefined);
  expect(slowSuite(key, { ms: long.ms.slice(1), at: 1 })).toBe(undefined);
  expect(
    slowSuite(key, { ms: [...long.ms.slice(1), SLOW_MS - 1], at: 1 }),
  ).toBe(undefined);
});

test("status names the switch and the heavy checks", () => {
  expect(statusText(true, {})).toMatch(/queue: off/);
  expect(
    statusText(false, { "app: npm test": { ms: [61_000], at: 1 } }),
  ).toMatch(/app: npm test · 1m 1s/);
});
