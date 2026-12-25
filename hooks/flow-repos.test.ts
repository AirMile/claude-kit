import { expect, test } from "claude-code/testing";

import { bash, stop, world, write } from "./flow-fixture";

// A task whose code lands in more than one repo: each repo's checks count for that repo, and
// the task holds until every repo whose code changed has its own passing check.
const A = "/p/app/.claude/worktrees/a";
const B = "/p/app/.claude/worktrees/b";
type Ran = { context?: string[] };

async function twoRepos($: unknown, w: ReturnType<typeof world>) {
  await stop($ as never); // a clean turn sets the session root's baseline
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `${A}/src/${f}.ts`);
  await write($ as never, `${B}/lib/e.ts`);
  w.later(1000);
}

test("a check in either repo counts for that repo, not 'outside' the other", async ($, on) => {
  const w = world(on, {}, { index: "base", work: "m1" });
  await twoRepos($, w);
  for (const repo of [A, B]) {
    const ran = (await bash($ as never, `cd ${repo} && npm test`)) as Ran;
    expect((ran.context ?? []).join("\n")).not.toContain("ran outside");
    w.later(1000);
  }
  expect((await stop($ as never)).block).toBeUndefined();
});

test("a task with code in two repos holds until the second repo has a passing check", async ($, on) => {
  const w = world(on, {}, { index: "base", work: "m1" });
  await twoRepos($, w);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  const held = (await stop($ as never)).block;
  expect(held).toBeDefined();
  expect(held).toContain(B);
});

test("a later edit in one repo leaves the other repo's check standing", async ($, on) => {
  const w = world(on, {}, { index: "base", work: "m1" });
  await twoRepos($, w);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  await bash($ as never, `cd ${B} && npm test`);
  w.later(1000);
  await write($ as never, `${B}/lib/e.ts`); // B changes again: only B must pass again
  w.later(1000);
  await bash($ as never, `cd ${B} && npm test`);
  w.later(1000);
  expect((await stop($ as never)).block).toBeUndefined();
});

test("code in the session root and a worktree: each needs its own check", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await stop($ as never);
  await write($ as never, "/p/app/src/core.ts");
  git.work = "m2"; // the edit, as git sees it
  await write($ as never, `${A}/src/b.ts`);
  w.later(1000);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  const held = (await stop($ as never)).block;
  expect(held).toContain("/p/app");
  const ran = (await bash($ as never, "npm test")) as Ran; // in the session root
  expect((ran.context ?? []).join("\n")).not.toContain("ran outside");
  w.later(1000);
  expect((await stop($ as never)).block).toBeUndefined();
});

test("a check outside every repo of the task still counts nowhere", async ($, on) => {
  const w = world(on, {}, { index: "base", work: "m1" });
  await twoRepos($, w);
  const ran = (await bash($ as never, "cd /elsewhere && npm test")) as Ran;
  expect((ran.context ?? []).join("\n")).toContain("ran outside");
  w.later(1000);
  expect((await stop($ as never)).block).toBeDefined();
});

test("the hold leaves out a file that no longer exists", async ($, on) => {
  const gone = "/p/app/src/tmp-probe.ts";
  on("fs.exists", async (_$, e) => ({
    value: (e as { path: string }).path !== gone,
  }));
  const w = world(on);
  await write($ as never, "/p/app/src/a.ts");
  await write($ as never, gone);
  w.later(1000);
  const held = (await stop($ as never)).block;
  expect(held).toBeDefined();
  expect(held).toContain("src/a.ts");
  expect(held).not.toContain("tmp-probe");
});

test("each repo is held to the commands its own AGENTS.md lists", async ($, on) => {
  on("fs.read", async (_$, e) => {
    const path = String((e as { path?: string }).path);
    return {
      value: path.startsWith(B)
        ? "## Commands\n- Build: `npm run build`\n"
        : "## Commands\n- Test: `npm test`\n",
    };
  });
  const w = world(on, {}, { index: "base", work: "m1" });
  await twoRepos($, w);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  await bash($ as never, `cd ${B} && npm test`); // not the command B asks for
  w.later(1000);
  const held = (await stop($ as never)).block;
  expect(held).toContain("npm run build");
  expect(held).toContain(B);
  await bash($ as never, `cd ${B} && npm run build`);
  w.later(1000);
  expect((await stop($ as never)).block).toBeUndefined();
});

test("a deleted file git tracks stays named: its deletion is a change", async ($, on) => {
  const gone = "/p/app/src/old.ts";
  on("fs.exists", async (_$, e) => ({
    value: (e as { path: string }).path !== gone,
  }));
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await stop($ as never);
  await write($ as never, "/p/app/src/a.ts");
  await write($ as never, gone);
  git.work = "m2";
  w.later(1000);
  expect((await stop($ as never)).block).toContain("old.ts");
});

test("a check in a third worktree under the session root counts for neither repo", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await stop($ as never);
  await write($ as never, "/p/app/src/core.ts");
  git.work = "m2"; // the edit, as git sees it
  await write($ as never, `${A}/src/b.ts`);
  w.later(1000);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  const ran = (await bash(
    $ as never,
    "cd /p/app/.claude/worktrees/c && npm test",
  )) as Ran;
  expect((ran.context ?? []).join("\n")).toContain("ran outside");
  w.later(1000);
  expect((await stop($ as never)).block).toContain("/p/app");
});

test("a shell command that changes code in another repo holds the task for that repo", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git, (cmd) => {
    if (cmd.includes("subtree")) git.work = "m9"; // the pull changes B's code
    return "";
  });
  await stop($ as never);
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `${A}/src/${f}.ts`);
  w.later(1000);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  await bash($ as never, `cd ${B} && git subtree pull --prefix core x main`);
  w.later(1000);
  expect((await stop($ as never)).block).toContain(B);
  const ran = (await bash($ as never, `cd ${B} && npm test`)) as Ran;
  expect((ran.context ?? []).join("\n")).not.toContain("ran outside");
  w.later(1000);
  expect((await stop($ as never)).block).toBeUndefined();
});

test("a pull and a check in one command still marks the other repo changed", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git, (cmd) => {
    if (cmd.includes("subtree")) git.work = "m9";
    return "";
  });
  await stop($ as never);
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `${A}/src/${f}.ts`);
  w.later(1000);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  await bash(
    $ as never,
    `cd ${B} && git subtree pull --prefix core x main && npm test`,
  );
  w.later(1000);
  expect((await stop($ as never)).block).toContain(B);
});

test("a pull through `git -C <repo>` from elsewhere marks that repo changed", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git, (cmd) => {
    if (cmd.includes("subtree")) git.work = "m9";
    return "";
  });
  await stop($ as never);
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `${A}/src/${f}.ts`);
  w.later(1000);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  await bash($ as never, `git -C ${B} subtree pull --prefix core x main`);
  w.later(1000);
  expect((await stop($ as never)).block).toContain(B);
});

test("each `git -C` folder of one command is watched", async ($, on) => {
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git, (cmd) => {
    if (cmd.includes("subtree")) git.work = "m9";
    return "";
  });
  await stop($ as never);
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `${A}/src/${f}.ts`);
  w.later(1000);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  await bash(
    $ as never,
    `git -C ${A} log -1 && git -C ${B} subtree pull --prefix core x main`,
  );
  w.later(1000);
  expect((await stop($ as never)).block).toContain(B);
});

test("a shell change in the session root before the task went away still needs its check", async ($, on) => {
  const git = { index: "base", work: "m1" };
  // a `git apply` in the session root: only git sees it
  const w = world(on, {}, git, (cmd) => {
    if (cmd.startsWith("git apply")) git.work = "m2";
    return "";
  });
  await stop($ as never);
  await write($ as never, "/p/app/README.md"); // opens nothing: not code
  await bash($ as never, "git apply fix.patch");
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `${A}/src/${f}.ts`);
  w.later(1000);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  expect((await stop($ as never)).block).toContain("/p/app");
  await bash($ as never, "npm test"); // in the session root
  w.later(1000);
  expect((await stop($ as never)).block).toBeUndefined();
});

// A change git sees in the session root counts as this task's only when one of its own shell
// commands made it, whichever: a check that writes code, or one whose folder is unknown.
for (const [what, cmd] of [
  ["a check that writes code", "npm run build"],
  ["a command in an unknown folder", "cd /p/app/src; git apply fix.patch"],
  ["a git -C from the worktree", `cd ${A} && git -C /p/app apply fix.patch`],
  ["a git -C to a variable", `cd ${A} && git -C "$MAIN" apply fix.patch`],
  [
    "a path out of the worktree",
    `cd ${A} && patch -p1 -d ../../.. < fix.patch`,
  ],
  ["a redirect into the main checkout", `cd ${A} && printf x >/p/app/src/a.ts`],
  ["a path glued to an option", `cd ${A} && make -C/p/app build`],
  ["a Windows path", `cd ${A} && pwsh -c Set-Content C:\\p\\app\\src\\a.ts x`],
] as const)
  test(`${what} in the session root before the task went away still needs its check`, async ($, on) => {
    const git = { index: "base", work: "m1" };
    const w = world(on, {}, git, (c) => {
      if (c === cmd) git.work = "m2";
      return "";
    });
    await stop($ as never);
    await bash($ as never, cmd);
    for (const f of ["a", "b", "c", "d"])
      await write($ as never, `${A}/src/${f}.ts`);
    w.later(1000);
    await bash($ as never, `cd ${A} && npm test`);
    w.later(1000);
    expect((await stop($ as never)).block).toContain("/p/app");
  });

test("at the switch, only the session root's checks on its code as it is now stand", async ($, on) => {
  on("fs.read", async (_$, e) => ({
    value: String((e as { path?: string }).path).startsWith("/p/app/.claude")
      ? "## Commands\n- Test: `npm test`\n"
      : "## Commands\n- Test: `npm test`\n- Build: `npm run build`\n",
  }));
  const git = { index: "base", work: "m1" };
  const w = world(on, {}, git);
  await stop($ as never);
  for (const f of ["a", "b", "c", "d"])
    await write($ as never, `/p/app/src/${f}.ts`);
  git.work = "m2";
  w.later(1000);
  await bash($ as never, "npm run build");
  w.later(1000);
  git.work = "m3"; // a patch through the shell after the build
  await bash($ as never, "npm test");
  w.later(1000);
  await write($ as never, `${A}/src/x.ts`);
  w.later(1000);
  await bash($ as never, `cd ${A} && npm test`);
  w.later(1000);
  expect((await stop($ as never)).block).toContain("npm run build");
  await bash($ as never, "npm run build");
  w.later(1000);
  expect((await stop($ as never)).block).toBeUndefined();
});

test("`cd ~/…` counts for the repo it leads to, and only for that one", async ($, on) => {
  const w = world(on, {}, { index: "base", work: "m1" });
  on("env.get", async (_$, e) => ({
    value: e.name === "HOME" ? "/p" : undefined,
  }));
  await twoRepos($, w);
  await bash($ as never, "cd ~/app/.claude/worktrees/a && npm test");
  w.later(1000);
  const held = (await stop($ as never)).block;
  expect(held).toContain(B);
  await bash($ as never, "cd ~/app/.claude/worktrees/b && npm test");
  w.later(1000);
  expect((await stop($ as never)).block).toBeUndefined();
});
