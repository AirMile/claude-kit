import { expect, test } from "claude-code/testing";

import { cdTarget, gitDirs } from "./flow-dirs";

// Where a shell command runs (flow-dirs.ts).
const HOME = "/Users/me";
const at = (command: string, home: string | undefined = HOME) =>
  cdTarget(command, "/p/app", home);

test("a leading cd is followed, a ~ to the home folder", () => {
  expect(at("npm test")).toBe("/p/app");
  expect(at("cd web && npm test")).toBe("/p/app/web");
  expect(at("cd /x && npm test")).toBe("/x");
  expect(at("cd ~/x && npm test")).toBe("/Users/me/x");
  expect(at("cd ~ && npm test")).toBe("/Users/me");
});

test("a folder the shell computes is not followed", () => {
  for (const command of [
    "cd ~other/x && npm test",
    "cd $R && npm test",
    'cd "$R" && npm test',
    "cd ~/$R && npm test",
    "cd ~/x; npm test",
    "cd ~/x && cd y && npm test",
    'cd "~/x" && npm test', // a folder named `~`: not followed, as before
    "HOME=/y && cd ~/x && npm test",
  ])
    expect(at(command), command).toBe(undefined);
  expect(cdTarget("cd ~/x && npm test", "/p/app", undefined)).toBe(undefined);
});

test("the folders git works in: the command's own and each -C", () => {
  expect(
    gitDirs("git -C ~/x add . && git -C web status", "/p/app", HOME),
  ).toEqual(["/p/app", "/Users/me/x", "/p/app/web"]);
  expect(gitDirs("git -C $R add .", "/p/app", HOME)).toEqual(["/p/app"]);
});
