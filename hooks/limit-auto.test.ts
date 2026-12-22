import { expect, test, type TestBody } from "claude-code/testing";
import { measure, resume, typed, world } from "./limit-queue-fixture";

// Limit on Auto, how every chat starts: work that runs on near the plan limit waits for the
// reset, what the person types goes through. kit's own mod is loaded around the test.
type $ = Parameters<TestBody>[0];

const RESET = Date.parse("2026-10-16T14:00:00Z");
const RESUME =
  "kit: the plan limit has reset. Continue where you stopped before the pause.";

// One model request; the answer is kit's own when the pause cut it.
async function step($: $, turnId: string, agentId?: string) {
  const run = $.turn.step({
    turnId, index: 0, model: "claude-haiku-5-5", ...(agentId ? { agentId } : {}),
  } as never);
  let at = await run.next();
  while (!at.done) at = await run.next();
  return (at.value as { answer: string }).answer;
}
const start = ($: $, turnId: string, text = "") =>
  $.turn.start({ text, turnId } as never);
const end = ($: $, turnId: string) =>
  $.turn.complete({ turnId, reason: "answer", answer: "" } as never);
const note = (text: string, turnId?: string) =>
  ({ text, origin: { kind: "task-notification" }, wait: false, ...(turnId ? { turnId } : {}) }) as never;
const status = async ($: $) =>
  (await $.command.run({ command: "limit", args: "" } as never)).text ?? "";

// The person starts a turn: the prompt enters, then its turn starts.
async function ask($: $, turnId: string, text = "next step") {
  const r = await $.prompt.submit(typed(text));
  await start($, turnId, text);
  return r.drop;
}

// A turn the person started well under the limit, then the limit nears while it runs.
async function running($: $, turnId = "work") {
  await $.session.measure(measure(50));
  await ask($, turnId, "build it");
  await $.session.measure(measure(60));
  expect(await step($, turnId)).toBe("ok");
  await $.session.measure(measure(97));
}

test("a new chat is on Auto: work that runs on near the limit waits, and goes on after the reset", async ($, on) => {
  const w = world(on, null);
  await running($);
  expect(w.toasts).toEqual([]); // nothing asked for a request yet
  expect(await step($, "work")).toContain("paused for the plan limit until");
  expect(w.asks).toEqual(["work"]);
  expect(w.toasts.length).toBe(1);
  expect(w.toasts[0]).toContain("What you type still goes through");
  expect(await status($)).toContain("work paused until");
  w.state.now = RESET + 60_000;
  w.state.reset();
  await w.sentCount(2);
  expect(w.entered.at(-1)?.text).toBe(RESUME);
  expect(await status($)).not.toContain("paused until");
});

test("an idle chat near the limit shows no pause", async ($, on) => {
  const w = world(on, null);
  await $.session.measure(measure(97));
  expect(w.toasts).toEqual([]);
  expect(await status($)).not.toContain("paused until");
});

test("what the person types near the limit goes through, its subagents too", async ($, on) => {
  const w = world(on, null);
  await $.session.measure(measure(97));
  expect(await ask($, "mine")).toBe(undefined);
  expect(await step($, "mine")).toBe("ok");
  await $.agent.spawn({ prompt: "look", subagentType: "general-purpose", name: "a1" } as never);
  expect(await step($, "a1-run", "a1")).toBe("ok");
  await $.agent.spawn({
    prompt: "deeper", subagentType: "general-purpose", name: "a2", parentAgentId: "a1",
  } as never);
  expect(await step($, "a2-run", "a2")).toBe("ok");
  expect(w.toasts).toEqual([]);
});

test("in a pause the person goes on; the cut work still resumes, and is told so", async ($, on) => {
  const w = world(on, null);
  await running($);
  await step($, "work");
  await end($, "work");
  expect(await ask($, "mine", "how far is it?")).toBe(undefined);
  expect(await step($, "mine")).toBe("ok");
  await end($, "mine");
  expect(await status($)).toContain("work paused until");
  w.state.now = RESET + 60_000;
  const before = w.entered.length;
  w.state.reset();
  await w.sentCount(before + 1);
  expect(w.entered.at(-1)?.text).toContain(RESUME);
  expect(w.entered.at(-1)?.text).toContain("The user has written since");
});

test("a background task's report near the limit is cut, not dropped, and kept for the reset", async ($, on) => {
  const w = world(on, null);
  await $.session.measure(measure(97));
  await ask($, "mine");
  await end($, "mine");
  const r = await $.prompt.submit(note("task done"));
  expect(r.drop).toBe(undefined);
  await start($, "report", "task done");
  expect(await step($, "report")).toContain("paused for the plan limit until");
  expect(w.asks).toEqual([]);
});

test("a subagent of the earlier work is cut while the person's own turn goes on", async ($, on) => {
  world(on, null);
  await $.session.measure(measure(50));
  await ask($, "work", "build it");
  await $.agent.spawn({ prompt: "look", subagentType: "general-purpose", name: "old" } as never);
  await $.session.measure(measure(60));
  await end($, "work");
  await $.session.measure(measure(97));
  await ask($, "mine");
  expect(await step($, "old-run", "old")).toContain("paused for the plan limit until");
  expect(await step($, "mine")).toBe("ok");
});

// Other chats use the plan too: this chat's last reading can be hours old.
test("a prompt typed on an old reading goes through when the first new one is over", async ($, on) => {
  const w = world(on, null);
  await $.session.measure(measure(40));
  await ask($, "mine");
  expect(await step($, "mine")).toBe("ok");
  await $.session.measure(measure(97));
  expect(await step($, "mine")).toBe("ok");
  expect(w.toasts).toEqual([]);
});

test("a prompt typed over running work goes through: inside that turn, or queued behind it", async ($, on) => {
  world(on, null);
  await running($);
  await $.prompt.submit({ ...typed("one more thing"), turnId: "work" } as never);
  expect(await step($, "work")).toBe("ok");
  await end($, "work");
  await start($, "queued", "one more thing");
  expect(await step($, "queued")).toBe("ok");
  await end($, "queued");
  await start($, "goes-on"); // a turn nobody typed for
  expect(await step($, "goes-on")).toContain("paused for the plan limit until");
});

test("a prompt queued before the limit neared starts its own turn", async ($, on) => {
  world(on, null);
  await $.session.measure(measure(50));
  await ask($, "work", "build it");
  await $.session.measure(measure(60));
  await $.prompt.submit({ ...typed("and then this"), turnId: "work", wait: true } as never);
  await $.session.measure(measure(97));
  expect(await step($, "work")).toContain("paused for the plan limit until");
  await end($, "work");
  await start($, "queued", "and then this");
  expect(await step($, "queued")).toBe("ok");
});

// A report of a background task can start its turn before the one just typed for.
test("another prompt's turn does not take the typed one's place", async ($, on) => {
  world(on, null);
  await $.session.measure(measure(97));
  await $.prompt.submit(typed("next step"));
  await $.prompt.submit(note("task done"));
  await start($, "report", "task done");
  expect(await step($, "report")).toContain("paused for the plan limit until");
  await end($, "report");
  await start($, "mine", "next step");
  expect(await step($, "mine")).toBe("ok");
});

// The host starts a command's turn with its name in tags, not with what was typed.
const COMMAND =
  "<command-message>kit:commit</command-message>\n<command-name>/kit:commit</command-name>";
test("a command typed over running work gets its own turn, also behind another one", async ($, on) => {
  world(on, null);
  await running($);
  await $.prompt.submit({
    ...typed("/kit:commit"), command: { name: "kit:commit", args: "" }, turnId: "work",
  } as never);
  expect(await step($, "work")).toContain("paused for the plan limit until");
  await end($, "work");
  await $.prompt.submit(note("task done"));
  await start($, "report", "task done");
  expect(await step($, "report")).toContain("paused for the plan limit until");
  await end($, "report");
  await start($, "command", COMMAND);
  expect(await step($, "command")).toBe("ok");
});

test("a typed prompt another plugin rewrote still goes through", async ($, on) => {
  world(on, null);
  await $.session.measure(measure(97));
  await $.prompt.submit(typed("next step"));
  await start($, "mine", "the next step, please");
  expect(await step($, "mine")).toBe("ok");
});

test("typed over running work on an old reading: the first new one decides", async ($, on) => {
  world(on, null);
  await $.session.measure(measure(50));
  await ask($, "work", "build it");
  await $.session.measure(measure(60));
  await $.agent.spawn({ prompt: "look", subagentType: "general-purpose", name: "old" } as never);
  await $.prompt.submit({ ...typed("one more thing"), turnId: "work" } as never);
  await $.session.measure(measure(97));
  expect(await step($, "work")).toBe("ok");
  expect(await step($, "old-run", "old")).toContain("paused for the plan limit until");
});

test("a subagent of a typed turn that ended before any reading goes through", async ($, on) => {
  world(on, null);
  await $.session.measure(measure(40));
  await ask($, "mine");
  await $.agent.spawn({ prompt: "look", subagentType: "general-purpose", name: "a1" } as never);
  await end($, "mine");
  await $.session.measure(measure(97));
  expect(await step($, "a1-run", "a1")).toBe("ok");
});

test("a fork of earlier work is cut near the limit, also once its turn ended", async ($, on) => {
  world(on, null);
  await $.session.measure(measure(50));
  await ask($, "work", "build it");
  await $.session.measure(measure(60));
  expect(await step($, "f", "fork")).toBe("ok");
  await end($, "work");
  await $.session.measure(measure(97));
  expect(await step($, "f", "fork")).toContain("paused for the plan limit until");
});

// The first agent of a workflow starts in the turn that started it, the others when its script
// gets there.
test("a workflow's later agents follow the turn that started it", async ($, on) => {
  world(on, null);
  const agent = (name: string, runId: string) =>
    $.agent.spawn({
      prompt: "look", subagentType: "general-purpose", name, workflow: { runId },
    } as never);
  await $.session.measure(measure(50));
  await ask($, "work", "build it");
  await $.session.measure(measure(60));
  await agent("old-1", "wf_old");
  await end($, "work");
  await $.session.measure(measure(97));
  await ask($, "mine");
  await agent("new-1", "wf_new");
  await agent("old-2", "wf_old");
  expect(await step($, "o2", "old-2")).toContain("paused for the plan limit until");
  await end($, "mine");
  await agent("new-2", "wf_new");
  expect(await step($, "n2", "new-2")).toBe("ok");
});

// A window later it is work that was running already.
const LATER = "2026-10-16T19:00:00Z";
const later = (percentUsed: number) =>
  ({ ...(measure() as object),
    rateLimits: [{ kind: "five_hour", percentUsed, resetsAt: LATER }] }) as never;
test("what the person started near the limit waits near the next one", async ($, on) => {
  const w = world(on, null);
  await $.session.measure(measure(97));
  await ask($, "mine");
  await $.agent.spawn({ prompt: "look", subagentType: "general-purpose", name: "a1" } as never);
  expect(await step($, "mine")).toBe("ok");
  w.state.now = RESET + 60_000;
  await $.session.measure(later(2));
  expect(await step($, "mine")).toBe("ok");
  await $.session.measure(later(97));
  expect(await step($, "mine")).toContain("paused for the plan limit until");
  expect(await step($, "a1-run", "a1")).toContain("paused for the plan limit until");
});

test("typed in the minute between the reset and the resume: it runs, and waits near the next limit", async ($, on) => {
  const w = world(on, null);
  await running($);
  await step($, "work");
  await end($, "work");
  w.state.now = RESET + 1_000; // the pause itself ends a minute after the reset
  await ask($, "mine");
  expect(await step($, "mine")).toBe("ok");
  w.state.now = RESET + 60_000;
  w.state.reset();
  await w.sentCount(3);
  await $.session.measure(later(2));
  await $.session.measure(later(97));
  expect(await step($, "mine")).toContain("paused for the plan limit until");
});

test("two typed prompts that start one turn leave no free turn behind", async ($, on) => {
  world(on, null);
  await $.session.measure(measure(97));
  await $.prompt.submit(typed("first"));
  await $.prompt.submit(typed("second"));
  await start($, "both", "first\nsecond");
  expect(await step($, "both")).toBe("ok");
  await end($, "both");
  await start($, "goes-on");
  expect(await step($, "goes-on")).toContain("paused for the plan limit until");
});

test("a line typed over an earlier turn does not make a report that holds it the person's", async ($, on) => {
  world(on, null);
  await running($);
  await $.prompt.submit({ ...typed("check the deploy"), turnId: "work" } as never);
  await end($, "work");
  const report = "Scheduled:\ncheck the deploy";
  await $.prompt.submit(note(report));
  await start($, "report", report);
  expect(await step($, "report")).toContain("paused for the plan limit until");
});

// The typed command runs on while a fork of earlier work is cut: that cut is not the command's.
test("an old fork cut during a typed command: the work resumes, the command runs once", async ($, on) => {
  const w = world(on, null);
  await $.session.measure(measure(50));
  await ask($, "work", "build it");
  await $.session.measure(measure(60));
  expect(await step($, "f", "skill-fork")).toBe("ok");
  await end($, "work");
  await $.session.measure(measure(97));
  w.state.during = async () => {
    expect(await step($, "m", "my-fork")).toBe("ok");
    expect(await step($, "f", "skill-fork")).toContain("paused for the plan limit until");
  };
  await $.command.run({
    command: "code-review", args: "", origin: { kind: "composer" },
  } as never);
  w.state.during = undefined;
  expect(w.toasts.some((t) => t.includes("cut /code-review"))).toBe(false);
  expect(await status($)).not.toContain("queued");
  w.state.now = RESET + 60_000;
  w.state.reset();
  await w.sentCount(2);
  expect(w.entered.at(-1)?.text).toContain(RESUME);
  expect(w.commands.length).toBe(1);
});

// The engine's own forks (memory) carry ids no spawn announced.
test("the engine's own request in an idle chat goes through and starts no pause", async ($, on) => {
  const w = world(on, null);
  await $.session.measure(measure(97));
  expect(await step($, "m", "memory")).toBe("ok");
  expect(w.toasts).toEqual([]);
});

test("a prompt another hook dropped leaves no free turn behind", async ($, on) => {
  const w = world(on, null);
  await $.session.measure(measure(97));
  w.state.drop = true;
  await $.prompt.submit(typed());
  await start($, "goes-on");
  expect(await step($, "goes-on")).toContain("paused for the plan limit until");
});

// A forked command raises no prompt.submit and its loop no agent.spawn.
for (const kind of ["composer", "bridge"])
  test(`a forked command typed near the limit runs (${kind})`, async ($, on) => {
    const w = world(on, null);
    await $.session.measure(measure(97));
    w.state.during = async () => {
      expect(await step($, "f", "fork")).toBe("ok");
    };
    await $.command.run({ command: "code-review", args: "", origin: { kind } } as never);
    expect(w.asks).toEqual(["fork"]);
    await start($, "goes-on"); // a turn nobody typed for: the fork stays the person's
    expect(await step($, "f", "fork")).toBe("ok");
    expect(await step($, "other", "fork-2")).toContain("paused for the plan limit until");
  });

test("Resume now holds until the reset: the work it wakes is not cut again", async ($, on) => {
  const w = world(on, null);
  await running($);
  await step($, "work");
  await end($, "work");
  await $.command.run(resume);
  await w.sentCount(2);
  expect(w.entered.at(-1)?.text).toBe(RESUME);
  await start($, "again", RESUME); // kit's own prompt never reaches its prompt hook
  await $.session.measure(measure(98));
  expect(await step($, "again")).toBe("ok");
  // Chosen again by hand, Auto pauses again.
  await $.command.run({ command: "limit", args: "auto" } as never);
  expect(await step($, "again")).toContain("paused for the plan limit until");
});

test("a run without a screen (claude -p) is never paused by Auto", async ($, on) => {
  const w = world(on, null);
  w.state.surfaces = [];
  await running($);
  expect(await step($, "work")).toBe("ok");
  expect(w.toasts).toEqual([]);
});

test("a chat whose screen went away is still paused", async ($, on) => {
  const w = world(on, null);
  await $.session.measure(measure(50));
  w.state.surfaces = [];
  await running($);
  expect(await step($, "work")).toContain("paused for the plan limit until");
});

test("Off never pauses, On keeps what is typed for the reset", async ($, on) => {
  const w = world(on, { limit: "off", warm: "auto" });
  await running($);
  expect(await step($, "work")).toBe("ok");
  await $.command.run({ command: "limit", args: "on" } as never);
  await $.session.measure(measure(97));
  expect((await $.prompt.submit(typed())).drop ?? "").toContain("this prompt is sent at");
  expect(await step($, "work")).toContain("paused for the plan limit until");
  expect(w.toasts.some((t) => t.includes("Prompts you send now are kept"))).toBe(true);
});

test("after the reset passed, an old reading pauses nothing", async ($, on) => {
  const w = world(on, null);
  await running($);
  w.state.now = RESET + 1;
  expect(await step($, "work")).toBe("ok");
});

test("subagents cut at the same moment start one pause", async ($, on) => {
  const w = world(on, null);
  await running($);
  await Promise.all([step($, "x", "a1"), step($, "y", "a2"), step($, "work")]);
  expect(w.toasts.length).toBe(1);
});
