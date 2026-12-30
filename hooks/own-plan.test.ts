import { expect, test } from "claude-code/testing";
import type { On } from "claude-code";
import type { TestBody } from "claude-code/testing";

import { delegate, world } from "./delegate-fixture";
import { FOOTER } from "./delegate-run";
import { CHANGE_LABELS, newTask, type Task } from "./flow-policy";
import { reviewProblem } from "./flow-evidence";
import { labelAnswer } from "./label-fixture";
import { LABELS } from "./model-policy";
import { STAND_IN_MARK } from "./stand-in-policy";

// Claude Max, the pace on Claude's side (its week unread, or GPT off): a fresh Claude subagent
// gives the second plan and a review below V3, without a question to the user and without a GPT run.
type T$ = Parameters<TestBody>[0];

function setup(on: On, store: Record<string, unknown> = {}) {
  const asked: string[] = [];
  const spawn = { model: "claude-fable-5-2", id: 0 };
  on("session.id", async () => ({ value: "s1" }));
  on("ui.log", async () => ({ value: undefined }));
  on("ui.invalidate", async () => ({ value: undefined }));
  on("clock.after", async () => ({ value: undefined }));
  on("classic.Stop", async () => ({ value: {} }));
  on("model.classify", async () => ({ value: LABELS.routine }));
  on("model.complete", async (_$, e) =>
    labelAnswer(e.prompt, { change: CHANGE_LABELS.heavy }),
  );
  on("prompt.submit", async (_$, e) => ({ text: e.text }));
  on("tool.call", { tool: ["Edit", "Write", "NotebookEdit"] }, async () => ({
    result: { type: "update" },
  }));
  on("tool.call", { tool: "AskUserQuestion" }, async () => {
    asked.push("asked");
    return { deny: "dismissed" };
  });
  on("agent.spawn", async () => ({
    model: spawn.model,
    agentId: `a${(spawn.id += 1)}`,
  }));
  on("turn.complete", async () => ({ text: "" }));
  const w = world(on, { store: { mode: "off", ...store } });
  return { w, asked, spawn };
}
const ask = ($: T$, text: string) =>
  $.prompt.submit({ text, origin: { kind: "composer" } } as never);
const write = async ($: T$, path = "/p/app/src/billing.ts") =>
  (
    (await $.tool.call({
      tool: "Write",
      file_path: path,
      content: "x",
    } as never)) as { deny?: string }
  ).deny;
const task = (w: { store: Record<string, unknown> }) =>
  (w.store.flowTasks as Record<string, Task>).s1;
async function agent(
  $: T$,
  s: { id: number },
  prompt: string,
  answer: string,
  o: { fork?: boolean; resume?: { agentId: string }; reason?: string } = {},
) {
  const { reason = "answer", ...how } = o;
  await $.agent.spawn({
    subagentType: "Plan",
    prompt,
    fork: false,
    provider: { plugin: "engine" },
    ...how,
  } as never);
  await $.turn.complete({ agentId: `a${s.id}`, answer, reason } as never);
}
const HEAVY = "Add a billing endpoint with invoices and refunds";
const PROMPT = `Billing: goal.\n${STAND_IN_MARK}`;

for (const gpt of [true, false])
  test(`on Max a fresh Claude plan opens the gate, unasked and without GPT (GPT on: ${gpt})`, async ($, on) => {
    const { w, asked, spawn } = setup(on, { gpt });
    await ask($, HEAVY);
    const out = await delegate($, { role: "plan", brief: "Billing: goal." });
    expect(out).toContain('subagent_type "Plan", model "fable"');
    expect(out).toContain(STAND_IN_MARK);
    expect(task(w).plan?.done).toBeUndefined(); // the route alone is no plan
    expect(await write($)).toContain("kit plan gate");
    await agent($, spawn, PROMPT, "Use a queue.");
    expect(task(w).plan?.done).toBe("claude");
    expect(await write($)).toBeUndefined();
    expect(asked.length).toBe(0);
    expect(w.spawned.length).toBe(0);
  });

test("on Max a fork, a resumed agent, a weak model, a cut or empty answer or no mark is no plan", async ($, on) => {
  const { w, spawn } = setup(on);
  await ask($, HEAVY);
  await agent($, spawn, PROMPT, "Use a queue.", { fork: true });
  await agent($, spawn, PROMPT, "Use a queue.", { resume: { agentId: "a1" } });
  await agent($, spawn, PROMPT, "I was going to", { reason: "error" });
  await agent($, spawn, PROMPT, "  ");
  await agent($, spawn, "Billing: goal.", "Use a queue.");
  spawn.model = "claude-sonnet-5-6";
  await agent($, spawn, PROMPT, "Use a queue.");
  expect(task(w).plan?.done).toBeUndefined();
  expect(await write($)).toContain("kit plan gate");
});

test("on Max a Claude plan made before the request counts, until code changes", async ($, on) => {
  const { w, spawn } = setup(on);
  await agent($, spawn, PROMPT, "Use a queue.");
  await ask($, HEAVY);
  expect(task(w).plan?.done).toBe("claude");
  expect(await write($)).toBeUndefined();
  await ask($, "Also add a subscriptions module with its own storage");
  expect(task(w).plan?.done).toBeUndefined();
  expect(await write($)).toContain("kit plan gate");
});

test("on Max a forked reviewer is no second pair of eyes", async ($, on) => {
  const { w, spawn } = setup(on, { flowTasks: { s1: reviewed(2) } });
  const prompt = `Review it.\n${FOOTER.review}`;
  await agent($, spawn, prompt, "verdict: pass", { fork: true });
  expect(task(w).review).toBeUndefined();
});

test("on Max a review on a thread kit no longer knows goes on with GPT", async ($, on) => {
  const { w } = setup(on);
  await delegate($, { role: "review", brief: "And now?", thread: "t-old" });
  expect(w.spawned[0]?.argv.slice(1, 4)).toEqual(["exec", "resume", "t-old"]);
});

const reviewed = (gateV: 2 | 3): Task => ({
  ...newTask(1, "heavy"),
  gateV,
  levels: { d: 2, e: 2, v: gateV, r: 0 },
  lastEditAt: 1,
  lastCheckAt: 2,
  files: ["src/a.ts"],
  claudeWrote: true,
});
for (const gateV of [2, 3] as const)
  test(`on Max a review at V${gateV} ${gateV === 2 ? "is a fresh Claude's and counts" : "stays GPT's; Claude's does not count"}`, async ($, on) => {
    const { w, asked, spawn } = setup(on, {
      flowTasks: { s1: reviewed(gateV) },
      ...(gateV === 2 ? { gpt: false } : {}), // else the pace gives it to GPT (pace.test.ts)
    });
    const out = await delegate($, { role: "review", brief: "Review it." });
    expect(w.spawned.length).toBe(gateV === 2 ? 0 : 1);
    if (gateV === 2) expect(out).toContain(FOOTER.review);
    await agent(
      $,
      spawn,
      `Review it.\n${FOOTER.review}`,
      "verdict: pass\nfailure-paths: retry",
    );
    const problem = reviewProblem(task(w), undefined);
    if (gateV === 2) expect(problem).toBeUndefined();
    else expect(problem).toContain("needs another family");
    expect(asked.length).toBe(0);
  });
