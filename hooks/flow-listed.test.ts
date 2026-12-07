import { expect, test } from "claude-code/testing";

import { checkOf, checkOfArgv } from "./flow-check";
import {
  commandKey,
  idOf,
  inFolder,
  written,
  type Listed,
} from "./flow-listed";
import { commandsMissing, parseCommands, parseRequired } from "./flow-required";
import {
  newTask,
  onCheck,
  stopVerdict,
  verified,
  type Task,
} from "./flow-policy";
import { bash, stop, world, write } from "./flow-fixture";

const md = (...lines: string[]) => `## Commands\n\n${lines.join("\n")}\n`;
const wanted = (...lines: string[]) =>
  parseCommands(md(...lines)).listed.map((l) => `${l.kind}: ${l.command}`);

test("every command that stands for itself is wanted, labelled and annotated ones are not", () => {
  expect(
    wanted(
      "- Test: `npm test` (één bestand: `npx vitest run <pad>`) · e2e: `npm run test:e2e`",
      "- Lint / typecheck: `npm run lint` · `npx tsc --noEmit`",
      "- Build: `npm run build` (draait ook `content:check`)",
    ),
  ).toEqual([
    "test: npm test",
    "static: npm run lint",
    "static: npx tsc --noEmit",
    "build: npm run build",
  ]);
  expect(
    wanted(
      "- Test: `cargo test` and `npm --prefix app test`",
      "- Lint: `cargo clippy --all-targets -- -D warnings` and `npm --prefix app exec -- tsc -p app`",
      "- Build: `cargo build --release` (CLI) and `npm --prefix app run tauri build -- --debug --no-bundle`",
    ),
  ).toEqual([
    "test: cargo test",
    "test: npm --prefix app test",
    "static: cargo clippy --all-targets -- -D warnings",
    "static: npm --prefix app exec -- tsc -p app",
    "build: cargo build --release",
    "build: npm --prefix app run tauri build -- --debug --no-bundle",
  ]);
  expect(
    wanted(
      "- Test: `npm test` (single file: `npm test -- <path>`) · e2e: `npx playwright test`",
      "- Lint: `npm run lint` (Biome) · `npm run check` fixes and formats",
    ),
  ).toEqual(["test: npm test", "static: npm run lint"]);
});

test("placeholders, dashes, prose and alternatives are never wanted", () => {
  expect(
    wanted(
      "- Test: `npx vitest run <path>`",
      "- Lint: zie `package.json`",
      "- Build: `—`",
      "- Typecheck: run it by hand",
    ),
  ).toEqual([]);
  expect(wanted("- Test: `npm test` or `npx vitest`")).toEqual([
    "test: npm test",
  ]);
});

test("a labelled first command is optional, an opening one is not", () => {
  expect(wanted("- Test: e2e: `npm run test:e2e`")).toEqual([]);
  expect(wanted("- Build: Docker: `npm run build:docker`")).toEqual([]);
  expect(
    wanted("- Test: unit tests (`npm test`) · e2e: `npx playwright test`"),
  ).toEqual([]);
  expect(wanted("- Test: (CI) `npm test` runs all of it")).toEqual([
    "test: npm test",
  ]);
});

test("a second `cd` goes on from the first, and a spaced folder reads quoted", () => {
  const { listed: chain } = parseCommands(
    md("- Test: `cd packages/a && npm test && cd ../b && npm test`"),
  );
  expect(inFolder(chain, "/r", "/r/packages/a").length).toBe(1);
  expect(inFolder(chain, "/r", "/r/packages/b").length).toBe(1);
  const { listed: nested } = parseCommands(
    md("- Test: `cd packages && cd app && npm test`"),
  );
  expect(inFolder(nested, "/r", "/r/packages/app").length).toBe(1);
  const { listed: spaced } = parseCommands(
    md('- Test: `cd "my app" && npm test`'),
  );
  expect(spaced.map(written)).toEqual(['cd "my app" && npm test']);
});

test("a chain is wanted per part; a masked or piped command only by its kind", () => {
  expect(wanted("- Lint: `cd app && npm run lint && ./extra.sh`")).toEqual([
    "static: npm run lint",
    "static: ./extra.sh",
  ]);
  const text = md("- Test: `npm test | tee test.log`");
  expect(parseCommands(text).listed).toEqual([]);
  expect(parseRequired(text)).toEqual(["test"]);
  expect(parseRequired(md("- Test: unit tests (`npm test`)"))).toEqual([
    "test",
  ]);
});

test("the same command in two folders is two commands", () => {
  const { listed: both } = parseCommands(
    md("- Test: `cd app && npm test` and `cd ./api/ && npm test`"),
  );
  expect(both.map((l) => l.dir)).toEqual(["app", "api"]);
  const ids = (folder: string | undefined) =>
    inFolder(both, "/w/repo", folder).map(idOf);
  expect(ids("/w/repo/app")).toEqual(["app: npm test"]);
  expect(ids("/w/repo/./api/")).toEqual(["api: npm test"]);
  expect(ids("/w/repo/webapp")).toEqual([]);
  expect(ids("/w/repo")).toEqual([]);
  expect(ids(undefined)).toEqual([]);
  let t = edit(task({ required: ["test"], listed: both }));
  t = run({ ...t, listed: [both[0]!] }, "npm test", true, 6, "p1");
  t = { ...t, listed: both };
  expect(commandsMissing(t, "p1").map((l) => l.dir)).toEqual(["api"]);
  expect(stopVerdict(t, "Done.", "p1").block).toContain("`cd api && npm test`");
});

test("an unrecognised command is wanted when it stands alone, with the line's kind", () => {
  const text = md("- Test: `./scripts/test.sh`", "- Lint: `npm test`");
  expect(parseRequired(text)).toEqual(["test", "static"]);
  expect(wanted("- Test: `./scripts/test.sh`", "- Lint: `npm test`")).toEqual([
    "test: ./scripts/test.sh",
    "static: npm test",
  ]);
});

test("the same command stays the same behind prefixes, redirects and `run`", () => {
  const same = [
    "npm test",
    "npm run test",
    "CI=1 NODE_ENV='a b' npm test",
    "time npm test > test.log 2>&1",
    'npm "test" 2>/dev/null',
    "  npm   test  ",
  ];
  for (const command of same) expect(commandKey(command)).toBe("npm test");
  expect(commandKey("npx fallow audit")).toBe(commandKey("fallow audit"));
  expect(commandKey("pnpm run lint")).toBe(commandKey("pnpm lint"));
  expect(commandKey("npm test -- a.test.ts")).not.toBe("npm test");
  expect(commandKey("npm run audit")).not.toBe(commandKey("npm audit"));
  expect(commandKey("yarn run check")).not.toBe(commandKey("yarn check"));
  expect(commandKey('echo "a > b"')).toBe("echo a > b");
});

const listed = (command: string, kind: Listed["kind"]): Listed => ({
  command,
  key: commandKey(command),
  kind,
});
const LINT = listed("npm run lint", "static");
const FALLOW = listed("npx fallow audit", "static");

test("checkOf reports the listed commands a run holds and whether it is one check", () => {
  const both = [LINT, FALLOW];
  expect(checkOf("npx fallow audit", both)).toMatchObject({
    kinds: ["static"],
    commands: [FALLOW.key],
    solo: true,
  });
  expect(
    checkOf("cd app && npm run lint && npx fallow audit", both),
  ).toMatchObject({ commands: [LINT.key, FALLOW.key], solo: false });
  expect(checkOf("npx fallow audit; echo exit=$?", both)).toMatchObject({
    commands: [FALLOW.key],
    solo: true,
    status: "exit",
  });
  expect(checkOf("npx eslint .", both)).toMatchObject({
    commands: [],
    solo: true,
  });
  expect(checkOf("npx fallow audit")).toBe(undefined);
  expect(checkOf('echo "x && npx fallow audit"', both)).toBe(undefined);
  expect(checkOf("npx fallow audit || true", both)?.masked).toBe(true);
  expect(checkOfArgv(["npx", "fallow", "audit"], both)).toMatchObject({
    kinds: ["static"],
    commands: [FALLOW.key],
  });
  expect(checkOfArgv(["echo", "x; npx fallow audit"], both)).toBe(undefined);
});

const TSC = listed("npx tsc --noEmit", "static");
const task = (extra: Partial<Task> = {}): Task => ({
  ...newTask(1, "medium", "p0"),
  required: ["static"],
  listed: [LINT, TSC],
  ...extra,
});
const edit = (t: Task): Task => ({ ...t, files: ["a.ts"], lastEditAt: 5 });
const run = (
  t: Task,
  command: string,
  passed: boolean,
  at: number,
  print: string,
  output?: string,
): Task => {
  const check = checkOf(command, t.listed)!;
  return onCheck(t, passed, at, print, check.kinds, output, check);
};
const RED_LINT = "src/a.ts: Error: unused value";
const RED_TSC = "src/b.ts(1,1): error TS2322: wrong type";

test("each wanted command must pass on the latest code", () => {
  let t = edit(task());
  t = run(t, "npm run lint", true, 6, "p1");
  expect(commandsMissing(t, "p1").map((l) => l.command)).toEqual([TSC.command]);
  expect(stopVerdict(t, "Done.", "p1").block).toContain("`npx tsc --noEmit`");
  t = run(t, "npx tsc --noEmit", true, 7, "p1");
  expect(verified(t, "p1")).toBe(true);
  expect(commandsMissing(t, "p2").length).toBe(2);
});

test("two commands red before the first edit both count while unchanged", () => {
  let t = task();
  t = run(t, "npm run lint", false, 2, "p0", RED_LINT);
  t = run(t, "npx tsc --noEmit", false, 3, "p0", RED_TSC);
  expect(t.openKinds).toEqual([]);
  t = edit(t);
  t = run(t, "npm run lint", false, 6, "p1", RED_LINT);
  t = run(t, "npx tsc --noEmit", false, 7, "p1", RED_TSC);
  expect(commandsMissing(t, "p1")).toEqual([]);
  expect(verified(t, "p1")).toBe(true);
  t = run(t, "npx tsc --noEmit", false, 8, "p1", "Error: something new");
  expect(t.openKinds).toEqual(["static"]);
  expect(commandsMissing(t, "p1").map((l) => l.command)).toEqual([TSC.command]);
});

test("a failing run of several wanted commands credits none of them", () => {
  let t = run(task(), "npm run lint", false, 2, "p0", RED_LINT);
  t = edit(t);
  t = run(t, "npm run lint", false, 6, "p1", RED_LINT);
  t = run(t, "npm run lint && npx tsc --noEmit", false, 7, "p1", RED_LINT);
  expect(commandsMissing(t, "p1").length).toBe(2);
  expect(verified(t, "p1")).toBe(false);
});

test("light tasks and tasks stored earlier want no exact command", () => {
  expect(commandsMissing(edit(task({ track: "light" })), "p1")).toEqual([]);
  expect(commandsMissing(edit(task({ listed: undefined })), "p1")).toEqual([]);
});

const COMMANDS = md("- Test: `npm test`", "- Lint: `npm run check`");
const agents = (on: Parameters<typeof world>[0], text: string) =>
  on("fs.read", async (_$, e) => {
    if (e.path !== "/p/app/AGENTS.md") throw new Error("missing");
    return { value: text };
  });
const medium = async ($: Parameters<typeof write>[0]) => {
  for (const f of ["a", "b", "c", "d"]) await write($, `/p/app/src/${f}.ts`);
};

test("another run of the same kind does not close a medium task", async ($, on) => {
  const w = world(on);
  agents(on, COMMANDS);
  await medium($);
  w.later(1000);
  await bash($, "npx eslint .");
  await bash($, "npm test -- src/a.test.ts");
  await bash($, "npm run check -- --fix");
  w.later(1000);
  const block = (await stop($)).block;
  expect(block).toContain("`npm run check`");
  expect(block).toContain("`npm test`");
  await write($, "/p/app/src/e.ts");
  w.later(1000);
  await bash($, "CI=1 npm run check 2>&1");
  await bash($, "cd /p/app && npm run test");
  w.later(1000);
  expect((await stop($)).block).toBe(undefined);
});

test("a listed command flow did not know counts when run as written", async ($, on) => {
  const w = world(on);
  agents(
    on,
    md("- Test: `npm --prefix app test`", "- Lint: `npx fallow audit`"),
  );
  await medium($);
  w.later(1000);
  await bash($, "npm test && npx eslint .");
  w.later(1000);
  expect((await stop($)).block).toContain("`npx fallow audit`");
  await write($, "/p/app/src/e.ts");
  w.later(1000);
  await bash($, "npm --prefix app test && npx fallow audit");
  w.later(1000);
  expect((await stop($)).block).toBe(undefined);
});

test("a listed command run in one package does not stand for the root's", async ($, on) => {
  const w = world(on);
  agents(on, COMMANDS);
  await medium($);
  w.later(1000);
  await bash($, "cd packages/one && npm test && npm run check");
  w.later(1000);
  expect((await stop($)).block).toContain("`npm test`");
  await write($, "/p/app/src/e.ts");
  w.later(1000);
  await bash($, "cd /p/app/ && npm test && npm run check");
  w.later(1000);
  expect((await stop($)).block).toBe(undefined);
});

test("a light task still closes on any covering check", async ($, on) => {
  const w = world(on);
  agents(on, COMMANDS);
  await write($, "/p/app/src/a.ts");
  w.later(1000);
  await bash($, "npx eslint .");
  w.later(1000);
  expect((await stop($)).block).toBe(undefined);
});

test("a command added to AGENTS.md during the task counts from then on", async ($, on) => {
  const w = world(on);
  let text = md("- No code yet: the scaffold item fills this section.");
  on("fs.read", async (_$, e) => {
    if (e.path !== "/p/app/AGENTS.md") throw new Error("missing");
    return { value: text };
  });
  await medium($); // the task reads AGENTS.md: no commands yet
  text = md("- Test: `scripts/test.sh`");
  await write($, "/p/app/AGENTS.md");
  await write($, "/p/app/src/e.ts");
  w.later(1000);
  await bash($, "scripts/test.sh");
  w.later(1000);
  expect((await stop($)).block).toBe(undefined);
});

test("a project command run before the shell change opened a task counts for it", async ($, on) => {
  const git = { index: "a1", work: "a1" };
  const w = world(on, {}, git);
  agents(on, md("- Test: `scripts/test.sh`"));
  expect((await stop($)).block).toBe(undefined);
  git.work = "b2"; // no Edit or Write: no task until the turn ends
  await bash($, "python3 apply_fix.py");
  w.later(1000);
  await bash($, "scripts/test.sh");
  w.later(1000);
  expect((await stop($)).block).toBe(undefined);
});

test("an AGENTS.md that cannot be read later keeps the commands read before", async ($, on) => {
  const w = world(on);
  let readable = true;
  on("fs.read", async (_$, e) => {
    if (e.path !== "/p/app/AGENTS.md" || !readable) throw new Error("missing");
    return { value: COMMANDS };
  });
  await medium($);
  w.later(1000);
  readable = false;
  await bash($, "npx eslint .");
  w.later(1000);
  expect((await stop($)).block).toContain("`npm test`");
});
