import { expect, test } from "claude-code/testing";

import { bash, stop, world, write } from "./flow-fixture";
import { LABELS } from "./model-policy";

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

// The prompts here go through flow (prompt.submit), which counts changes from the last one.
for (const [name, checked, open, race] of [
  ["is judged once the work goes on", false, [], ""],
  ["and leaves subagents running is judged too", false, [{ id: "a1" }], ""],
  ["and was checked before the cut needs no more", true, [], ""],
  ["is judged when the question comes before the turn ends", false, [], "cut"],
  ["is judged when the question comes while git is read", false, [], "git"],
  ["is judged when the question comes while another Stop hook runs", false, [], "hook"],
] as const)
  test(`a shell change with no task open that the pause cut ${name}`, async ($, on) => {
    const git: NonNullable<Parameters<typeof world>[2]> = { index: "aaa", work: "aaa" };
    const w = world(on, { mode: "off" }, git);
    on("session.surfaces", async () => ({ value: ["desktop"] }) as never);
    on("session.measure", async (_$, e) => ({ changed: e.changed }));
    on("session.model", async () => ({ value: "claude-haiku-5-5" }));
    on("session.turns", async () => ({ value: 5 }));
    on("model.classify", async () => ({ value: LABELS.question }));
    on("ui.toast", async () => ({ value: undefined }));
    on("clock.every", () => new Promise<never>(() => {}));
    on("turn.start", async (_$, e) => ({ turnId: e.turnId }));
    on("turn.complete", async () => ({ text: "" }));
    on("prompt.submit", async (_$, e) => ({ text: e.text }) as never);
    const submit = async (text: string) => {
      w.later(1000);
      await $.prompt.submit({ text, origin: { kind: "composer" } } as never);
    };
    const typed = async (text: string, turnId: string) => {
      await submit(text);
      await $.turn.start({ text, turnId } as never);
    };
    const end = (turnId: string) =>
      $.turn.complete({ turnId, reason: "answer", answer: "" } as never);

    await typed("what is in the generated file?", "t1");
    await end("t1");
    await $.turn.start({ text: "a background task ended", turnId: "t2" } as never);
    git.work = "bbb";
    w.later(1000);
    if (checked) await bash($, "npm test");
    await $.session.measure(measure(97));
    const run = $.turn.step({
      turnId: "t2", index: 1, model: "claude-haiku-5-5",
    } as never);
    let at = await run.next();
    while (!at.done) at = await run.next();
    let release = () => {};
    const until = race ? new Promise<void>((go) => (release = go)) : undefined;
    const reading = new Promise<void>((entered) => {
      if (race === "git" && until)
        git.hold = { entered, until, at: (sub) => sub === "ls-files" };
      else if (race === "hook")
        w.other.slowStop = async () => {
          entered();
          await until;
        };
      else entered();
    });
    if (race === "cut") await submit("how far is it?");
    const ending = $.classic.Stop({
      stop_hook_active: false,
      last_assistant_message: (at.value as { answer: string }).answer,
      background_tasks: open,
    } as never) as Promise<{ block?: string }>;
    await reading;
    if (race === "git" || race === "hook") await typed("how far is it?", "t3");
    release();
    expect((await ending).block).toBe(undefined);
    const seen = (w.store.flowLog as { reason?: string }[]).filter(
      (l) => l.reason === "changes git saw",
    );
    expect(seen.length).toBe(1);
    if (!race) {
      await end("t2");
      await typed("how far is it?", "t3");
    } else if (race === "cut")
      await $.turn.start({ text: "how far is it?", turnId: "t3" } as never);
    expect((await stop($, "Halfway.")).block).toBe(undefined);
    await end("t3");

    await $.command.run({ command: "limit", args: "resume" } as never);
    await $.turn.start({ text: "continue", turnId: "t4" } as never);
    const { block } = await stop($);
    if (checked) expect(block).toBe(undefined);
    else expect(block ?? "").toContain("kit flow");
  });
