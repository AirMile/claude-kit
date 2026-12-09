import { expect, test } from "claude-code/testing";
import type { On } from "claude-code";
import type { TestBody } from "claude-code/testing";

import { FOOTER } from "./delegate-run";
import { reviewProblem } from "./flow-evidence";
import { CHANGE_LABELS, newTask, type Task } from "./flow-policy";
import { LABELS } from "./model-policy";
import { world, delegate } from "./delegate-fixture";
import { labelAnswer } from "./label-fixture";
import { answerOf, NO, STAND_IN_MARK, YES } from "./stand-in-policy";

type T$ = Parameters<TestBody>[0];
type Out = { deny?: string };

// GPT's 5h window full (`fullAfter: 0`), Gemini off: no other family has room. The user's
// answer to kit's dialog is `answer` (undefined: dismissed); the subagent runs on `model`.
function setup(
  on: On,
  o: {
    answer?: string;
    model?: string;
    store?: Record<string, unknown>;
    gptOff?: boolean;
  } = {},
) {
  const asked: string[] = [];
  const spawn = { model: o.model ?? "claude-fable-5-2", id: 0 };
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
  on("tool.call", { tool: "AskUserQuestion" }, async (_$, e) => {
    const { questions } = e as unknown as { questions: { question: string }[] };
    const question = questions[0]?.question ?? "";
    asked.push(question);
    if (o.answer === undefined) return { deny: "dismissed" };
    return { result: { questions, answers: { [question]: o.answer } } };
  });
  on("agent.spawn", async () => ({
    model: spawn.model,
    agentId: `a${(spawn.id += 1)}`,
  }));
  on("turn.complete", async () => ({ text: "" }));
  const w = world(on, {
    fullAfter: 0,
    store: {
      mode: "off",
      gemini: false,
      ...(o.gptOff ? { gpt: false } : {}),
      ...o.store,
    },
  });
  return { w, asked, spawn };
}
const ask = ($: T$, text: string) =>
  $.prompt.submit({ text, origin: { kind: "composer" } } as never);
const write = async ($: T$, path: string) =>
  (await $.tool.call({
    tool: "Write",
    file_path: path,
    content: "x",
  } as never)) as Out;
const task = (w: { store: Record<string, unknown> }) =>
  (w.store.flowTasks as Record<string, Task>).s1;
// A subagent with `prompt` starts and answers `answer`.
async function agent(
  $: T$,
  s: { id: number },
  prompt: string,
  answer: string,
  fork = false,
) {
  await $.agent.spawn({
    subagentType: "Plan",
    prompt,
    fork,
    provider: { plugin: "engine" },
  } as never);
  await $.turn.complete({
    agentId: `a${s.id}`,
    answer,
    reason: "answer",
  } as never);
}
const plan = ($: T$) => delegate($, { role: "plan", brief: "Billing: goal." });

test("no family with room: kit asks once; on yes a marked Claude plan opens the gate", async ($, on) => {
  const { w, asked, spawn } = setup(on, { answer: YES });
  await ask($, "Add a billing endpoint with invoices and refunds");
  const out = await plan($);
  expect(out).toContain("Not delegated");
  expect(out).toContain("Stand-in agreed by the user");
  expect(out).toContain('model "fable"');
  expect(asked.length).toBe(1);
  expect(asked[0]).toContain("GPT and Gemini have no room");
  expect(task(w).plan?.done).toBeUndefined(); // the route alone is no plan
  expect((await write($, "/p/app/src/billing.ts")).deny).toContain(
    "kit plan gate",
  );
  await plan($); // asked again: the answer stands, no second dialog
  expect(asked.length).toBe(1);
  await agent($, spawn, `Billing: goal.\n${STAND_IN_MARK}`, "Use a queue.");
  expect(task(w).plan?.done).toBe("claude");
  expect((await write($, "/p/app/src/billing.ts")).deny).toBeUndefined();
});

test("the user's no stands for the task: a marked Claude plan does not count", async ($, on) => {
  const { w, asked, spawn } = setup(on, { answer: NO });
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(await plan($)).toContain("the user did not agree");
  await plan($);
  expect(asked.length).toBe(1); // a no stands for the task
  await agent($, spawn, `Billing: goal.\n${STAND_IN_MARK}`, "Use a queue.");
  expect(task(w).plan?.done).toBeUndefined();
  expect((await write($, "/p/app/src/a.ts")).deny).toContain("kit plan gate");
  await ask($, "skip second opinion"); // the waiver still opens it
  expect((await write($, "/p/app/src/a.ts")).deny).toBeUndefined();
});

test("a closed dialog keeps nothing: the next call asks again; a typed yes counts", async ($, on) => {
  const o: { answer?: string } = {};
  const { w, asked } = setup(on, o as never);
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(await plan($)).toContain("no plain yes or no");
  expect(task(w).standIn).toBeUndefined();
  (o as { answer?: string }).answer = "ja, doe maar";
  expect(await plan($)).toContain("Stand-in agreed by the user");
  expect(asked.length).toBe(2);
});

test("only a bare yes typed under Other is a yes; a yes with a but is no answer", () => {
  for (const no of [
    "ok wait",
    "ok, wacht op GPT",
    "prima, laat maar",
    "okay never mind",
    "yes but later",
    "ja maar pas na GPT",
    "ok, geen stand-in",
    "yes, never",
    "yes. not now",
    "ja! nee toch niet",
    "ok... not yet",
  ])
    expect(answerOf(no)).not.toBe(true);
  for (const yes of [YES, "ja", "Yes!", "ok.", "ja, doe maar", "is goed"])
    expect(answerOf(yes)).toBe(true);
  for (const no of [NO, "nee", "No."]) expect(answerOf(no)).toBe(false);
  expect(answerOf("yes but later")).toBeUndefined();
});

test("a typed yes with a but keeps nothing: the next call asks again", async ($, on) => {
  const o: { answer?: string } = { answer: "ok, wacht op GPT" };
  const { w, asked } = setup(on, o as never);
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(await plan($)).toContain("no plain yes or no");
  expect(task(w).standIn).toBeUndefined();
  o.answer = NO;
  expect(await plan($)).toContain("the user did not agree");
  expect(asked.length).toBe(2);
});

test("two plan calls at once share one dialog", async ($, on) => {
  const { asked } = setup(on, { answer: YES });
  await ask($, "Add a billing endpoint with invoices and refunds");
  const both = await Promise.all([plan($), plan($)]);
  expect(asked.length).toBe(1);
  for (const out of both) expect(out).toContain("Stand-in agreed by the user");
});

test("observe mode asks nothing about a stand-in", async ($, on) => {
  const { asked } = setup(on, { answer: YES });
  await ask($, "Add a billing endpoint with invoices and refunds");
  await $.command.run({ command: "plangate", args: "observe" } as never);
  expect(await plan($)).toContain("Not delegated");
  expect(asked.length).toBe(0);
});

test("a stand-in plan cut off by an error, or a resumed agent, does not count", async ($, on) => {
  const { w, spawn } = setup(on, { answer: YES });
  await ask($, "Add a billing endpoint with invoices and refunds");
  await plan($);
  await $.agent.spawn({
    subagentType: "Plan",
    prompt: STAND_IN_MARK,
    fork: false,
    provider: { plugin: "engine" },
  } as never);
  await $.turn.complete({
    agentId: `a${spawn.id}`,
    answer: "I was going to",
    reason: "error",
  } as never);
  expect(task(w).plan?.done).toBeUndefined();
  await $.agent.spawn({
    subagentType: "Plan",
    prompt: STAND_IN_MARK,
    fork: false,
    resume: { agentId: "a1" },
    provider: { plugin: "engine" },
  } as never);
  await $.turn.complete({
    agentId: `a${spawn.id}`,
    answer: "Use a queue.",
    reason: "answer",
  } as never);
  expect(task(w).plan?.done).toBeUndefined();
});

test("after a yes a fork, a weaker model or an empty answer does not count", async ($, on) => {
  const { w, spawn } = setup(on, { answer: YES });
  await ask($, "Add a billing endpoint with invoices and refunds");
  await plan($);
  await agent($, spawn, STAND_IN_MARK, "Use a queue.", true); // a fork knows the chat's plan
  expect(task(w).plan?.done).toBeUndefined();
  spawn.model = "claude-sonnet-5-5";
  await agent($, spawn, STAND_IN_MARK, "Use a queue.");
  expect(task(w).plan?.done).toBeUndefined();
  spawn.model = "claude-opus-5-5";
  await agent($, spawn, STAND_IN_MARK, "  ");
  expect(task(w).plan?.done).toBeUndefined();
  await agent($, spawn, STAND_IN_MARK, "Use a queue.");
  expect(task(w).plan?.done).toBe("claude");
});

test("a marked plan started before the yes does not count", async ($, on) => {
  const { w, spawn } = setup(on, { answer: YES });
  await ask($, "Add a billing endpoint with invoices and refunds");
  await $.agent.spawn({
    subagentType: "Plan",
    prompt: STAND_IN_MARK,
    fork: false,
    provider: { plugin: "engine" },
  } as never);
  await plan($); // the yes comes now
  await $.turn.complete({
    agentId: `a${spawn.id}`,
    answer: "Use a queue.",
    reason: "answer",
  } as never);
  expect(task(w).plan?.done).toBeUndefined();
});

test("GPT and Gemini switched off by the user: no question, nobody counts as asked", async ($, on) => {
  const { w, asked } = setup(on, { gptOff: true });
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(await plan($)).toContain("Not delegated");
  expect(asked.length).toBe(0);
  expect(task(w).plan?.done).toBe("none");
});

test("a plan call with no gate waiting asks nothing", async ($, on) => {
  const { asked } = setup(on, { answer: YES });
  expect(await plan($)).toContain("Not delegated");
  expect(asked.length).toBe(0);
});

// V3, Claude wrote: a review needs another family, or the user's yes to a Claude stand-in.
const v3 = (over: Partial<Task> = {}): Task => ({
  ...newTask(1, "heavy"),
  gateV: 3,
  levels: { d: 2, e: 2, v: 3, r: 0 },
  lastEditAt: 1,
  lastCheckAt: 2,
  files: ["src/a.ts"],
  claudeWrote: true,
  ...over,
});
const review = ($: T$) =>
  delegate($, { role: "review", brief: "Review the retry change." });
const verdict = "verdict: pass\nfailure-paths: retry, timeout";

test("a V3 review with no family: on yes a marked Claude reviewer counts", async ($, on) => {
  const { w, asked, spawn } = setup(on, {
    answer: YES,
    store: { flowTasks: { s1: v3() } },
  });
  const out = await review($);
  expect(out).toContain("Stand-in agreed by the user");
  expect(out).toContain(FOOTER.review);
  expect(asked[0]).toContain("the review of this V3 task");
  await agent($, spawn, `Review.\n${FOOTER.review}`, verdict);
  expect(task(w).review).toMatchObject({ family: "claude", standIn: true });
  expect(reviewProblem(task(w), undefined)).toBeUndefined();
});

test("a V3 Claude review without a yes stays a review that does not count", async ($, on) => {
  const { w, spawn } = setup(on, {
    answer: NO,
    store: { flowTasks: { s1: v3() } },
  });
  expect(await review($)).toContain("the user did not agree");
  await agent($, spawn, `Review.\n${FOOTER.review}`, verdict);
  expect(task(w).review).toMatchObject({ family: "claude", outcome: "pass" });
  expect(task(w).review?.standIn).toBeUndefined();
  expect(reviewProblem(task(w), undefined)).toContain(
    "a V3 review needs another family",
  );
});

test("below V3 a review with no family asks nothing", async ($, on) => {
  const { asked } = setup(on, {
    answer: YES,
    store: {
      flowTasks: {
        s1: v3({ gateV: 2, levels: { d: 1, e: 1, v: 2, r: 0 } }),
      },
    },
  });
  expect(await review($)).toContain("Route: Claude");
  expect(asked.length).toBe(0);
});

for (const pin of [
  { provider: "gpt" },
  { thread: "t-1" },
  { author: "gemini" },
])
  test(`a V3 review pinned or of another family's code asks nothing (${JSON.stringify(pin)})`, async ($, on) => {
    const { asked } = setup(on, {
      answer: YES,
      store: { flowTasks: { s1: v3() } },
    });
    await delegate($, { role: "review", brief: "Review.", ...pin } as never);
    expect(asked.length).toBe(0);
  });
