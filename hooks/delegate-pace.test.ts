import { expect, test } from "claude-code/testing";

import { delegate, world } from "./delegate-fixture";
import { newTask } from "./flow-policy";
import { STAND_IN_MARK } from "./stand-in-policy";

// The pace (pace.ts) through the whole delegate call on Claude Max. ChatGPT's week reads 6% with
// 100h of 168 left: 34 points behind the time gone by.
const answer = (text: string) =>
  JSON.stringify({ type: "item.completed", item: { type: "agent_message", text } });
const WHY_GPT =
  "ChatGPT's week is 34 behind the time gone by, Fable's week is 10 ahead of the time gone by";

test("with Fable's week ahead a second plan runs on Sol, and the log says which model and why", async ($, on) => {
  const w = world(on, {
    week: { claude: 20, fable: 50 },
    events: [answer("Plan: do it.")],
  });
  const out = await delegate($, { role: "plan", brief: "Plan it." });
  expect(w.spawned[0]?.argv).toContain("gpt-6.1-sol");
  expect(w.fableReads()).toBe(1);
  expect(out).toContain(`Why this model: ${WHY_GPT}`);
  expect(w.store.flowLog).toMatchObject([
    { text: "plan", provider: "gpt", model: "Sol 6.1", reason: WHY_GPT },
  ]);
});

test("Fable's own figure decides, not Claude's whole week", async ($, on) => {
  const w = world(on, { week: { claude: 60, fable: 2 } });
  const out = await delegate($, { role: "review", brief: "Review it." });
  expect(w.spawned.length).toBe(0);
  expect(out).toContain('model "fable"');
  expect(w.store.flowLog).toMatchObject([
    { text: "review", provider: "claude", model: "fable" },
  ]);
});

test("a V2 review runs on Astra while ChatGPT is far behind its week", async ($, on) => {
  on("session.id", async () => ({ value: "s1" }));
  const w = world(on, {
    week: { claude: 20, fable: 50 },
    events: [answer("verdict: pass")],
    store: { flowTasks: { s1: { ...newTask(1, "heavy"), gateV: 2 } } },
  });
  await delegate($, { role: "review", brief: "Review it." });
  expect(w.spawned[0]?.argv).toContain("gpt-6-astra");
});

test("a plan GPT failed at names the Claude plan that counts instead", async ($, on) => {
  const w = world(on, {
    week: { claude: 20, fable: 50 },
    events: [JSON.stringify({ type: "turn.failed", error: { message: "offline" } })],
  });
  const out = await delegate($, { role: "plan", brief: "Plan it." });
  expect(w.spawned.length).toBe(1);
  expect(out).toContain("failed: offline");
  expect(out).toContain('subagent_type "Plan", model "fable"');
  expect(out).toContain(STAND_IN_MARK);
});

test("a GPT plan cut off halfway does not count and names the Claude plan that does", async ($, on) => {
  world(on, {
    week: { claude: 20, fable: 50 },
    events: [
      answer("Plan: first"),
      JSON.stringify({ type: "turn.failed", error: { message: "offline" } }),
    ],
  });
  const out = await delegate($, { role: "plan", brief: "Plan it." });
  expect(out).toContain("Plan: first");
  expect(out).toContain("This plan does not count.");
  expect(out).toContain(STAND_IN_MARK);
});

test("search and a named model never read the Fable limit", async ($, on) => {
  const w = world(on, { week: { claude: 20, fable: 50 }, events: [answer("ok")] });
  await delegate($, { role: "search", brief: "Find it." });
  await delegate($, { role: "plan", family: "sol", brief: "Plan it." });
  expect(w.fableReads()).toBe(0);
});

test("on Claude Pro GPT gives the plan without a look at Fable", async ($, on) => {
  const w = world(on, {
    week: { claude: 20 },
    events: [answer("ok")],
    store: { plan: "pro" },
  });
  const out = await delegate($, { role: "plan", brief: "Plan it." });
  expect(w.spawned.length).toBe(1);
  expect(w.fableReads()).toBe(0);
  expect(out).not.toContain("Why this model:");
});
