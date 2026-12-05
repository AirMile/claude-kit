import { expect, test } from "claude-code/testing";

import { bash, world, write } from "./flow-fixture";

// The commit gate's loosened-check scan through the real hook (commit-gate-policy-scan.ts).
type Call = { deny?: string };
const run = ($: unknown, args: string) =>
  (
    $ as { command: { run: (i: never) => Promise<{ text?: string }> } }
  ).command.run({
    command: "commitgate",
    args,
  } as never);
const commit = ($: unknown) =>
  bash($ as never, "git commit -m x") as Promise<Call>;

async function medium($: unknown, w: ReturnType<typeof world>) {
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `/p/app/src/${f}.ts`);
  w.later(1000);
}

// The staged diff the gate scans (`git diff --cached`).
const SKIPPED = [
  "diff --git a/tests/a.test.js b/tests/a.test.js",
  "--- a/tests/a.test.js",
  "+++ b/tests/a.test.js",
  "@@ -4,1 +4,1 @@",
  '-test("adds", () => {',
  '+test.skip("adds", () => {',
].join("\n");

test("a loosened check holds a commit with no task, and a Loosened: line lets it go", async ($, on) => {
  world(on, {}, { index: "a", work: "a", staged: SKIPPED });
  const held = (await commit($)).deny ?? "";
  expect(held).toContain("no loosened check");
  expect(held).toContain("tests/a.test.js:4");
  const why = (await bash(
    $ as never,
    'git commit -m "fix: x" -m "Loosened: the API it hits is down this week"',
  )) as Call;
  expect(why.deny).toBeUndefined();
});

test("a clean staged diff (a renamed test) never holds", async ($, on) => {
  world(
    on,
    {},
    { index: "a", work: "a", staged: SKIPPED.replace("+test.skip(", "+test(") },
  );
  expect((await commit($)).deny).toBeUndefined();
});

test("observe mode logs a loosened check as gate-observe and lets the commit through", async ($, on) => {
  const w = world(on, {}, { index: "a", work: "a", staged: SKIPPED });
  await run($, "observe");
  expect((await commit($)).deny).toBeUndefined();
  const logged = (
    w.store.flowLog as { event: string; reason?: string }[]
  ).filter((e) => e.event === "gate-observe");
  expect(logged.length).toBe(1);
  expect(logged[0]?.reason).toContain("loosened check");
  await run($, "off");
  expect((await commit($)).deny).toBeUndefined();
});

test("a verified medium task is still held for a loosened check", async ($, on) => {
  const w = world(on, {}, { index: "a", work: "a", staged: SKIPPED });
  await medium($, w);
  await bash($ as never, "npm test");
  w.later(1000);
  const deny = (await commit($)).deny ?? "";
  expect(deny).toContain("no loosened check");
  expect(deny).not.toContain("still needs");
});
