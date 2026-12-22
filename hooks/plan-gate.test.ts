import { expect, test } from "claude-code/testing";
import type { On } from "claude-code";
import type { TestBody } from "claude-code/testing";

import { CHANGE_LABELS, type Task } from "./flow-policy";
import { LABELS } from "./model-policy";
import { world, delegate } from "./delegate-fixture";
import { labelAnswer } from "./label-fixture";

type T$ = Parameters<TestBody>[0];
type Out = { deny?: string; context?: string[] };

// The delegate world (Codex) plus what a typed prompt and an edit need.
function setup(
  on: On,
  store: Record<string, unknown> = {},
  answer = "Use a queue.",
) {
  const labels = { change: CHANGE_LABELS.heavy };
  const notes: (readonly string[] | undefined)[] = [];
  on("session.id", async () => ({ value: "s1" }));
  on("ui.log", async () => ({ value: undefined }));
  on("ui.invalidate", async () => ({ value: undefined }));
  on("clock.after", async () => ({ value: undefined }));
  on("classic.Stop", async () => ({ value: {} }));
  on("model.classify", async () => ({ value: LABELS.routine }));
  on("model.complete", async (_$, e) => labelAnswer(e.prompt, labels));
  on("prompt.submit", async (_$, e) => {
    notes.push(e.context);
    return { text: e.text };
  });
  on("tool.call", { tool: ["Edit", "Write", "NotebookEdit"] }, async () => ({
    result: { type: "update" },
  }));
  const w = world(on, {
    store: { mode: "off", plan: "pro", ...store }, // on Pro GPT plans; Max: own-plan.test.ts
    events: [
      JSON.stringify({
        type: "item.completed",
        item: { type: "agent_message", text: answer },
      }),
    ],
  });
  return { w, labels, notes };
}
const ask = ($: T$, text: string) =>
  $.prompt.submit({ text, origin: { kind: "composer" } } as never);
const write = async ($: T$, path: string) =>
  (await $.tool.call({
    tool: "Write",
    file_path: path,
    content: "x",
  } as never)) as Out;
const gate = async ($: T$, args: string) =>
  String(
    (
      (await $.command.run({ command: "plangate", args } as never)) as {
        text?: string;
      }
    ).text,
  );
const task = (w: { store: Record<string, unknown> }) =>
  (w.store.flowTasks as Record<string, Task>).s1;

test("a heavy request holds source edits and writing delegates until a blind plan ran", async ($, on) => {
  const { w, notes } = setup(on);
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(String(notes.at(-1))).toContain("waits for a blind second plan");
  expect((await write($, "/p/app/src/billing.ts")).deny).toContain(
    "kit plan gate",
  );
  expect((await write($, "/p/app/docs/billing.md")).deny).toBeUndefined();
  expect(
    await delegate($, { role: "build", brief: "Write src/billing.ts." }),
  ).toContain("Not started: kit plan gate");
  const plan = await delegate($, {
    role: "plan",
    brief: "Billing endpoint: goal and constraints.",
  });
  expect(plan).toContain("--- final message ---");
  expect(task(w).plan?.done).toBe("gpt");
  expect((await write($, "/p/app/src/billing.ts")).deny).toBeUndefined();
});

test("the user's waiver lets the edit through; a medium request is never held", async ($, on) => {
  const { labels } = setup(on);
  await ask($, "Add a billing endpoint, skip second opinion");
  expect((await write($, "/p/app/src/billing.ts")).deny).toBeUndefined();
  labels.change = CHANGE_LABELS.medium;
  await ask($, "Now rename the retry option in two modules");
  expect((await write($, "/p/app/src/retry.ts")).deny).toBeUndefined();
});

test("no family to ask counts as asked: GPT off", async ($, on) => {
  const { w } = setup(on, { gpt: false });
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(
    await delegate($, { role: "plan", brief: "Billing endpoint." }),
  ).toContain("Not delegated");
  expect(task(w).plan?.done).toBe("none");
  expect((await write($, "/p/app/src/billing.ts")).deny).toBeUndefined();
});

test("a plan run before the request counts; observe logs once and holds nothing; off holds nothing", async ($, on) => {
  const { w } = setup(on);
  await delegate($, { role: "plan", brief: "Billing endpoint." });
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(task(w).plan?.done).toBe("gpt");
  expect((await write($, "/p/app/src/a.ts")).deny).toBeUndefined();
  // a new design request after that edit wants its own plan
  await ask($, "Also add a subscriptions module with its own storage");
  expect(await gate($, "observe")).toContain("kit plan gate: observe");
  expect((await write($, "/p/app/src/b.ts")).deny).toBeUndefined();
  expect((await write($, "/p/app/src/c.ts")).deny).toBeUndefined();
  const seen = (w.store.flowLog as { event: string }[]).filter(
    (e) => e.event === "plan-observe",
  );
  expect(seen.length).toBe(1);
  expect(await gate($, "status")).toContain("would have held 1 request");
  expect(await gate($, "off")).toContain("kit plan gate: off");
  expect((await write($, "/p/app/src/d.ts")).deny).toBeUndefined();
  expect(await gate($, "on")).toContain("kit plan gate: on");
  expect((await write($, "/p/app/src/e.ts")).deny).toContain("kit plan gate");
});

test("a heavy request that answers the chat's question, after code changed, wants a new plan", async ($, on) => {
  const { w } = setup(on);
  await ask($, "Add a billing endpoint, skip second opinion");
  expect((await write($, "/p/app/src/billing.ts")).deny).toBeUndefined();
  await $.classic.Stop({
    last_assistant_message: "Shall I add refunds too?",
    background_tasks: [],
    stop_hook_active: false,
  } as never);
  await ask($, "Yes, and move all payments onto a new ledger service with its own storage");
  expect(task(w).plan?.waived).toBeUndefined();
  expect((await write($, "/p/app/src/ledger.ts")).deny).toContain("kit plan gate");
  // a short reply keeps the want as it is
  await ask($, "ja");
  expect((await write($, "/p/app/src/ledger.ts")).deny).toContain("kit plan gate");
});

test("every writer waits: a subagent's Write, NotebookEdit and run_task", async ($, on) => {
  setup(on);
  await ask($, "Add a billing endpoint with invoices and refunds");
  const sub = (await $.tool.call({
    tool: "Write",
    file_path: "/p/app/src/billing.ts",
    content: "x",
    agentId: "a1",
  } as never)) as Out;
  expect(sub.deny).toContain("kit plan gate");
  const nb = (await $.tool.call({
    tool: "NotebookEdit",
    notebook_path: "/p/app/notebooks/billing.ipynb",
    new_source: "x",
  } as never)) as Out;
  expect(nb.deny).toContain("kit plan gate");
  const ran = (await $.tool.call({
    tool: "mcp__kit__run_task",
    family: "terra",
    brief: "Write src/billing.ts.",
    checks: [["npm", "test"]],
  } as never)) as { result?: unknown };
  expect(String(ran.result)).toContain("kit plan gate");
});

test("naming provider gpt pins nothing: with GPT off it counts as nobody to ask, like no provider", async ($, on) => {
  const { w } = setup(on, { gpt: false });
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(
    await delegate($, { role: "plan", provider: "gpt", brief: "Billing endpoint." }),
  ).toContain("Not delegated");
  expect(task(w).plan?.done).toBe("none");
});

test("a call for a provider kit no longer has is refused: no brief goes out, no plan counts", async ($, on) => {
  const { w } = setup(on);
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(
    await delegate($, { role: "plan", provider: "gemini", brief: "Billing endpoint." }),
  ).toContain("Not run: provider gemini is not supported");
  expect(w.spawned.length).toBe(0);
  expect(task(w).plan?.done).toBeUndefined();
});

test("observe mode sends no plan note: it measures what the chat does unasked", async ($, on) => {
  const { notes } = setup(on);
  expect(await gate($, "observe")).toContain("observe");
  await ask($, "Add a billing endpoint with invoices and refunds");
  expect(String(notes.at(-1))).not.toContain("kit plan gate");
});

test("a notebook edit after a plan makes the next heavy request want its own", async ($, on) => {
  const { w } = setup(on);
  await ask($, "Add a billing endpoint with invoices and refunds");
  await delegate($, { role: "plan", brief: "Billing endpoint." });
  const nb = (await $.tool.call({
    tool: "NotebookEdit",
    notebook_path: "/p/app/notebooks/billing.ipynb",
    new_source: "x",
  } as never)) as Out;
  expect(nb.deny).toBeUndefined();
  await ask($, "Also add a subscriptions module with its own storage");
  expect(task(w).plan?.done).toBeUndefined();
  expect((await write($, "/p/app/src/subscriptions.ts")).deny).toContain(
    "kit plan gate",
  );
});
