import { expect, test } from "claude-code/testing";

import {
  commitBlock,
  isCommit,
  isDryRunCommit,
  modeOf,
  stamp,
} from "./commit-gate-policy";
import { newTask, onCheck, type Task } from "./flow-policy";
import { parseCommands } from "./flow-required";

test("isCommit finds a git commit in command position only", () => {
  for (const cmd of [
    "git commit -m 'x'",
    "git -C app commit -m x",
    "git -c user.name=a commit -m x",
    "npm test && git commit -am x",
    "cd app; git commit",
    "KIT_X=1 git commit -m x",
    "git commit --amend",
    "git commit -m \"$(cat <<'EOF'\nmsg\nEOF\n)\"",
    'git commit -m "feat: add --dry-run flag"',
    'git -c "user.name=Miles Z" commit -m x',
    'GIT_AUTHOR_NAME="Miles Z" git commit -m x',
    "command git commit -m x",
    "time git commit -m x",
    "git.exe commit -m x",
    "git commit;",
    "git commit&&git push",
    "(git commit)",
    "if x; then git commit; fi",
    "git --git-dir x commit",
    "git -P commit -m x",
    "git commit --dry-run && git commit -m x",
    "git commit -m x && git commit --dry-run",
    "git -C dir \\\n  commit -m x",
    'git commit -m "fix \\"bug\\" --dry-run"',
  ])
    expect(isCommit(cmd), cmd).toBe(true);
  for (const cmd of [
    "git log --oneline",
    "echo git commit",
    "git commit-tree abc",
    "git commit --dry-run",
    "git status && git diff",
    "npm run commit",
    "cat <<'EOF' > script.sh\ngit commit -m x\nEOF",
    'echo "git commit"',
  ])
    expect(isCommit(cmd), cmd).toBe(false);
});

const medium = (): Task => ({
  ...newTask(1, "medium", "p0"),
  files: ["src/a.ts"],
  lastEditAt: 5,
});

test("an unverified medium task blocks a commit and names what is missing", () => {
  const block = commitBlock(medium(), "p1");
  expect(block).toContain("kit commit gate");
  expect(block).toContain("a passing check");
  expect(block).toContain("skip verify");
});

test("a verified, light, waived or absent task does not block", () => {
  const checked = onCheck(medium(), true, 6, "p1", "test");
  expect(commitBlock(checked, "p1")).toBeUndefined();
  expect(commitBlock({ ...medium(), track: "light" }, "p1")).toBeUndefined();
  expect(commitBlock({ ...medium(), stopAsked: true }, "p1")).toBeUndefined();
  expect(commitBlock(undefined, "p1")).toBeUndefined();
  expect(commitBlock(newTask(1, "medium", "p0"), "p0")).toBeUndefined();
});

test("a failed check keeps the commit blocked; code edited after the check too", () => {
  expect(
    commitBlock(onCheck(medium(), false, 6, "p1", "test"), "p1"),
  ).toContain("tests failed earlier");
  const checked = onCheck(medium(), true, 6, "p1", "test");
  expect(commitBlock(checked, "p2")).toContain("a passing check");
});

test("a heavy task with a test pass needs a review; without a reviewer the verifier instead", () => {
  const heavy: Task = { ...medium(), track: "heavy" };
  const checked = onCheck(heavy, true, 6, "p1", "test");
  const block = commitBlock(checked, "p1");
  expect(block).not.toContain("kit:verifier");
  expect(block).toContain("a review");
  const noReviewer: Task = {
    ...checked,
    noReviewer: { round: "p1", reason: "GPT has no room" },
  };
  const excused = commitBlock(noReviewer, "p1");
  expect(excused).toContain("kit:verifier");
  expect(excused).not.toContain("a review");
});

test("a failing suite held open blocks the commit; a passing one on the same print does not", () => {
  expect(
    commitBlock(onCheck(medium(), false, 6, "p1", "test"), "p1"),
  ).toContain("tests failed earlier");
  expect(
    commitBlock(onCheck(medium(), true, 6, "p1", "test"), "p1"),
  ).toBeUndefined();
  // a failure on this code, then a pass on the same code, clears it
  const failed = onCheck(medium(), false, 6, "p1", "test");
  expect(
    commitBlock(onCheck(failed, true, 7, "p1", "test"), "p1"),
  ).toBeUndefined();
});

const NONE = "no command this task was recognised as a check";

test("commitBlock says no command was recognised when no check was seen (none or only unrecognised calls)", () => {
  expect(commitBlock(medium(), "p1")).toContain(NONE);
  expect(commitBlock({ ...medium(), shellCalls: 4 }, "p1")).toContain(NONE);
  expect(commitBlock(medium(), "p1")).toContain("`Test:`");
  expect(commitBlock(medium(), "p1")).toContain("node --test");
});

test("commitBlock keeps the old wording for a failing check and for a stale pass", () => {
  const failed = commitBlock(onCheck(medium(), false, 6, "p1", "test"), "p1");
  expect(failed).toContain("tests failed earlier");
  expect(failed).not.toContain(NONE);
  const stale = commitBlock(onCheck(medium(), true, 6, "p1", "test"), "p2");
  expect(stale).toContain("a passing check on this code");
  expect(stale).not.toContain(NONE);
});

test("commitBlock says what makes a check count, only while one is missing", () => {
  const stale = commitBlock(onCheck(medium(), true, 6, "p1", "test"), "p2");
  expect(stale).toContain("Run a check bare");
  expect(stale).not.toContain("only as written");
  const listed: Task = {
    ...onCheck(medium(), true, 6, "p1", "test"),
    listed: parseCommands("## Commands\n- Test: `cargo test`\n").listed,
  };
  const other = commitBlock(listed, "p1") ?? "";
  expect(other).toContain("`cargo test`");
  expect(other).toContain("only as written");
  const review = commitBlock(
    onCheck({ ...medium(), track: "heavy" }, true, 6, "p1", "test"),
    "p1",
  );
  expect(review).toContain("a review");
  expect(review).not.toContain("Run a check bare");
});

test("isDryRunCommit finds the dry run that asks for the stamp, not a real commit alone", () => {
  expect(isDryRunCommit("git commit --dry-run --short")).toBe(true);
  expect(isDryRunCommit("git commit -m x")).toBe(false);
  expect(isDryRunCommit('git commit -m "add --dry-run"')).toBe(false);
});

test("modeOf: on by default, the older `true` means off, the deepest root wins", () => {
  expect(modeOf(undefined, "/p/app")).toBe("on");
  expect(modeOf({ "/p/app": true }, "/p/app/sub")).toBe("off");
  expect(modeOf({ "/p/app": "observe" }, "/p/app")).toBe("observe");
  expect(modeOf({ "/p": "off", "/p/app": "observe" }, "/p/app")).toBe("observe");
  expect(modeOf({ "/p/app": "observe" }, "/p/apple")).toBe("on");
});

test("stamp names the evidence on this code, for every track", () => {
  expect(stamp(undefined, "p1")).toBe("Verified: none");
  expect(stamp(medium(), "p1")).toBe("Verified: none");
  const tested = onCheck(medium(), true, 6, "p1", "test");
  expect(stamp(tested, "p1")).toBe("Verified: tests");
  expect(stamp(tested, "p2")).toBe("Verified: none"); // code changed after the check
  expect(stamp({ ...tested, track: "light" }, "p1")).toBe("Verified: tests");
  expect(stamp({ ...medium(), track: "light" }, "p1")).toBe("Verified: none");
  const full: Task = { ...tested, verifier: "pass", verifiedPrint: "p1" };
  expect(stamp(full, "p1")).toBe("Verified: verifier+tests");
  const reviewed: Task = {
    ...full,
    review: { outcome: "pass", family: "gpt", depth: true, print: "p1", at: 7 },
  };
  expect(stamp(reviewed, "p1")).toBe("Verified: verifier+review(gpt)+tests");
});

test("stamp keeps the evidence of the last verified task while the code is exactly that", () => {
  const last: Task = {
    ...onCheck(medium(), true, 6, "p1", "test"),
    verifier: "pass",
    verifiedPrint: "p1",
  };
  const at = (task: Task | undefined, print: string | undefined, l = last) =>
    stamp(task, print, "on", { task: l, print: "p1" });
  expect(at(undefined, "p1")).toBe("Verified: verifier+tests");
  // a task opened since on that same code, nothing changed in it
  expect(at({ ...newTask(9, "light", "p1") }, "p1")).toBe(
    "Verified: verifier+tests",
  );
  expect(at(undefined, "p2")).toBe("Verified: none"); // other code
  expect(at(undefined, undefined)).toBe("Verified: none"); // no git to tell
  // an open task that changed code is judged by its own evidence
  expect(at(medium(), "p1")).toBe("Verified: none");
  // a task judged by its tool calls has no print to compare
  const away: Task = { ...last, basePrint: undefined };
  expect(at(undefined, "p1", away)).toBe("Verified: none");
  // one with code in a further repo: this print does not cover that one
  const wide: Task = { ...last, parts: { "/p/b": medium() } };
  expect(at(undefined, "p1", wide)).toBe("Verified: none");
  // a kind that passed on an earlier state of it says nothing about that state as a whole
  const twice: Task = {
    ...onCheck(medium(), true, 6, "p0a", "static"),
    passedPrints: { static: "p0a", test: "p1" },
    stopAsked: true,
  };
  expect(at(undefined, "p0a", twice)).toBe("Verified: none");
  expect(stamp(undefined, "p2", "off", { task: twice, print: "p1" })).toBe(
    "Verified: none",
  );
});

test("stamp gives the waiver when unverified work goes through", () => {
  expect(stamp({ ...medium(), stopAsked: true }, "p1")).toBe(
    "Verified: none (waived: skip verify)",
  );
  expect(stamp(medium(), "p1", "observe")).toBe(
    "Verified: none (waived: commit gate observe)",
  );
  expect(stamp(medium(), "p1", "off")).toBe(
    "Verified: none (waived: commit gate off)",
  );
  // light work is never held, so the gate waives nothing there
  expect(stamp({ ...medium(), track: "light" }, "p1", "off")).toBe(
    "Verified: none",
  );
});
