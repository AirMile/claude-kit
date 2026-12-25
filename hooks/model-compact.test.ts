import type { On } from "claude-code";
import { expect, test, type TestBody } from "claude-code/testing";

import { band, runText, world } from "./auto-model-fixture";
import { LABELS } from "./model-policy";

// The model question of the first prompt after a compaction (auto-model.ts, model-switch.ts).
const TYPED = { kind: "composer" } as const;
const OTHER = { kind: "plugin", name: "other" } as const;
const TASK = "add a submit button to the login form";
const FABLE = "claude-fable-5-2";
const MSGS = [{ role: "user", text: "Fix it", toolUses: [], handle: "u1" }];
type T$ = Parameters<TestBody>[0];
type Opts = Partial<Parameters<typeof world>[1]>;

// A Max chat well under way: its first prompt never gets the new-chat question.
async function chat($: T$, on: On, opts: Opts = {}) {
  const w = world(on, {
    model: FABLE,
    label: LABELS.routine,
    login: "claude_max",
    turns: 5,
    ...opts,
  });
  on("session.compact", async () => ({
    messages: [{ role: "user" as const, text: "summary", toolUses: [], handle: "s" }],
  }));
  // The mount comes first: a test may not register a hook once it called $.
  const ui = opts.drawn ? await band($, on) : undefined;
  await $.classic.SessionStart({ source: "clear" }); // module state can outlive a test
  await say($, "start on the importer work now please");
  expect(w.asked).toEqual([]);
  return { ...w, shown: async () => ui && runText(ui) };
}
const say = ($: T$, text: string, origin: object = TYPED) =>
  $.prompt.submit({ text, origin } as never);
const compact = ($: T$, trigger = "manual", extra = {}) =>
  $.session.compact({ trigger, messages: MSGS, ...extra } as never);

test("a lighter task after a compact asks once, and the switch holds", async ($, on) => {
  const w = await chat($, on, { answer: "Switch to Opus 5.6", drawn: true });
  await compact($);
  await say($, TASK);
  expect(w.asked.length).toBe(1);
  expect(w.asked[0]).toContain("Opus 5.6");
  expect(await w.shown()).toBe("▄ Opus 5.6");
  await say($, "and now a cancel button beside that one");
  expect(w.asked.length).toBe(1);
});

test("the question goes by the model running, not the session's own", async ($, on) => {
  const w = await chat($, on, {
    labels: [LABELS.routine, LABELS.routine, LABELS.heavy],
    answer: "Switch to Opus 5.6",
    drawn: true,
  });
  await compact($);
  await say($, TASK);
  expect(await w.shown()).toBe("▄ Opus 5.6");
  await compact($);
  await say($, "refactor auth"); // back up to Fable: short, but it needs more
  expect(w.asked.length).toBe(2);
  expect(w.offered[1]).toContain("Stay on Opus 5.6");
  expect(w.offered[1]).toContain("Switch to Fable 5.2");
});

test("staying keeps the model until the next compact", async ($, on) => {
  const w = await chat($, on, { answer: "Stay on Fable 5.2" });
  await compact($);
  await say($, TASK);
  await say($, TASK);
  expect(w.asked.length).toBe(1);
  expect(w.store.switches).toBeUndefined();
  await compact($);
  await say($, TASK);
  expect(w.asked.length).toBe(2);
});

for (const [name, text, label] of [
  ["a loose question", "how does the importer handle its retries?", LABELS.question],
  ["a short reply", "ga door", LABELS.routine],
  ["work that fits the model", "refactor the whole auth layer today", LABELS.heavy],
  ["a prompt the classifier could not sort", TASK, "junk"],
] as const)
  test(`no question after a compact for ${name}`, async ($, on) => {
    const w = await chat($, on, { labels: [LABELS.heavy, label] });
    await compact($);
    await say($, text);
    expect(w.asked).toEqual([]);
  });

for (const [name, trigger, extra] of [
  ["one core started inside a turn", "auto", {}],
  ["a precomputed summary", "precompute", {}],
  ["a subagent's own", "manual", { agentId: "a1" }],
] as const)
  test(`no question after a compact that is ${name}`, async ($, on) => {
    const w = await chat($, on);
    await compact($, trigger, extra);
    await say($, TASK);
    expect(w.asked).toEqual([]);
  });

test("no question with a locked model or the profile off", async ($, on) => {
  const w = await chat($, on, { store: { modelLock: "fable" } });
  await compact($);
  await say($, TASK);
  await $.command.run({ command: "mode", args: "model auto" });
  await $.command.run({ command: "mode", args: "off" });
  await compact($);
  await say($, TASK);
  // The prompt sent while off used the compact up: turning a profile on later asks nothing.
  await $.command.run({ command: "mode", args: "balanced" });
  await say($, TASK);
  expect(w.asked).toEqual([]);
});

test("any turn, a new or another chat uses the compact up; a notice without a turn does not", async ($, on) => {
  on("turn.start", async (_$, e) => ({ turnId: e.turnId }) as never);
  on("clock.every", () => new Promise<never>(() => {}));
  on("session.end", async (_$, e) => ({ sessionId: e.sessionId }) as never);
  const w = await chat($, on);
  // However it began: untyped, a kept prompt kit sent on, a notice that woke the chat.
  await compact($);
  await $.turn.start({ text: "Task: check the importer", turnId: "t1" } as never);
  await say($, TASK);
  await compact($);
  await $.session.end({ reason: "resume", sessionId: "s1" } as never);
  await say($, TASK);
  await compact($);
  await $.classic.SessionStart({ source: "clear" });
  await say($, TASK); // turns > 1 in this world: no new-chat question either
  expect(w.asked).toEqual([]);
  await compact($);
  await $.prompt.submit({ text: "idle notice", origin: OTHER, isMeta: true } as never);
  await say($, TASK);
  expect(w.asked.length).toBe(1);
});
