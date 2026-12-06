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
