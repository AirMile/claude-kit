import { expect, test } from "claude-code/testing";

import { scanPlan } from "./commit-gate-policy-plan";

// What the gate reads for the commits of one Bash call (commit-gate-policy-plan.ts).
const plan = (command: string) => scanPlan(command);

test("a plain commit reads the index; -a and paths read the worktree", () => {
  expect(plan("git commit -m x")).toEqual({
    dir: undefined,
    tracked: "index",
    untracked: "none",
    messages: [{ text: "x" }],
  });
  expect(plan("git commit -am 'fix: b'")).toMatchObject({
    tracked: "all",
    messages: [{ text: "fix: b" }],
  });
  expect(plan("git commit --all -m x")).toMatchObject({ tracked: "all" });
  expect(plan("git commit --amend -m x")).toMatchObject({ tracked: "index" });
  expect(plan('git commit -m "a -a b"')).toMatchObject({ tracked: "index" });
  expect(plan("git commit -m x -- src/a.ts")).toMatchObject({
    tracked: ["src/a.ts"],
  });
});

test("a git add earlier in the call is predicted, not read too early", () => {
  expect(plan("git add -A && git commit -m x")).toMatchObject({
    tracked: "all",
    untracked: "all",
  });
  expect(plan("git add . && git commit -m x")).toMatchObject({
    tracked: "all",
    untracked: "all",
  });
  expect(plan("git add -u && git commit -m x")).toMatchObject({
    tracked: "all",
    untracked: "none",
  });
  expect(
    plan("git add src/a.ts tests/a.test.js && git commit -m x"),
  ).toMatchObject({
    tracked: ["src/a.ts", "tests/a.test.js"],
    untracked: ["src/a.ts", "tests/a.test.js"],
  });
  expect(
    plan("git status && git diff && git add x && git commit -m y"),
  ).toMatchObject({
    tracked: ["x"],
  });
});

test("every commit in the call is planned, each with its own message", () => {
  const p = plan(
    'git commit -m "first" && git add b && git commit -m "second" -m "Loosened: x y z"',
  );
  expect(p).toMatchObject({
    tracked: ["b"],
    messages: [{ text: "first" }, { text: "second\n\nLoosened: x y z" }],
  });
});

test("the folder: git -C (quoted too) and the last cd", () => {
  expect(plan("cd app && git commit -m x")).toMatchObject({ dir: "app" });
  expect(plan("cd app && cd web && git commit -m x")).toMatchObject({
    dir: "app/web",
  });
  expect(plan("git -C /p/w commit -m x")).toMatchObject({ dir: "/p/w" });
  expect(plan('git -C "/p/my work" commit -m x')).toMatchObject({
    dir: "/p/my work",
  });
  expect(plan("cd $HOME/x && git commit -m x")).toHaveProperty("unknown");
  expect(plan("git -C /a commit -m x && git -C /b commit -m y")).toHaveProperty(
    "unknown",
  );
});

test("messages come from the commit itself: -m, a heredoc, -F; never another command", () => {
  expect(
    plan(
      "git commit -m \"$(cat <<'EOF'\nfix: x\n\nLoosened: flaky upstream API\nEOF\n)\"",
    ),
  ).toMatchObject({
    messages: [{ text: "fix: x\n\nLoosened: flaky upstream API" }],
  });
  expect(plan("git commit -F msg.txt")).toMatchObject({
    messages: [{ file: "msg.txt" }],
  });
  expect(plan("git commit --file=msg.txt")).toMatchObject({
    messages: [{ file: "msg.txt" }],
  });
  expect(
    plan("git commit -F - <<'EOF'\nfix: x\n\nLoosened: the reason here\nEOF"),
  ).toMatchObject({
    messages: [{ text: "fix: x\n\nLoosened: the reason here" }],
  });
  // text in another command is no message
  expect(
    plan('echo "Loosened: because I say so" && git commit -m x'),
  ).toMatchObject({ messages: [{ text: "x" }] });
  expect(plan("git commit --amend --no-edit")).toMatchObject({
    messages: [{ none: true }],
  });
});

test("what could change the index or worktree first leaves the gate unable to know", () => {
  for (const c of [
    "git rm tests/a.test.js && git commit -m x",
    "git stash pop && git commit -m x",
    "git checkout -- tests && git commit -m x",
    "sed -i '' s/test/test.skip/ tests/a.test.js && git add -A && git commit -m x",
    "echo x > tests/a.test.js && git commit -am x",
    "npm run fmt && git add . && git commit -m x",
    "git add -f dist && git commit -m x",
  ])
    expect(plan(c), c).toHaveProperty("unknown");
  // writing first is fine when the commit takes only the index
  expect(plan("npm test && git commit -m x")).toMatchObject({
    tracked: "index",
  });
  expect(plan("git commit --dry-run")).toHaveProperty("unknown");
});

test("relative -C options chain the way git takes them", () => {
  expect(plan("git -C app -C web commit -m x")).toMatchObject({
    dir: "app/web",
  });
  expect(plan("cd app && git -C web -C src commit -m x")).toMatchObject({
    dir: "app/web/src",
  });
  expect(plan("git -C app -C /abs commit -m x")).toMatchObject({ dir: "/abs" });
});

test("-F - reads only a heredoc the commit opens, never a later command's", () => {
  expect(
    plan(
      "git commit -F - < msg && cat <<'EOF'\nLoosened: this reason belongs to cat\nEOF",
    ),
  ).toMatchObject({ messages: [{ none: true }] });
  expect(
    plan(
      "git commit -F - && cat <<'EOF'\nLoosened: this reason belongs to cat\nEOF",
    ),
  ).toMatchObject({ messages: [{ none: true }] });
});

test("a message it cannot read is named, and still counts as none", () => {
  for (const [c, word] of [
    ["git commit -F $M", "$M"],
    ['git commit --file="$DIR/msg"', '"$DIR/msg"'],
    ["printf x | git commit -F -", "-"],
  ] as const)
    expect(plan(c), c).toMatchObject({
      messages: [{ none: true, unread: word }],
    });
  expect(plan("git commit --amend --no-edit")).not.toMatchObject({
    messages: [{ unread: expect.anything() }],
  });
});

test("a commit of named paths takes those alone, not what else is staged", () => {
  for (const c of [
    "git commit -m x -- src/a.ts",
    "git commit --only src/a.ts -m x",
    "git commit -o src/a.ts -qm x",
    "git commit -m x src/a.ts 2>&1 | tail -3",
    "git commit -m x src/a.ts > /dev/null",
    "git commit -m x src/a.ts &> /dev/null; git status",
    'git commit -m "say \\"hi\\" # 2" \\\n  -- src/a.ts',
    "git commit -F - -- src/a.ts <<'EOF'\nfix: don't commit x\nEOF",
  ])
    expect(plan(c), c).toMatchObject({
      tracked: ["src/a.ts"],
      only: true,
      untracked: "none",
    });
  // an add before it stages more than the commit takes; a new file under the path counts
  expect(plan("git add -A && git commit -m x -- src/a.ts")).toMatchObject({
    tracked: ["src/a.ts"],
    untracked: ["src/a.ts"],
    only: true,
  });
  // two such commits: both their paths
  expect(
    plan("git commit -m x -- a.ts && git commit -m y -- b.ts"),
  ).toMatchObject({ tracked: ["a.ts", "b.ts"], only: true });
});

test("the staged files still count when any commit takes them, or it cannot be sure", () => {
  for (const c of [
    "git commit -m x",
    "git commit -m x 2>/dev/null",
    "git commit -m x > log 2>&1",
    "git commit -m x # src/a.ts only",
    "(git commit -m x )",
    "git commit --mess x", // an abbreviated --message: x is no path
    "git commit --unified 3 -m x",
    "git commit -i src/a.ts -m x",
    "git commit --include src/a.ts -m x",
    "git commit -p src/a.ts -m x",
    "git commit --interactive src/a.ts -m x",
    "git commit -m x my\\ file.ts",
    "git commit -m x -- a.ts && git commit -m y",
    "git commit -am x",
    "git commit -m x -- ':!src/b.ts'",
    "git commit -m x -- $FILES",
    // words the plan does not see as git gets them
    "git commit -m x a.ts 2>&1 -- b.ts",
    "git commit -m x a.ts >| log b.ts",
    "git commit '-m' update",
    "git commit -mup\\\ndate a.ts",
    "git commit -m $'it\\'s' a.ts",
    "git status # don't\ngit commit -m x -- a.ts",
    // a commit it does not read
    "git commit -m x -- a.ts; if true; then git commit -m y; fi",
    "git commit -m x -- a.ts; { git commit -m y; }",
    "git commit -m x -- a.ts; bash -c 'git commit -m y'",
    "git commit -m x -- a.ts && git ci -m y",
    "git commit -m x -- a.ts && git commit -m y -- tests/cli--dry-run.test.js",
    "git commit -F - <<< 'fix: x'",
    // which files a path names
    "(cd docs && git status --short); git commit -m x -- a.ts",
    "pushd docs; popd; git commit -m x -- a.ts",
    "git --icase-pathspecs commit -m x -- tests/A.test.js",
    "GIT_ICASE_PATHSPECS=1 git commit -m x -- tests/A.test.js",
  ]) {
    const p = plan(c);
    expect(p, c).toHaveProperty("tracked");
    expect("only" in p, c).toBe(false);
  }
});

test("pathspec magic keeps the staged scan; an add outside the named paths adds no more", () => {
  expect(
    plan("git commit -m x -- ':(literal)docs/a.md' && git commit -m y"),
  ).toMatchObject({ tracked: [":(literal)docs/a.md"] }); // not "all": that reads no index
  expect(plan("git add README.md && git commit -m x -- tests/")).toMatchObject({
    tracked: ["tests/"],
    untracked: ["README.md"],
    only: true,
  });
});

test("a leading ~ is the home folder; anything else computed stays unknown", () => {
  const home = (command: string) => scanPlan(command, "/Users/me");
  expect(home("cd ~/p/app && git commit -m x")).toMatchObject({
    dir: "/Users/me/p/app",
    tracked: "index",
  });
  expect(home('cd ~/"my app" && git commit -m x')).toMatchObject({
    dir: "/Users/me/my app",
  });
  expect(home("cd ~/p/app && npm test 2>&1 && git commit -m x")).toMatchObject({
    dir: "/Users/me/p/app",
  });
  for (const c of [
    "cd ~/p/app && CI=1 npx vitest run &> /tmp/out.txt; git commit -m x",
    "cd ~/p/app && ./scripts/check.sh >&2 && git commit -m x",
    "cd ~/p/app && ~/bin/check && git commit -m x",
    "cd ~/p/app && node_modules/.bin/tsc 2>&1 | tail -5; git commit -m x",
    "cd ~/p/app\n\ngit status --short\ngit commit -m x && z other",
  ])
    expect(home(c), c).toMatchObject({ dir: "/Users/me/p/app" });
  expect(home("git -C ~ commit -m x")).toMatchObject({ dir: "/Users/me" });
  expect(home("git commit -F ~/msg.txt")).toMatchObject({
    messages: [{ file: "/Users/me/msg.txt" }],
  });
  for (const c of [
    "cd ~other/app && git commit -m x",
    "cd ~+ && git commit -m x",
    "cd $R && git commit -m x",
    "cd ~/$R && git commit -m x",
    "cd ~/p/* && git commit -m x",
    "export HOME=/x; cd ~/p/app && git commit -m x",
    // a `cd` that may not hold for the commit
    "(cd ~/x && ls); git commit -m x",
    "pushd ~/x && ls && popd && git commit -m x",
    "cd ~/x && (cd /y && ls); git commit -m x",
    "cd ~/x | cat; git commit -m x",
    "cd ~/x & git commit -m x",
    "cd ~/x && git status & ls && git commit -m x",
    'cd ~"/x" && git commit -m x',
    "cd ~/x|cat; git commit -m x",
    // a group or an `if` may hold a commit or a `cd` it does not read
    "{ git -C /y commit -m a; git -C ~/x commit -m b; }",
    "if true; then git -C /y commit -m a; fi; git -C ~/x commit -m b",
    // HOME in pieces is HOME too
    'export H"OME"=/tmp; git -C ~/x commit -m x',
    "export HO\\\nME=/tmp; git -C ~/x commit -m x",
    // a command the gate does not read word for word
    'cd ~/x && "cd" /y && git commit -m x',
    "cd ~/x && c'd' /y && git commit -m x",
    "cd ~/x && \\cd /y && git commit -m x",
    "cd ~/x && eval 'cd /y' && git commit -m x",
    "cd ~/x && source ./env.sh && git commit -m x",
    // or a command that may move the shell without a `cd` to read
    "cd ~/x && . ./enter.sh && git commit -m x",
    "cd ~/x && FOO=1 . ./enter.sh; git commit -m x",
    "cd ~/x && z other && git commit -m x",
    "cd ~/link/.. && git commit -m x", // the shell goes up from the link, git from its target
    "cd ~/x && command cd /y && git commit -m x",
    "cd ~/x && ! git commit -m x",
  ])
    expect(home(c), c).toHaveProperty("unknown");
  // quoted, the shell takes it as a folder named `~`
  expect(home('cd "~/p" && git commit -m x')).toMatchObject({ dir: "~/p" });
  // glued to its option, the shell leaves the `~` alone
  for (const c of ["git commit -F~/msg.txt", "git commit --file=~/msg.txt"])
    expect(home(c), c).toMatchObject({ messages: [{ none: true }] });
  // written in this very call: what it holds now is not what the commit takes
  for (const file of ["~/msg", "/o/msg"])
    expect(home(`echo x > ${file}; git commit -F ${file}`)).toMatchObject({
      messages: [{ none: true, unread: file }],
    });
  for (const c of [
    "echo x 1> ~/msg; git commit -F ~/msg",
    "echo x 2> ~/msg; git commit -F ~/msg",
    "git log -1 --format=%B --output ~/msg && git commit -F ~/msg",
    "git log -1 --output=/o/msg && git commit -F /o/msg",
    'git log -1 "--output=/o/msg" && git commit -F /o/msg',
    // with a `~`, anything that may write: the file may be a computed one
    'cd ~/app && test -s /o/msg && echo x > "$MSG" && git commit -F /o/msg',
    'cd ~/app && echo x >| "$MSG"; git commit -F /o/msg',
    'cd ~/app && git log -1 --format=%B "--output=$MSG" && git commit -F /o/msg',
    'cd ~/app && git log -1 --format=%B --outp"ut"=$MSG && git commit -F /o/msg',
    "cd ~/app && node msg.js && git commit -F /o/msg",
    "node msg.js && git commit -F ~/msg",
  ])
    expect(home(c), c).toMatchObject({ messages: [{ none: true }] });
  // only read before
  for (const c of [
    "npm test && git commit -F /o/msg",
    "test -s /o/msg && npm test && git commit -F /o/msg",
    "cat /o/msg 2>/dev/null; git commit -F /o/msg",
    "cat /o/msg 1>&2; git commit -F /o/msg",
    'echo "$MSG" && git commit -F /o/msg',
    'cd ~/app && test -s "$MSG" && git commit -F /o/msg',
    "cd ~/app && git add a && git commit -F /o/msg > out.txt 2>&1",
    // the commit's own output
    "git commit -F /o/msg 2>&1",
    "git commit -F /o/msg 2>&1 | tail -3",
    "git commit -F /o/msg > /tmp/out.txt 2>&1",
  ])
    expect(home(c), c).toMatchObject({ messages: [{ file: "/o/msg" }] });
  // the everyday form, its message in a heredoc
  expect(
    home(
      "cd ~/p/app && git add a.ts && git commit -m \"$(cat <<'EOF'\nfix: `x` (y)\n\nwhy\nEOF\n)\"",
    ),
  ).toMatchObject({ dir: "/Users/me/p/app", tracked: ["a.ts"] });
  // no home to go by
  expect(plan("cd ~/p/app && git commit -m x")).toHaveProperty("unknown");
});

test("a variable that points git at another repo or index leaves the gate unable to know", () => {
  for (const c of [
    "GIT_DIR=/o/.git git commit -m x",
    "GIT_DIR=/o/.git GIT_WORK_TREE=/o git commit -am x",
    "cd /p/app && GIT_INDEX_FILE=/tmp/i git commit -m x",
    "export GIT_DIR=/o/.git; git commit -m x",
    "GIT_DIR='/o/.git' git commit -m x",
    'export "GIT_DIR=/o/.git" && git commit -m x',
    "GIT_DIR=/o/.git; export GIT_DIR; git commit -m x",
    "if true; then GIT_DIR=/o/.git git commit -m x; fi",
    "(GIT_DIR=/o/.git git commit -m x)",
    "if true; then export GIT_DIR=/o/.git; fi; git commit -m x",
    "git --git-dir=/o/.git commit -m x",
    "git -C /p --git-dir=/o/.git --work-tree=/o commit -m x",
    "git -c core.worktree=/o commit -am x",
  ])
    expect(plan(c), c).toHaveProperty("unknown");
  for (const c of [
    "GIT_AUTHOR_DATE=2026-01-01 git commit -m x",
    'git commit -m "docs: say what GIT_DIR=/x does"',
    "git commit -m x && GIT_DIR=/o/.git git status",
    "GIT_DIR=/o/.git git status && git commit -m x",
    "grep -rn GIT_DIR= hooks; git commit -m x",
    "echo export GIT_DIR=x; git commit -m x",
    "git -c user.name=a commit -m x",
    "git --git-dir=/o/.git log -1 && git commit -m x",
  ])
    expect(plan(c), c).not.toHaveProperty("unknown");
});
