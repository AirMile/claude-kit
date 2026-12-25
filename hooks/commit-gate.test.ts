import { expect, test } from "claude-code/testing";

import { bash, stop, world, write } from "./flow-fixture";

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

test("a commit is denied while a medium task is unchecked, allowed once it passed a check", async ($, on) => {
  const w = world(on);
  await medium($, w);
  expect((await commit($)).deny).toContain("kit commit gate");
  await bash($ as never, "npm test");
  w.later(1000);
  expect((await commit($)).deny).toBeUndefined();
});

test("a light task and a non-commit command are never held", async ($, on) => {
  const w = world(on);
  await write($ as never, "/p/app/src/a.ts");
  w.later(1000);
  expect((await commit($)).deny).toBeUndefined();
  await medium($, w);
  expect(((await bash($ as never, "git status")) as Call).deny).toBeUndefined();
});

// The session root is the main checkout; the task's code is in a worktree under it, which the
// main checkout's git does not see (.git/info/exclude), so its print does not move with it.
const WT = "/p/app/.claude/worktrees/w";
async function worktreeTask($: unknown, w: ReturnType<typeof world>) {
  await stop($ as never); // a clean turn sets the session root's baseline
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `${WT}/src/${f}.ts`);
  w.later(1000);
}
const commitThere = ($: unknown) =>
  bash($ as never, `cd ${WT} && git commit -m x`) as Promise<Call>;

test("a worktree task is held until checked, whatever the main checkout's print says", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await worktreeTask($, w);
  expect((await commitThere($)).deny).toContain("kit commit gate");
  await bash($ as never, `cd ${WT} && npm test`);
  w.later(1000);
  expect((await commitThere($)).deny).toBeUndefined();
  const task = (
    w.store.flowTasks as Record<string, { away?: string; basePrint?: string }>
  ).s1;
  expect(task?.away).toBe(WT);
  expect(task?.basePrint).toBeUndefined();
});

test("another session's edit in the main checkout does not hold a checked worktree task", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await worktreeTask($, w);
  await bash($ as never, `cd ${WT} && npm test`);
  w.later(1000);
  git.work = "m2"; // the peer edits the main checkout only
  expect((await commitThere($)).deny).toBeUndefined();
  // An edit in the worktree after the check still opens it again.
  await write($ as never, `${WT}/src/a.ts`);
  w.later(1000);
  expect((await commitThere($)).deny).toContain("kit commit gate");
});

// Inbox 2026-11-27: the peer's edit lands between the turn's baseline and the first worktree
// edit, so the main checkout's print has moved when the task goes away. That move is not this
// task's code: it must not become a part of the main checkout the gate waits on.
test("another session's edit in the main checkout before the first worktree edit does not hold the commit", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await stop($ as never); // the session root's baseline: m1
  git.work = "m2"; // the peer edits the main checkout only
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `${WT}/src/${f}.ts`);
  w.later(1000);
  await bash($ as never, `cd ${WT} && npm test`);
  w.later(1000);
  expect((await commitThere($)).deny).toBeUndefined();
});

test("a check run in the main checkout does not count for a worktree task", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await worktreeTask($, w);
  const ran = (await bash($ as never, "npm test")) as { context?: string[] };
  expect(ran.context?.join("\n")).toContain(`this check ran outside ${WT}`);
  w.later(1000);
  expect((await commitThere($)).deny).toContain("kit commit gate");
  expect((await stop($ as never)).block).toBeDefined();
  // A path that leaves the worktree by `..` is outside it too.
  await bash($ as never, `cd ${WT}/src/../.. && npm test`);
  w.later(1000);
  expect((await commitThere($)).deny).toContain("kit commit gate");
  // A cd that may fail (`;`) or a second one is not followed: it counts nowhere.
  for (const cmd of [
    `cd ${WT}/gone; npm test`,
    `cd ${WT} && cd .. && npm test`,
    `cd ${WT} && command cd .. && npm test`,
    `cd ${WT} && command "cd" .. && npm test`,
  ]) {
    await bash($ as never, cmd);
    w.later(1000);
    expect((await commitThere($)).deny).toContain("kit commit gate");
  }
  // Run where the code is, it counts; a quoted cd too, and "cd" inside a quoted argument.
  await bash(
    $ as never,
    `cd "${WT}" && npm test -- -t "nav; cd .." -t "cd" # cd into the worktree`,
  );
  w.later(1000);
  expect((await commitThere($)).deny).toBeUndefined();
});

// The edit's repo is still being found (git is slow) while the commit or a check comes in.
const pause = () => new Promise<void>((r) => setTimeout(r, 100));
function held(
  git: { hold?: unknown },
  at?: (sub: string | undefined, cwd: string) => boolean,
) {
  let entered!: () => void;
  let release!: () => void;
  const inside = new Promise<void>((r) => (entered = r));
  const until = new Promise<void>((r) => (release = r));
  git.hold = { entered, until, at };
  return { inside, release };
}

test("a commit waits for the first worktree edit's repo to be found", async ($, on) => {
  const git = { index: "base", work: "m1" } as Parameters<typeof world>[2] & {};
  const w = world(on, {}, git);
  await stop($ as never);
  for (const f of ["a", "b", "c"])
    await write($ as never, `/p/app/src/${f}.ts`);
  git.work = "m2";
  await bash($ as never, "npm test");
  w.later(1000);
  const h = held(git);
  const editing = write($ as never, `${WT}/src/d.ts`); // the fourth file: medium now
  await h.inside;
  w.later(1000);
  const committing = commitThere($);
  await Promise.race([committing, pause()]); // the gate gets every chance to run first
  h.release();
  await editing;
  expect((await committing).deny).toContain("kit commit gate");
});

test("a second edit during the lookup does not end a check's wait for it", async ($, on) => {
  const git = { index: "base", work: "m1" } as Parameters<typeof world>[2] & {};
  const w = world(on, {}, git);
  await stop($ as never);
  for (const f of ["a", "b", "c"])
    await write($ as never, `/p/app/src/${f}.ts`);
  w.later(1000);
  const h = held(git);
  const editing = write($ as never, `${WT}/src/d.ts`); // the first in the worktree
  await h.inside;
  await write($ as never, "/p/app/README.md"); // not code: no lookup of its own
  w.later(1000);
  const ran = bash($ as never, "npm test"); // in the main checkout: must not count
  await Promise.race([ran, pause()]);
  h.release();
  await editing;
  await ran;
  w.later(1000);
  expect((await commitThere($)).deny).toContain("kit commit gate");
});

test("a worktree edit that starts while the gate reads the print is judged too", async ($, on) => {
  const git = { index: "base", work: "m1" } as Parameters<typeof world>[2] & {};
  const w = world(on, {}, git);
  await stop($ as never);
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `/p/app/src/${f}.ts`);
  git.work = "m2";
  await bash($ as never, "npm test");
  w.later(1000);
  const h = held(git, (sub, cwd) => sub === "ls-files" && cwd === "/p/app");
  const committing = commitThere($);
  await h.inside; // the gate is reading the main checkout's print
  await write($ as never, `${WT}/src/e.ts`);
  h.release();
  expect((await committing).deny).toContain("kit commit gate");
});

test("after a worktree task, a new task in the main checkout goes by its print again", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await worktreeTask($, w);
  await bash($ as never, `cd ${WT} && npm test`);
  w.later(1000);
  await stop($ as never); // verified: the worktree task ends here
  expect((w.store.flowTasks as Record<string, unknown>).s1).toBeUndefined();
  git.work = "m2"; // a shell edit in the main checkout: only git sees it
  expect((await stop($ as never)).block).toBeDefined();
  const task = (
    w.store.flowTasks as Record<string, { away?: string; basePrint?: string }>
  ).s1;
  expect(task?.away).toBeUndefined();
  expect(task?.basePrint).toBeDefined();
});

test("a worktree task reads its commands from the worktree's AGENTS.md", async ($, on) => {
  const read: string[] = [];
  on("fs.read", async (_$, e) => {
    read.push(String((e as { path?: string }).path));
    return { value: "## Commands\n- Test: `npm test`\n" };
  });
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await worktreeTask($, w);
  const task = (
    w.store.flowTasks as Record<
      string,
      { requiredRoot?: string; required?: string[] }
    >
  ).s1;
  expect(task?.requiredRoot).toBe(WT);
  expect(task?.required).toEqual(["test"]);
  expect(read).toContain(`${WT}/AGENTS.md`);
});

test("/commitgate off lets the commit through, on holds it again", async ($, on) => {
  const w = world(on);
  await medium($, w);
  expect(String((await run($, "off")).text)).toContain("off");
  expect((await commit($)).deny).toBeUndefined();
  expect(String((await run($, "on")).text)).toContain("on");
  expect((await commit($)).deny).toContain("kit commit gate");
  expect(String((await run($, "status")).text)).toContain("on");
});

test("/commitgate observe never denies, logs what it would hold, and status shows it", async ($, on) => {
  const w = world(on);
  await medium($, w);
  expect(String((await run($, "observe")).text)).toContain("observe");
  expect((await commit($)).deny).toBeUndefined();
  const logged = (
    w.store.flowLog as {
      event: string;
      track?: string;
      reason?: string;
      at: number;
    }[]
  ).filter((e) => e.event === "gate-observe");
  expect(logged.length).toBe(1);
  expect(logged[0]?.track).toBe("medium");
  expect(logged[0]?.reason).toContain("a passing check");
  expect(typeof logged[0]?.at).toBe("number");
  const status = String((await run($, "status")).text);
  expect(status).toContain("observe");
  expect(status).toContain("would have held 1 commit");
  // A verified commit is not logged.
  await bash($ as never, "npm test");
  w.later(1000);
  expect((await commit($)).deny).toBeUndefined();
  expect(
    (w.store.flowLog as { event: string }[]).filter(
      (e) => e.event === "gate-observe",
    ).length,
  ).toBe(1);
  expect(String((await run($, "on")).text)).toContain("on");
});

test("a dry-run commit is answered with the stamp, a light task too", async ($, on) => {
  const w = world(on);
  await write($ as never, "/p/app/src/a.ts");
  w.later(1000);
  const ask = async () =>
    (
      (await bash($ as never, "git commit --dry-run --short")) as {
        context?: string[];
      }
    ).context?.join("\n") ?? "";
  expect(await ask()).toContain("`Verified: none`");
  await bash($ as never, "npm test");
  w.later(1000);
  expect(await ask()).toContain("`Verified: tests`");
});

test("the stamp outlives the task's end, on exactly that code and in that chat", async ($, on) => {
  const git = { index: "a", work: "a" };
  const w = world(on, {}, git);
  on("session.end", async () => ({ sessionId: "s1" }));
  await stop($ as never); // the code the task starts from
  await write($ as never, "/p/app/src/a.ts");
  git.work = "b";
  w.later(1000);
  const ask = async (command = "git commit --dry-run --short") =>
    ((await bash($ as never, command)) as { context?: string[] }).context?.join(
      "\n",
    ) ?? "";
  await bash($ as never, "npm test");
  w.later(1000);
  expect((await stop($ as never)).block).toBeUndefined();
  expect((w.store.flowTasks as Record<string, unknown>).s1).toBeUndefined();
  expect(await ask()).toContain("`Verified: tests`");
  // a dry run in another repo, or where the gate cannot tell, is not about this code
  for (const at of [
    "git -C /other commit --dry-run",
    "cd /other && git commit --dry-run",
    "cd /other; git commit --dry-run",
    "git -C .claude/worktrees/a commit --dry-run",
    "git -C $R commit --dry-run",
    "git --git-dir=/other/.git commit --dry-run",
    "GIT_DIR=/other/.git git commit --dry-run",
    "git -C . -C .claude/worktrees/a commit --dry-run",
    "git -c color.ui=false -C .claude/worktrees/a commit --dry-run",
    "git --no-pager -C .claude/worktrees/a commit --dry-run",
    "git --git-dir .claude/worktrees/a/.git commit --dry-run",
    // the code may change before the dry run sees it
    "git apply fix.patch && git add -u && git commit --dry-run",
    "node gen.js; git commit --dry-run",
    // an ignored file is in no fingerprint
    "git add -f generated.js && git commit --dry-run",
    "git add --forc generated.js && git commit --dry-run",
    'git add "-f" generated.js && git commit --dry-run',
    "git add -A '-f' && git commit --dry-run",
    'git add ""-f generated.js && git commit --dry-run',
    "git add * && git commit --dry-run", // a file may be called `-f`
    // a folder in pieces
    'git -C ".claude/"worktrees/a commit --dry-run',
    'git -C .claude/"worktrees/a" commit --dry-run',
    'cd ".claude/"worktrees/a && git commit --dry-run',
  ])
    expect(await ask(at), at).toContain("`Verified: none`");
  for (const at of [
    "cd src && git commit --dry-run",
    "git -C src commit --dry-run",
    "git add -A && git status --short && git commit --dry-run --short",
    'git -C "src" add -u && git commit --dry-run',
    'git add -- src/a.ts "src/b c.ts" && git commit --dry-run',
  ])
    expect(await ask(at), at).toContain("`Verified: tests`");
  git.work = "c"; // changed outside the chat's own tools
  expect(await ask()).toContain("`Verified: none`");
  git.work = "b";
  expect(await ask()).toContain("`Verified: tests`");
  await $.session.end({ reason: "clear" } as never);
  expect(await ask()).toContain("`Verified: none`");
});

test("no stamp outlives the task in a subfolder of the repo: the rest of it is in no print", async ($, on) => {
  const git = { index: "a", work: "a" };
  const w = world(on, {}, git, undefined, undefined, {
    root: "/p/app/web",
    top: "/p/app",
  });
  await stop($ as never);
  await write($ as never, "/p/app/web/src/a.ts");
  git.work = "b";
  w.later(1000);
  const ask = async (command: string) =>
    ((await bash($ as never, command)) as { context?: string[] }).context?.join(
      "\n",
    ) ?? "";
  await bash($ as never, "npm test");
  w.later(1000);
  expect(await ask("git commit --dry-run")).toContain("`Verified: tests`");
  expect((await stop($ as never)).block).toBeUndefined();
  for (const c of [
    "git add -A && git commit --dry-run",
    "git commit --dry-run",
  ])
    expect(await ask(c), c).toContain("`Verified: none`");
});

// A commit of docs only (`gateDocs`: .md, .txt, the root docs/) waits for no verification, even
// with unverified code open in the task; one code file in it and the task holds it again.
const DOCS_DIFF = [
  "diff --git a/README.md b/README.md",
  "--- a/README.md",
  "+++ b/README.md",
  "@@ -1,1 +1,1 @@",
  "-old",
  "+new",
  "diff --git a/docs/guide.md b/docs/guide.md",
  "--- /dev/null",
  "+++ b/docs/guide.md",
  "@@ -0,0 +1,1 @@",
  "+# Guide",
].join("\n");
const CODE_DIFF = [
  "diff --git a/src/a.ts b/src/a.ts",
  "--- a/src/a.ts",
  "+++ b/src/a.ts",
  "@@ -1,1 +1,1 @@",
  "-const a = 1;",
  "+const a = 2;",
].join("\n");

test("a docs-only commit is not held by an unverified task, a mixed one is", async ($, on) => {
  const git = { index: "a", work: "a", staged: DOCS_DIFF };
  const w = world(on, {}, git);
  await medium($, w);
  expect((await commit($)).deny).toBeUndefined();
  await run($, "observe");
  expect((await commit($)).deny).toBeUndefined();
  const logged = ((w.store.flowLog ?? []) as { event: string }[]).filter(
    (e) => e.event === "gate-observe",
  );
  expect(logged.length).toBe(0);
  await run($, "on");
  git.staged = `${DOCS_DIFF}\n${CODE_DIFF}`;
  expect((await commit($)).deny).toContain("kit commit gate");
});

test("a docs-only commit still waits when the call names a code path or amends", async ($, on) => {
  const w = world(on, {}, { index: "a", work: "a", staged: DOCS_DIFF });
  await medium($, w);
  const go = (cmd: string) => bash($ as never, cmd) as Promise<Call>;
  expect(
    (await go("git add docs/guide.md && git commit -m x")).deny,
  ).toBeUndefined();
  // `a.ts` from a folder the gate does not know (an earlier `cd`): not seen as docs.
  expect((await go("git add a.ts && git commit -m x")).deny).toContain(
    "kit commit gate",
  );
  // An amend keeps the code of the commit it rewrites.
  expect((await go("git commit --amend -m x")).deny).toContain(
    "kit commit gate",
  );
  // git takes a unique prefix of an option; `..` may leave the docs folder.
  expect((await go("git commit --amen -m x")).deny).toContain(
    "kit commit gate",
  );
  expect((await go("git add docs/../n.ts && git commit -m x")).deny).toContain(
    "kit commit gate",
  );
});

test("a docs-only commit may name the root docs folder, not a nested one or a grader", async ($, on) => {
  const git = { index: "a", work: "a", staged: DOCS_DIFF };
  const w = world(on, {}, git);
  await medium($, w);
  const go = (cmd: string) => bash($ as never, cmd) as Promise<Call>;
  expect((await go("git add docs && git commit -m x")).deny).toBeUndefined();
  expect((await go("git add docs/ && git commit -m x")).deny).toBeUndefined();
  expect((await go("git add src/docs && git commit -m x")).deny).toContain(
    "kit commit gate",
  );
  // A grader is .md, and a check: the task holds it.
  git.staged = [
    "diff --git a/evals/a/graders/ok.md b/evals/a/graders/ok.md",
    "--- a/evals/a/graders/ok.md",
    "+++ b/evals/a/graders/ok.md",
    "@@ -3,1 +3,1 @@",
    '-pattern: "^2\\n"',
    '+pattern: "."',
  ].join("\n");
  expect((await go("git commit -m x")).deny).toContain("kit commit gate");
});
