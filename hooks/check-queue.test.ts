import type { On } from "claude-code";
import { expect, test, type TestBody } from "claude-code/testing";

import { MAX_CHECKS } from "./check-queue-policy";
import { bash, stop, world as flowWorld, write } from "./flow-fixture";
import { world as runnerWorld } from "./task-runner-fixture";

type T$ = Parameters<TestBody>[0];
const RUNS = "kit:checkqueue-run:";
const NPM = `${RUNS}app: npm test`;
const heavy = { [NPM]: { ms: [60_000], at: 1 } };

const LATE_MS = 5 * 60_000; // timers this long guard against a helper that hangs
const world: typeof flowWorld = (...args) => {
  const w = flowWorld(...args);
  w.other.fires = (ms) => ms < LATE_MS;
  return w;
};

// The helper beneath the mod: its line, whether its child still runs, and a wait to hold it in.
function helper(
  on: On,
  o: {
    entered?: () => void;
    line?: string;
    wait?: Promise<void>;
    mark?: string;
    status?: () => void;
    unmark?: () => void;
  } = {},
) {
  const seen = {
    asked: [] as string[],
    open: 0,
    marks: [] as (string | undefined)[],
  };
  on("process.spawn", async function* (_$, e) {
    seen.asked.push(e.argv.at(-1) ?? "");
    seen.open++;
    o.entered?.();
    try {
      await o.wait;
      yield {
        stream: "stdout" as const,
        text: (o.line ?? '{"slot":"held","waited":0}') + "\n",
      };
      if (!o.line?.includes("busy"))
        for (;;) {
          await Promise.resolve();
          yield { stream: "stderr" as const, text: "" };
        }
      return { value: { code: 0, signal: null } };
    } finally {
      seen.open--;
    }
  });
  on("env.get", async (_$, e) => ({
    value: e.name === "KIT_CHECK_QUEUE" ? o.mark : undefined,
  }));
  on("env.set", async (_$, e) => {
    seen.marks.push(e.value);
    if (e.value === undefined) o.unmark?.();
    return { value: {} };
  });
  on("ui.status", async () => {
    o.status?.();
    return { value: undefined };
  });
  return seen;
}

const settle = async (until: () => boolean) => {
  for (let i = 0; i < 2000 && !until(); i++) await Promise.resolve();
};
const contextOf = (ran: unknown) =>
  ((ran as { context?: string[] }).context ?? []).join("\n");

test("a check nobody saw take long starts at once; a long run makes it heavy", async ($, on) => {
  let w: ReturnType<typeof world>;
  let ms = 500;
  const h = helper(on);
  w = world(on, {}, undefined, () => (w.later(ms), ""));
  await bash($, "npm test");
  expect(w.store[NPM]).toBe(undefined);
  ms = 45_000;
  await bash($, "npm test");
  expect(h.asked).toEqual([]);
  expect(w.store[NPM]).toMatchObject({ ms: [45_000] });
  await bash($, "npm test");
  expect(h.asked).toEqual(["app: npm test"]);
});

test("two chats that time a run at the same moment both keep it", async ($, on) => {
  const h = helper(on);
  const w = world(on, {}, undefined, () => (w.later(45_000), ""));
  await Promise.all([bash($, "npm test"), bash($, "npx jest")]);
  await Promise.all([bash($, "npm test"), bash($, "npx jest")]);
  expect(h.asked.sort()).toEqual(["app: jest", "app: npm test"]);
});

test("the checks run longest ago are forgotten, other entries stay", async ($, on) => {
  helper(on);
  const old = Object.fromEntries(
    Array.from({ length: MAX_CHECKS }, (_, i) => [
      `${RUNS}app: old ${i}`,
      { ms: [60_000], at: Date.parse("2026-10-27T11:00:00Z") + i },
    ]),
  );
  const w = world(on, { ...old, "kit:pins:x": 1 }, undefined, () => {
    w.later(45_000);
    return "";
  });
  await bash($, "npm test");
  const kept = Object.keys(w.store).filter((key) => key.startsWith(RUNS));
  expect(kept.length).toBe(MAX_CHECKS);
  expect(kept).toContain(NPM);
  expect(kept).not.toContain(`${RUNS}app: old 0`);
  expect(w.store["kit:pins:x"]).toBe(1);
});

test("a heavy check holds the slot while it runs and gives it back", async ($, on) => {
  let during = 0;
  const h = helper(on);
  world(on, { ...heavy }, undefined, () => ((during = h.open), ""));
  const ran = await bash($, "npm test");
  expect(during).toBe(1);
  expect(contextOf(ran)).not.toContain("kit queue");
  await settle(() => h.open === 0);
  expect(h.open).toBe(0);
  expect(h.marks.length).toBe(2);
  expect(h.marks[1]).toBe(undefined);
});

test("other commands never ask for the slot", async ($, on) => {
  const h = helper(on);
  world(on, { ...heavy });
  await bash($, "ls -la");
  await bash($, "npx tsc --noEmit");
  expect(h.asked).toEqual([]);
});

test("the wait is told, and the check runs beside another one after the longest wait", async ($, on) => {
  let ran = 0;
  const h = helper(on, {
    line: '{"slot":"busy","waited":300000,"by":"game: tools/test.sh"}',
  });
  world(on, { ...heavy }, undefined, () => (ran++, ""));
  const out = contextOf(await bash($, "npm test"));
  expect(ran).toBe(1);
  expect(out).toContain("game: tools/test.sh");
  expect(out).toContain("beside it");
  expect(h.marks).toEqual([]);
});

test("a helper that says nothing useful holds up no check", async ($, on) => {
  let ran = 0;
  helper(on, { line: "node: not found" });
  world(on, { ...heavy }, undefined, () => (ran++, ""));
  await bash($, "npm test");
  expect(ran).toBe(1);
});

test("a helper that hangs holds up no check", async ($, on) => {
  let ran = 0;
  helper(on, { wait: new Promise<void>(() => {}) });
  const w = world(on, { ...heavy }, undefined, () => (ran++, ""));
  w.other.fires = (ms) => ms >= LATE_MS;
  await bash($, "npm test");
  expect(ran).toBe(1);
});

test("a clock that fails holds up no check and keeps no slot", async ($, on) => {
  let ran = 0;
  const h = helper(on);
  const w = world(on, { ...heavy }, undefined, () => (ran++, ""));
  w.other.now = () => {
    if (h.open) throw new Error("no clock");
  };
  await bash($, "npm test");
  expect(ran).toBe(1);
  await settle(() => h.open === 0);
  expect(h.open).toBe(0);
});

test("a status line or a mark that fails keeps no slot", async ($, on) => {
  let ran = 0;
  let fails = 1;
  const h = helper(on, {
    status: () => {
      throw new Error("no status line");
    },
    unmark: () => {
      if (fails-- > 0) throw new Error("no environment");
    },
  });
  world(on, { ...heavy }, undefined, () => (ran++, ""));
  await bash($, "npm test");
  expect(ran).toBe(1);
  await settle(() => h.open === 0);
  expect(h.open).toBe(0);
});

test("a refused check gives the slot back and is not timed", async ($, on) => {
  const h = helper(on);
  const w = world(on, { ...heavy });
  w.other.bash = () => ({ deny: "no" });
  await bash($, "npm test");
  await settle(() => h.open === 0);
  expect(h.asked.length).toBe(1);
  expect(h.open).toBe(0);
  expect(w.store[NPM]).toEqual(heavy[NPM]);
});

test("a check in the background keeps the slot until nothing writes its output", async ($, on) => {
  let end!: (code: number) => void;
  const followed: string[] = [];
  const h = helper(on);
  const w = world(on, { ...heavy });
  w.other.run = (argv) => {
    if (argv[2] !== "writers") return undefined;
    followed.push(argv.at(-1) ?? "");
    return new Promise((r) => (end = r));
  };
  w.other.bash = () => ({
    result: { stdout: "", stderr: "", backgroundTaskId: "b1" },
    text: "Command running in background with ID: b1. Output is being written to: /t/tasks/b1.output. You will be notified",
  });
  await bash($, "npm test");
  await settle(() => followed.length > 0);
  expect(followed).toEqual(["/t/tasks/b1.output"]);
  expect(h.open).toBe(1);
  expect(h.marks.at(-1)).toBe(undefined); // a chat started now is no part of it
  end(0);
  await settle(() => h.open === 0);
  expect(h.open).toBe(0);
});

const DAY = 24 * 60 * 60_000;
const slow = { [NPM]: { ms: [200_000, 200_000, 200_000], at: 1 } };

test("a suite that is slow every time is told once a week per project", async ($, on) => {
  helper(on);
  const w = world(on, {}, undefined, () => (w.later(200_000), ""));
  expect(contextOf(await bash($, "npm test"))).not.toContain("/perf tests");
  expect(contextOf(await bash($, "npm test"))).not.toContain("/perf tests");
  expect(contextOf(await bash($, "npm test"))).toContain("/perf tests");
  expect(contextOf(await bash($, "npm test"))).not.toContain("/perf tests");
  w.later(6 * DAY);
  expect(contextOf(await bash($, "npm test"))).not.toContain("/perf tests");
  w.later(DAY);
  expect(contextOf(await bash($, "npm test"))).toContain("/perf tests");
});

test("a slow suite that goes to the background is told too, by its earlier runs", async ($, on) => {
  helper(on);
  const w = world(on, { ...slow });
  w.other.run = (argv) =>
    argv[2] === "writers" ? new Promise(() => {}) : undefined;
  w.other.bash = () => ({
    result: { stdout: "", stderr: "", backgroundTaskId: "b1" },
    text: "Command was moved to the background (ID: b1). Output is being written to: /t/tasks/b1.output. You will be notified",
  });
  expect(contextOf(await bash($, "npm test"))).toContain("/perf tests");
});

test("the wait and the slow suite are told together; a full store loses no result", async ($, on) => {
  helper(on, { line: '{"slot":"busy","waited":300000}' });
  const w = world(on, { ...slow }, undefined, () => (w.later(200_000), ""));
  const told = contextOf(await bash($, "npm test"));
  expect(told).toContain("beside it");
  expect(told).toContain("/perf tests");
  Object.defineProperty(w.store, "kit:checkqueue-hint:app", {
    get: () => undefined,
    set: () => {
      throw new Error("full");
    },
  });
  const ran = await bash($, "npm test");
  expect((ran as { deny?: string }).deny).toBe(undefined);
  expect(contextOf(ran)).toContain("beside it");
  expect(contextOf(ran)).not.toContain("/perf tests");
});

test("a subagent's run is not told and leaves the week to the chat", async ($, on) => {
  helper(on);
  const w = world(on, { ...slow }, undefined, () => (w.later(200_000), ""));
  const own = await $.tool.call({
    tool: "Bash",
    command: "npm test",
    agentId: "a1",
  } as never);
  expect(contextOf(own)).not.toContain("/perf tests");
  expect(contextOf(await bash($, "npm test"))).toContain("/perf tests");
});

test("no word about a slow suite with the queue off or inside another check", async ($, on) => {
  const o = { mark: "another-chat" as string | undefined };
  helper(on, o);
  const w = world(on, { ...slow });
  expect(contextOf(await bash($, "npm test"))).not.toContain("/perf tests");
  o.mark = undefined;
  w.store["kit:checkqueue-off"] = true;
  expect(contextOf(await bash($, "npm test"))).not.toContain("/perf tests");
});

test("a check started by a chat that is itself a check does not wait for it", async ($, on) => {
  const h = helper(on, { mark: "another-chat" });
  world(on, { ...heavy });
  await bash($, "npm test");
  expect(h.asked).toEqual([]);
});

test("/checkqueue off holds for every chat and on brings it back", async ($, on) => {
  const h = helper(on);
  world(on, { ...heavy });
  const say = async (args: string) =>
    (
      (await $.command.run({ command: "checkqueue", args } as never)) as {
        text?: string;
      }
    ).text;
  expect(await say("off")).toContain("queue: off");
  await bash($, "npm test");
  expect(h.asked).toEqual([]);
  expect(await say("on")).toContain("app: npm test");
  await bash($, "npm test");
  expect(h.asked.length).toBe(1);
});

test("flow's evidence starts after the wait: an edit made meanwhile is covered", async ($, on) => {
  let go!: () => void;
  let enter!: () => void;
  const entered = new Promise<void>((r) => (enter = r));
  const git = { index: "a", work: "a" };
  helper(on, { wait: new Promise<void>((r) => (go = r)), entered: enter });
  const w = world(on, { ...heavy }, git);
  git.work = "b";
  await write($, "/p/app/src/a.ts");
  w.later(1000);
  const check = bash($, "npm test");
  await entered;
  git.work = "c";
  await write($, "/p/app/src/a.ts");
  w.later(1000);
  go();
  await check;
  expect((await stop($)).block).toBe(undefined);
});

const task = ($: T$) =>
  $.tool.call({
    tool: "mcp__kit__run_task",
    brief: "Fix it.",
    checks: [["npm", "test"]],
    family: "terra",
  } as never);

test("run_task's checks take their turn too", async ($, on) => {
  const w = runnerWorld(on, {
    slot: '{"slot":"held","waited":65000,"by":"game: tools/test.sh"}',
  });
  on("env.get", async () => ({ value: undefined }));
  on("env.set", async () => ({ value: {} }));
  on("ui.status", async () => ({ value: undefined }));
  Object.assign(w.store, heavy);
  const ran = await task($);
  expect(w.checks.length).toBe(1);
  expect(w.queue.asked).toEqual(["app: npm test"]);
  expect(contextOf(ran)).toContain("waited 1m 5s");
  await settle(() => w.queue.open === 0);
  expect(w.queue.open).toBe(0);
});
