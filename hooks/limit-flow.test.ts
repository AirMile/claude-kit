import { expect, test } from "claude-code/testing";

import { stop, world, write } from "./flow-fixture";

// The plan-limit pause (limit-guard.ts) meets flow: a turn it cut is not done, so its end is no
// moment to judge, and flow's hold is still there when the work really ends.
const RESET = "2026-10-27T14:00:00Z";
const measure = (percentUsed: number) =>
  ({
    context: { percent: 10, tokens: 20_000 },
    rateLimits: [{ kind: "five_hour", percentUsed, resetsAt: RESET }],
    changed: ["rateLimits"],
  }) as never;

test("a turn the pause cut ends without flow's hold; the next one gets it", async ($, on) => {
  world(on);
  on("session.surfaces", async () => ({ value: ["desktop"] }) as never);
  on("session.measure", async (_$, e) => ({ changed: e.changed }));
  on("ui.toast", async () => ({ value: undefined }));
  on("turn.start", async (_$, e) => ({ turnId: e.turnId }));
  const start = (turnId: string) => $.turn.start({ text: "", turnId } as never);

  await start("t1");
  await write($, "/p/app/src/a.ts");
  await $.session.measure(measure(97));
  let answer = "";
  const run = $.turn.step({
    turnId: "t1", index: 1, model: "claude-haiku-5-5",
  } as never);
  for (let at = await run.next(); ; at = await run.next())
    if (at.done) {
      answer = (at.value as { answer: string }).answer;
      break;
    }
  expect(answer).toContain("paused for the plan limit until");
  expect((await stop($, answer)).block).toBe(undefined);

  await $.command.run({ command: "limit", args: "resume" } as never); // the pause is over
  await start("t2");
  expect((await stop($)).block ?? "").toContain("kit flow");
});

test("a verifier the pause cut gave no verdict; the one it gives later counts", async ($, on) => {
  const w = world(on, { mode: "off" });
  on("session.surfaces", async () => ({ value: ["desktop"] }) as never);
  on("session.measure", async (_$, e) => ({ changed: e.changed }));
  on("ui.toast", async () => ({ value: undefined }));
  on("agent.spawn", async () => ({ model: "sonnet", agentId: "v" }));
  on("turn.start", async (_$, e) => ({ turnId: e.turnId }));
  on("turn.complete", async () => ({ text: "" }));
  const verdict = () =>
    (w.store.flowTasks as { s1: { verifier?: string } }).s1.verifier;
  const answers = (answer: string) =>
    $.turn.complete({ turnId: "v1", agentId: "v", answer, reason: "answer" } as never);

  await $.turn.start({ text: "", turnId: "t1" } as never);
  await write($, "/p/app/src/a.ts");
  await $.agent.spawn({
    subagentType: "kit:verifier", prompt: "Verify", provider: { plugin: "kit" },
  } as never);
  await $.session.measure(measure(97));
  const run = $.turn.step({
    turnId: "v1", index: 1, model: "claude-haiku-5-5", agentId: "v",
  } as never);
  let at = await run.next();
  while (!at.done) at = await run.next();
  const { answer } = at.value as { answer: string };
  expect(answer).toContain("paused for the plan limit until");
  await answers(answer);
  expect(verdict()).toBe(undefined);
  await answers("suite: fail");
  expect(verdict()).toBe("fail");
});

test("a question typed during the pause ends without a hold for the cut work", async ($, on) => {
  world(on);
  on("session.surfaces", async () => ({ value: ["desktop"] }) as never);
  on("session.measure", async (_$, e) => ({ changed: e.changed }));
  on("ui.toast", async () => ({ value: undefined }));
  on("turn.start", async (_$, e) => ({ turnId: e.turnId }));
  on("turn.complete", async () => ({ text: "" }));
  await $.turn.start({ text: "", turnId: "t1" } as never);
  await write($, "/p/app/src/a.ts");
  await $.session.measure(measure(97));
  const run = $.turn.step({
    turnId: "t1", index: 1, model: "claude-haiku-5-5",
  } as never);
  let at = await run.next();
  while (!at.done) at = await run.next();
  await stop($, (at.value as { answer: string }).answer);
  await $.turn.complete({ turnId: "t1", reason: "answer", answer: "" } as never);

  await $.turn.start({ text: "how far is it?", turnId: "t2" } as never);
  expect((await stop($, "Halfway.")).block).toBe(undefined);
});

test("code changed by a turn typed during the pause is judged as ever", async ($, on) => {
  const w = world(on);
  on("session.surfaces", async () => ({ value: ["desktop"] }) as never);
  on("session.measure", async (_$, e) => ({ changed: e.changed }));
  on("ui.toast", async () => ({ value: undefined }));
  on("turn.start", async (_$, e) => ({ turnId: e.turnId }));
  await $.turn.start({ text: "", turnId: "t1" } as never);
  await $.session.measure(measure(97));
  const run = $.turn.step({
    turnId: "t1", index: 1, model: "claude-haiku-5-5",
  } as never);
  let at = await run.next();
  while (!at.done) at = await run.next();
  await stop($, (at.value as { answer: string }).answer);

  await $.turn.start({ text: "fix the typo in a.ts", turnId: "t2" } as never);
  w.later(1000);
  await write($, "/p/app/src/a.ts");
  expect((await stop($)).block ?? "").toContain("kit flow");
});

test("a shell change by a turn typed during the pause is judged too", async ($, on) => {
  const git = { index: "aaa", work: "aaa" };
  world(on, {}, git);
  on("session.surfaces", async () => ({ value: ["desktop"] }) as never);
  on("session.measure", async (_$, e) => ({ changed: e.changed }));
  on("ui.toast", async () => ({ value: undefined }));
  on("turn.start", async (_$, e) => ({ turnId: e.turnId }));
  await $.turn.start({ text: "", turnId: "t0" } as never);
  await stop($); // the print the next turns' changes count from
  await $.turn.start({ text: "", turnId: "t1" } as never);
  await $.session.measure(measure(97));
  const run = $.turn.step({
    turnId: "t1", index: 1, model: "claude-haiku-5-5",
  } as never);
  let at = await run.next();
  while (!at.done) at = await run.next();
  await stop($, (at.value as { answer: string }).answer);

  await $.turn.start({ text: "fix the typo in a.ts", turnId: "t2" } as never);
  git.work = "bbb";
  expect((await stop($)).block ?? "").toContain("kit flow");
});

test("on On, a turn that ends as the pause starts is held, cut and resumed at the reset", async ($, on) => {
  world(on);
  const sent: string[] = [];
  on("session.surfaces", async () => ({ value: ["desktop"] }) as never);
  on("session.measure", async (_$, e) => ({ changed: e.changed }));
  on("ui.toast", async () => ({ value: undefined }));
  on("turn.start", async (_$, e) => ({ turnId: e.turnId }));
  on("prompt.submit", async (_$, e) => {
    sent.push(e.text);
    return { text: e.text } as never;
  });
  await $.command.run({ command: "limit", args: "on" } as never);
  await $.turn.start({ text: "", turnId: "t1" } as never);
  await write($, "/p/app/src/a.ts");
  await $.session.measure(measure(97));
  expect((await stop($)).block ?? "").toContain("kit flow");
  const run = $.turn.step({
    turnId: "t1", index: 2, model: "claude-haiku-5-5",
  } as never);
  let at = await run.next();
  while (!at.done) at = await run.next();
  expect((await stop($, (at.value as { answer: string }).answer)).block).toBe(undefined);
  await $.command.run({ command: "limit", args: "resume" } as never);
  for (let i = 0; i < 20 && !sent.length; i += 1) await Promise.resolve();
  expect(sent.length).toBe(1);
});
