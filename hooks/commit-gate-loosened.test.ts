import { expect, test } from "claude-code/testing";

import { bash, stop, world, write } from "./flow-fixture";
import { CHANGE_LABELS } from "./flow-policy";
import { labelAnswer } from "./label-fixture";
import { LABELS } from "./model-policy";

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

// git's answers for a worktree that holds the skip while the index is clean.
const unstaged =
  (
    extra: (
      argv: string[],
    ) => { exitCode?: number; stdout: string } | undefined = () => undefined,
  ) =>
  (argv: readonly string[]) =>
    extra(argv) ??
    (argv[1] === "diff" && argv[2] === "HEAD"
      ? { stdout: SKIPPED }
      : argv[1] === "diff" && argv[2] === "--cached"
        ? { stdout: "" }
        : undefined);

test("a git add in the same call is scanned as what the commit takes in", async ($, on) => {
  world(on, {}, { index: "a", work: "a", answer: unstaged() });
  expect((await commit($)).deny).toBeUndefined(); // the index alone is clean
  const deny = (
    (await bash($ as never, "git add -A && git commit -m x")) as Call
  ).deny;
  expect(deny ?? "").toContain("tests/a.test.js:4");
  // every commit in the call: the second one's -a takes the skip
  const two = (await bash(
    $ as never,
    'git commit -m "a" && git commit -am "b"',
  )) as Call;
  expect(two.deny ?? "").toContain("no loosened check");
});

test("an untracked test file the call adds is scanned", async ($, on) => {
  const added = (argv: readonly string[]) =>
    argv[1] === "ls-files"
      ? { stdout: "tests/new.test.js\0" }
      : argv.includes("--no-index")
        ? { exitCode: 1, stdout: SKIPPED.replace(/a\.test/g, "new.test") }
        : undefined;
  world(on, {}, { index: "a", work: "a", answer: unstaged(added) });
  const deny = (
    (await bash(
      $ as never,
      "git add tests/new.test.js && git commit -m x",
    )) as Call
  ).deny;
  expect(deny ?? "").toContain("tests/new.test.js");
});

test("a failed diff or a call it cannot read holds; no repo at all does not", async ($, on) => {
  let repo = true;
  world(
    on,
    {},
    {
      index: "a",
      work: "a",
      answer: (argv) =>
        argv[1] === "rev-parse" && !repo
          ? { exitCode: 128, stdout: "", stderr: "fatal: not a git repository" }
          : argv[1] === "diff"
            ? { exitCode: 128, stdout: "" }
            : undefined,
    },
  );
  expect((await commit($)).deny ?? "").toContain(
    "cannot see what this commit takes in",
  );
  const sed = (
    (await bash(
      $ as never,
      "sed -i '' s/x/y/ a.test.js && git commit -am x",
    )) as Call
  ).deny;
  expect(sed ?? "").toContain("may change the files");
  repo = false;
  expect((await commit($)).deny).toBeUndefined();
});

test("a failed repo lookup holds; only git's own 'not a git repository' lets it go", async ($, on) => {
  let lookup: "failed" | "none" = "failed";
  world(
    on,
    {},
    {
      index: "a",
      work: "a",
      staged: SKIPPED,
      answer: (argv) =>
        argv[1] === "rev-parse" && argv[2] === "--git-dir"
          ? lookup === "failed"
            ? { exitCode: 124, stdout: "" } // a timeout or another failure
            : {
                exitCode: 128,
                stdout: "",
                stderr: "fatal: not a git repository",
              }
          : undefined,
    },
  );
  expect((await commit($)).deny ?? "").toContain(
    "cannot see what this commit takes in",
  );
  lookup = "none";
  expect((await commit($)).deny).toBeUndefined();
});

test("only the commit's own message waives: not an echo, a thin reason or another command", async ($, on) => {
  const msg = (argv: readonly string[]) =>
    argv.includes("--no-index") && argv.at(-1) === "msg.txt"
      ? {
          exitCode: 1,
          stdout:
            "+++ b/msg.txt\n+fix: x\n+\n+Loosened: the upstream API is down\n",
        }
      : undefined;
  world(on, {}, { index: "a", work: "a", staged: SKIPPED, answer: msg });
  for (const c of [
    'echo "Loosened: the upstream API is down" && git commit -m x',
    'git commit -m "fix: x" -m "Loosened: ok"',
    'git commit -m "x" -m "Loosened: real reason here" && git commit --amend --no-edit',
  ])
    expect(((await bash($ as never, c)) as Call).deny ?? "", c).toContain(
      "no loosened check",
    );
  expect(
    ((await bash($ as never, "git commit -F msg.txt")) as Call).deny,
  ).toBeUndefined();
});

// Another session's skip is staged; git's own answers: a path limits the diff, the index holds it.
const peerStaged = (argv: readonly string[]) =>
  argv[1] === "diff"
    ? { stdout: argv[2] === "--cached" ? SKIPPED : "" }
    : undefined;

test("a commit of named paths is not held for what another session staged", async ($, on) => {
  world(on, {}, { index: "a", work: "a", answer: peerStaged });
  for (const c of [
    "git commit --only src/a.ts -m x",
    "git commit -m x -- src/a.ts",
  ])
    expect(((await bash($ as never, c)) as Call).deny, c).toBeUndefined();
  // these take the staged skip along
  for (const c of [
    "git commit -m x",
    "git commit -m x 2>/dev/null",
    "git commit -i src/a.ts -m x",
    "git commit -m x -- src/a.ts && git commit -m y",
  ])
    expect(((await bash($ as never, c)) as Call).deny ?? "", c).toContain(
      "tests/a.test.js:4",
    );
});

test("a loosened check in the named paths themselves still holds", async ($, on) => {
  world(on, {}, { index: "a", work: "a", answer: unstaged() });
  const deny = (
    (await bash($ as never, "git commit -m x -- tests/a.test.js")) as Call
  ).deny;
  expect(deny ?? "").toContain("tests/a.test.js:4");
});

test("a held commit whose message file cannot be read says so", async ($, on) => {
  world(
    on,
    {},
    {
      index: "a",
      work: "a",
      staged: SKIPPED,
      answer: (argv) =>
        argv.includes("--no-index")
          ? { exitCode: 128, stdout: "", stderr: "fatal: no such file" }
          : undefined,
    },
  );
  const held = async (command: string) =>
    ((await bash($ as never, command)) as Call).deny ?? "";
  for (const word of ["$M", "gone.txt"]) {
    const deny = await held(`git commit -F ${word}`);
    expect(deny).toContain("no loosened check");
    expect(deny).toContain(`could not read the message (\`-F ${word}\`)`);
  }
  expect(await held("git commit -m x")).not.toContain("could not read");
});

test("a commit after `cd ~/…` is scanned in that folder", async ($, on) => {
  const cwds: (string | undefined)[] = [];
  const answer = (argv: readonly string[], cwd?: string) => {
    if (argv.includes("--cached")) cwds.push(cwd);
    return undefined;
  };
  world(on, {}, { index: "a", work: "a", staged: SKIPPED, answer });
  on("env.get", async (_$, e) => ({
    value: e.name === "HOME" ? "/Users/me" : undefined,
  }));
  const deny =
    ((await bash($ as never, "cd ~/p/app && git commit -m x")) as Call).deny ??
    "";
  expect(deny).toContain("tests/a.test.js:4");
  expect(cwds).toEqual(["/Users/me/p/app"]);
});

test("with no task open, a bare skip verify waives that turn's commits only", async ($, on) => {
  const w = world(
    on,
    { mode: "off" },
    { index: "a", work: "a", staged: SKIPPED },
  );
  on("model.classify", async () => ({ value: LABELS.question }));
  on("model.complete", async (_$, e) =>
    labelAnswer(e.prompt, { change: CHANGE_LABELS.none }),
  );
  on("prompt.submit", async (_$, e) => ({ text: e.text }));
  on("session.end", async () => ({ sessionId: "s1" }));
  const say = (text: string, kind = "composer") =>
    $.prompt.submit({ text, origin: { kind } } as never);
  const held = async () => (await commit($)).deny ?? "";
  await say("commit it");
  expect(await held()).toContain("no loosened check");
  expect((w.store.flowTasks as Record<string, unknown>)?.s1).toBeUndefined();
  await say("skip verify");
  expect(await held()).toBe("");
  await say("and commit the next one too"); // the next prompt: over
  expect(await held()).toContain("no loosened check");
  for (const text of [
    "why did CI skip tests on main yesterday? then commit the fix",
    "waarom was er geen review?",
    "er was geen review, commit",
  ]) {
    await say(text);
    expect(await held(), text).toContain("no loosened check");
  }
  await say("skip verify", "peer"); // not typed by the user
  expect(await held()).toContain("no loosened check");
  // over with the turn, however the next one starts
  await say("skip verify");
  await stop($ as never);
  expect(await held()).toContain("no loosened check");
  await say("skip verify"); // interrupted: no turn end
  await say("take over", "peer");
  expect(await held()).toContain("no loosened check");
  await say("skip verify");
  await $.session.end({ reason: "clear" } as never);
  expect(await held()).toContain("no loosened check");
  // the turn opens a task of its own: that one needs its evidence
  await say("skip verify");
  await medium($, w);
  expect((w.store.flowTasks as Record<string, unknown>).s1).toBeDefined();
  expect(await held()).toContain("no loosened check");
});

test("a request or question that only names skipping tests keeps the commit held", async ($, on) => {
  const git = { index: "a", work: "a", staged: SKIPPED };
  const w = world(on, { mode: "off" }, git);
  let kind: string = LABELS.routine;
  let change: string = CHANGE_LABELS.medium;
  on("model.classify", async () => ({ value: kind }));
  on("model.complete", async (_$, e) => labelAnswer(e.prompt, { change }));
  on("prompt.submit", async (_$, e) => ({ text: e.text }));
  const say = (text: string) =>
    $.prompt.submit({ text, origin: { kind: "composer" } } as never);
  const held = async () => (await commit($)).deny ?? "";
  await say("add a flag so the CLI can skip tests");
  await medium($, w);
  git.work = "b";
  expect(await held()).toContain("this medium task still needs");
  expect(await held()).toContain("no loosened check");
  [kind, change] = [LABELS.question, CHANGE_LABELS.none];
  await say("why did you skip tests?");
  expect(await held()).toContain("this medium task still needs");
  expect(await held()).toContain('send only "skip verify"');
  await say("skip verify"); // the ask alone
  expect(await held()).toBe("");
});
