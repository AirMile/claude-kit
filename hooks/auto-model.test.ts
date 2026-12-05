import { expect, test } from "claude-code/testing";


import { world, band, runText } from "./auto-model-fixture";
import type { LogEntry } from "./flow-log";
import { newTask, type Task } from "./flow-policy";
import { FOOTER } from "./delegate-run";

const TYPED = { kind: "composer" } as const;
const QUESTION =
  "question: explain, look something up, a short question or a one-line change";
const ROUTINE =
  "routine: write or change ordinary code, fix a clear bug, styling";
const HEAVY =
  "heavy: large refactor, a stuck or hard bug, a long multi-step build";
const settle = () => new Promise((r) => setTimeout(r, 20));

test("the first prompt asks to switch when the picked model differs", async ($, on) => {
  const w = world(on, {
    model: "claude-opus-5-5",
    label: QUESTION,
    answer: "Switch to Haiku 5.5",
  });
  await $.prompt.submit({ text: "what does this function do?", origin: TYPED });
  await $.prompt.submit({ text: "and this one?", origin: TYPED });
  expect(w.asked.length).toBe(1); // only the first prompt picks a model
});

// A side session's task and peer messages arrive untyped: the chat already runs, so the first
// prompt the user types later is no session start and gets no model question.
test("no model question on a typed prompt after the chat began untyped", async ($, on) => {
  const w = world(on, {
    model: "claude-opus-5-5",
    label: QUESTION,
    answer: "Switch to Sonnet 5.5",
  });
  await $.prompt.submit({
    text: "Task: add observe mode to the commit gate",
    origin: { kind: "plugin", name: "other" },
  } as never);
  await $.prompt.submit({ text: "Ja, commit", origin: TYPED });
  expect(w.asked.length).toBe(0);
});

test("a hidden untyped notice before the first typed prompt keeps the model question", async ($, on) => {
  const w = world(on, {
    model: "claude-opus-5-5",
    label: QUESTION,
    answer: "Stay on Opus 5.5",
  });
  await $.prompt.submit({
    text: "idle notice",
    origin: { kind: "plugin", name: "other" },
    isMeta: true,
  } as never);
  await $.prompt.submit({ text: "what does this function do?", origin: TYPED });
  expect(w.asked.length).toBe(1);
});

test("no question when the session already runs the picked model", async ($, on) => {
  const w = world(on, { model: "claude-sonnet-5-5", label: ROUTINE });
  await $.prompt.submit({ text: "add a submit button", origin: TYPED });
  expect(w.asked).toEqual([]);
});

test("/mode off stores the choice and leaves prompts alone", async ($, on) => {
  const w = world(on, { model: "claude-opus-5-5", label: QUESTION });
  const ran = await $.command.run({ command: "mode", args: "off" });
  expect(ran.text).toBe("kit profile: Off.");
  expect(w.store.mode).toBe("off");
  await $.prompt.submit({ text: "what does this do?", origin: TYPED });
  expect(w.asked).toEqual([]);
});

test("a new chat after /clear asks again; a resume does not", async ($, on) => {
  const w = world(on, {
    model: "claude-opus-5-5",
    label: QUESTION,
    answer: "Stay on Opus 5.5",
  });
  await $.prompt.submit({ text: "what is this?", origin: TYPED });
  await $.classic.SessionStart({ source: "resume" });
  await $.prompt.submit({ text: "and that?", origin: TYPED });
  expect(w.asked.length).toBe(1);
  await $.classic.SessionStart({ source: "clear" });
  await $.prompt.submit({ text: "what is this file?", origin: TYPED });
  expect(w.asked.length).toBe(2);
});

test("two tiers short asks; a subagent keeps the model and rides along as a note", async ($, on) => {
  const w = world(on, {
    model: "claude-haiku-5-5",
    label: HEAVY,
    turns: 5,
    percent: 10,
    answer: "Ask a Opus 5.5 subagent",
  });
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  await $.prompt.submit({ text: "and the billing layer", origin: TYPED });
  expect(w.asked.length).toBe(1); // the choice holds for the chat
  expect(w.offered[0]).toContain("Switch to Opus 5.5 now");
  expect(w.store.switches).toBeUndefined();
  expect(w.sent.map((s) => s.text)).toEqual([
    "refactor the auth layer",
    "and the billing layer",
  ]);
  for (const s of w.sent) expect(String(s.context)).toContain('model "opus"');
});

test("a full context offers no switch now; staying is not asked again", async ($, on) => {
  const w = world(on, {
    model: "claude-haiku-5-5",
    label: HEAVY,
    turns: 5,
    percent: 60,
    answer: "Stay on Haiku 5.5 at high effort",
  });
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  await $.prompt.submit({ text: "and the billing layer", origin: TYPED });
  expect(w.asked.length).toBe(1);
  expect(w.offered[0]).not.toContain("now");
  expect(w.sent.length).toBe(2);
});

test("clear, then switch: the prompt is held, the chat cleared, and sent again", async ($, on) => {
  const w = world(on, {
    model: "claude-haiku-5-5",
    label: HEAVY,
    turns: 5,
    percent: 60,
    answer: "Clear, then Opus 5.5",
  });
  const r = await $.prompt.submit({
    text: "refactor the auth layer",
    origin: TYPED,
  });
  expect(String((r as { drop?: string }).drop)).toContain("clearing");
  await settle();
  expect(w.cleared).toEqual(["clear"]);
  expect(w.sent.map((s) => s.text)).toEqual(["refactor the auth layer"]);
  expect(w.store.switches).toEqual({
    s1: { chosen: "claude-opus-5-5", base: "claude-haiku-5-5" },
  });
});

test("one tier short runs without a question", async ($, on) => {
  const w = world(on, { model: "claude-haiku-5-5", label: ROUTINE, turns: 5 });
  await $.prompt.submit({ text: "add a submit button", origin: TYPED });
  expect(w.asked).toEqual([]);
});

test("a stored switch survives a reload: no question on the stronger model", async ($, on) => {
  const w = world(on, {
    model: "claude-haiku-5-5",
    label: HEAVY,
    turns: 5,
    percent: 60,
    store: {
      switches: { s1: { chosen: "claude-opus-5-5", base: "claude-haiku-5-5" } },
    },
  });
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  expect(w.asked).toEqual([]);
});

// The menu marks the active choice as its primary button.
const marked = async (ui: Awaited<ReturnType<typeof band>>, key: string) =>
  ((await ui.find({ key })) as { props?: { variant?: string } } | undefined)
    ?.props?.variant === "primary";
const shownAs = async (ui: Awaited<ReturnType<typeof band>>, key: string) =>
  ((await ui.find({ key })) as { props?: { display?: string } } | undefined)
    ?.props?.display;

test("a press on the profile mark opens its menu and keeps the profile", async ($, on) => {
  const w = world(on, { model: "claude-haiku-5-5", label: QUESTION, drawn: true });
  const ui = await band($, on);
  expect(await shownAs(ui, "kit-menu-profile")).toBe("none");
  await ui.press({ key: "kit-profile" });
  expect(await shownAs(ui, "kit-menu-profile")).toBe("flex");
  expect(w.store.mode).toBeUndefined();
  expect((await ui.find({ key: "kit-profile" }))?.text).toBe("◑");
  await ui.press({ key: "kit-menu-close" });
  expect(await shownAs(ui, "kit-menu-profile")).toBe("none");
});

test("with the profile off the menu locks an effort, and Default unlocks it", async ($, on) => {
  const w = world(on, {
    model: "claude-haiku-5-5",
    label: QUESTION,
    drawn: true,
    store: { mode: "off" },
  });
  const ui = await band($, on);
  expect(await runText(ui)).toBe("Haiku 5.5");
  expect(await marked(ui, "kit-effort-default")).toBe(true);
  await ui.press({ key: "kit-effort-medium" });
  expect(w.store.effortLock).toBe("medium");
  expect(await runText(ui)).toBe("▄ Haiku 5.5");
  expect(await marked(ui, "kit-effort-medium")).toBe(true);
  expect(await marked(ui, "kit-effort-default")).toBe(false);
  await ui.press({ key: "kit-effort-default" });
  expect(w.store.effortLock).toBe(undefined);
  expect(await runText(ui)).toBe("Haiku 5.5");
});

test("the effort row shows only with the profile off, and a picked effort is kept", async ($, on) => {
  const w = world(on, { model: "claude-haiku-5-5", label: QUESTION, drawn: true });
  const ui = await band($, on);
  const row = () => ui.find({ key: "kit-row-Effort" });
  const note = { type: "Text", text: "Picking an effort turns the profile off" };
  expect(await marked(ui, "kit-mode-balanced")).toBe(true);
  expect(await row()).toBeFalsy();
  expect(await ui.find({ key: "kit-effort-high" })).toBeFalsy();
  expect(await ui.find(note)).toBeFalsy();
  await ui.press({ key: "kit-profile" });
  await ui.press({ key: "kit-mode-off" });
  expect(w.store.mode).toBe("off");
  expect(await row()).toBeDefined();
  // A pinned menu stays open on Off, so an effort can be picked right away.
  expect(await shownAs(ui, "kit-menu-profile")).toBe("flex");
  await ui.press({ key: "kit-effort-high" });
  expect(w.store.effortLock).toBe("high");
  expect(await shownAs(ui, "kit-menu-profile")).toBe("none");
  await ui.press({ key: "kit-mode-quality" });
  expect(w.store.mode).toBe("quality");
  expect((await ui.find({ key: "kit-profile" }))?.text).toBe("●");
  expect(await row()).toBeFalsy();
  await ui.press({ key: "kit-mode-off" });
  expect(await marked(ui, "kit-effort-high")).toBe(true);
});

test("a thin reply keeps the effort of the work it continues", async ($, on) => {
  world(on, {
    model: "claude-opus-5-5",
    label: HEAVY,
    labels: [HEAVY, QUESTION, QUESTION],
    turns: 5,
    drawn: true,
  });
  const ui = await band($, on);
  const shown = async () => (await runText(ui))?.split(" ").at(0);
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  expect(await shown()).toBe("▇");
  await $.prompt.submit({ text: "ja", origin: TYPED });
  expect(await shown()).toBe("▇");
  await $.prompt.submit({
    text: "what does the importer do on retries",
    origin: TYPED,
  });
  expect(await shown()).toBe("▂");
});

test("/task-readiness runs at high, a plain heavy prompt at xhigh", async ($, on) => {
  world(on, { model: "claude-opus-5-5", label: HEAVY, turns: 5, drawn: true });
  const ui = await band($, on);
  await $.prompt.submit({ text: "/task-readiness login-form", origin: TYPED });
  expect(await runText(ui)).toBe("▆ Opus 5.5");
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  expect(await runText(ui)).toBe("▇ Opus 5.5");
});

test("clear behind the band's context figure clears just after the press", async ($, on) => {
  const w = world(on, {
    model: "claude-haiku-5-5",
    label: QUESTION,
    drawn: true,
  });
  const ui = await band($, on);
  await ui.press({ key: "kit-ctx" });
  await ui.press({ key: "kit-clear" });
  await settle();
  expect(w.cleared).toEqual(["clear"]);
});

test("the context menu names itself left of Compact and Clear", async ($, on) => {
  world(on, { model: "claude-haiku-5-5", label: QUESTION, drawn: true });
  const ui = await band($, on);
  const text = (await ui.find({ key: "kit-row-Context" }))?.text ?? "";
  expect(text.indexOf("Context")).toBe(0);
  expect(text).toContain("Compact");
  expect(text).toContain("Clear");
});

test("the band offers no Git button, skills menu or dashboard", async ($, on) => {
  world(on, { model: "claude-haiku-5-5", label: QUESTION, drawn: true });
  const ui = await band($, on);
  expect(await ui.find({ key: "kit-ctx" })).toBeDefined();
  for (const key of ["kit-git", "kit-git-Commit", "kit-skills", "kit-dashboard"])
    expect(await ui.find({ key })).toBeFalsy();
});

for (const route of ["off", "fork", "custom", "picked"]) {
  test(`agent.spawn forwards the review prompt on the ${route} path`, async ($, on) => {
    const w = world(on, {
      model: "claude-sonnet-5-5",
      label: ROUTINE,
      store: {
        mode: route === "off" ? "off" : "balanced",
        flowTasks: {
          s1: {
            ...newTask(1, "light"),
            lastEditAt: 1,
            gptWrote: true,
            gateV: 2,
          },
        },
      },
    });
    on("agent.spawn", async () => ({ model: "sonnet", agentId: "reviewer" }));
    on("turn.complete", async () => ({ text: "" }));
    await $.agent.spawn({
      subagentType: route === "custom" ? "custom" : "general-purpose",
      prompt: FOOTER.review,
      fork: route === "fork",
      provider: { plugin: route === "custom" ? "user" : "engine" },
    } as never);
    await $.turn.complete({
      agentId: "reviewer",
      answer: "verdict: pass",
      reason: "answer",
    } as never);
    expect((w.store.flowTasks as { s1: Task }).s1.review).toMatchObject({
      outcome: "pass",
      family: "claude",
    });
  });
}

test("a Max login offers Fable for heavy work", async ($, on) => {
  const w = world(on, {
    model: "claude-sonnet-5-5",
    label: HEAVY,
    login: "claude_max",
  });
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  expect(w.asked[0]).toContain("Fable 5.2");
});

test("/mode plan pro overrides a Max login; auto reads it again", async ($, on) => {
  const w = world(on, {
    model: "claude-sonnet-5-5",
    label: HEAVY,
    login: "claude_max",
  });
  const set = await $.command.run({ command: "mode", args: "plan pro" });
  expect(set.text).toBe("kit plan: Pro.");
  expect(w.store.plan).toBe("pro");
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  expect(w.asked[0]).toContain("Opus 5.5");
  expect(w.offered[0]).not.toContain("Fable");
  const auto = await $.command.run({ command: "mode", args: "plan auto" });
  expect(auto.text).toBe("kit plan: Max (auto).");
});

const FABLE_SWITCH = {
  switches: { s1: { chosen: "claude-fable-5-2", base: "claude-sonnet-5-5" } },
};
for (const [login, shown] of [
  ["claude_pro", "Sonnet 5.5"],
  ["claude_max", "Fable 5.2"],
] as const)
  test(`a stored Fable switch applies on Max only (${login})`, async ($, on) => {
    world(on, {
      model: "claude-sonnet-5-5",
      label: QUESTION,
      drawn: true,
      login,
      store: FABLE_SWITCH,
    });
    const ui = await band($, on);
    expect(await runText(ui)).toBe(shown);
  });

test("the login is read again in a new chat, not within one", async ($, on) => {
  const opts = {
    model: "claude-sonnet-5-5",
    label: QUESTION,
    login: "claude_pro",
  };
  world(on, opts);
  const plan = async () =>
    (await $.command.run({ command: "mode", args: "plan" })).text ?? "";
  expect(await plan()).toContain("kit plan: Pro (auto).");
  opts.login = "claude_max";
  expect(await plan()).toContain("kit plan: Pro (auto).");
  await $.classic.SessionStart({ source: "clear" });
  expect(await plan()).toContain("kit plan: Max (auto).");
});

test("CLAUDE_CONFIG_DIR holds the login's config when set", async ($, on) => {
  const w = world(on, {
    model: "claude-sonnet-5-5",
    label: QUESTION,
    login: "claude_max",
    configDir: "/cfg",
  });
  await $.command.run({ command: "mode", args: "plan" });
  expect(w.read).toContain("/cfg/.claude.json");
  expect(w.read).not.toContain("/home/u/.claude.json");
});

test("a plan set by hand holds over the login in a later session", async ($, on) => {
  world(on, {
    model: "claude-sonnet-5-5",
    label: QUESTION,
    login: "claude_pro",
    store: { plan: "max" },
  });
  const ran = await $.command.run({ command: "mode", args: "plan" });
  expect(ran.text).toContain("kit plan: Max.");
});

test("an unreadable login counts as Pro and says so", async ($, on) => {
  world(on, { model: "claude-sonnet-5-5", label: QUESTION });
  const ran = await $.command.run({ command: "mode", args: "plan" });
  expect(ran.text).toContain("kit plan: Pro (auto, login config not read).");
});

for (const [login, model] of [
  ["claude_pro", "claude-opus-5-5"],
  ["claude_max", "claude-fable-5-2"],
] as const)
  test(`a heavy subagent gets the plan's strongest pick (${login})`, async ($, on) => {
    world(on, { model: "claude-sonnet-5-5", label: HEAVY, login });
    const spawned: (string | undefined)[] = [];
    on("agent.spawn", async (_$, e) => {
      spawned.push(e.model);
      return { model: e.model ?? "sonnet", agentId: "a1" };
    });
    await $.agent.spawn({
      subagentType: "general-purpose",
      prompt: "refactor the auth layer",
      provider: { plugin: "engine" },
    } as never);
    expect(spawned).toEqual([model]);
  });

test("a session model outside the plan can still be kept", async ($, on) => {
  const w = world(on, {
    model: "claude-fable-5-2",
    label: HEAVY,
    login: "claude_pro",
  });
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  expect(w.offered[0]).toContain("Stay on Fable 5.2");
});

const spawns = (store: Record<string, unknown>) =>
  ((store.flowLog ?? []) as LogEntry[]).filter((e) => e.event === "spawn");

// The baseline of the model ladder: every way through the hook logs what really ran.
for (const route of ["off", "fork", "custom", "picked"]) {
  test(`agent.spawn logs type and resolved model on the ${route} path`, async ($, on) => {
    const w = world(on, {
      model: "claude-sonnet-5-5",
      label: ROUTINE,
      store: { mode: route === "off" ? "off" : "balanced" },
    });
    const asked: (string | undefined)[] = [];
    on("agent.spawn", async (_$, e) => {
      asked.push(e.model);
      return { model: "claude-haiku-5-5-20260901", agentId: "a1" };
    });
    const type =
      { custom: "mine:reader", fork: "fork" }[route] ?? "general-purpose";
    await $.agent.spawn({
      subagentType: type,
      prompt: "find the config loader",
      parentModel: "claude-opus-5-5",
      fork: route === "fork",
      provider: { plugin: route === "custom" ? "user" : "engine" },
    } as never);
    expect(spawns(w.store)).toMatchObject([
      {
        text: type,
        model: "claude-haiku-5-5-20260901",
        parent: "claude-opus-5-5",
      },
    ]);
    // Logging only: a model is still picked on the profile's path alone.
    expect(asked[0] !== undefined).toBe(route === "picked");
  });
}

test("subagents spawned at once are each logged, and /flow counts them", async ($, on) => {
  const w = world(on, { model: "claude-sonnet-5-5", label: ROUTINE });
  let n = 0;
  on("agent.spawn", async () => ({
    model: "claude-haiku-5-5",
    agentId: `a${n++}`,
  }));
  await Promise.all(
    ["Explore", "Explore", "general-purpose"].map((subagentType) =>
      $.agent.spawn({
        subagentType,
        prompt: "find the config loader",
        provider: { plugin: "engine" },
      } as never),
    ),
  );
  expect(spawns(w.store).length).toBe(3);
  const ran = await $.command.run({ command: "flow", args: "" });
  expect(ran.text).toContain("subagent spawns 3");
  expect(ran.text).toContain("Explore 2: claude-haiku-5-5 2");
});

test("a resumed run is marked, so it never counts as a new spawn", async ($, on) => {
  const w = world(on, { model: "claude-sonnet-5-5", label: ROUTINE });
  on("agent.spawn", async () => ({ model: "claude-haiku-5-5", agentId: "a1" }));
  await $.agent.spawn({
    subagentType: "Explore",
    prompt: "and the tests?",
    resume: { agentId: "a1" },
    provider: { plugin: "engine" },
  } as never);
  expect(spawns(w.store)).toMatchObject([{ text: "Explore", reason: "resume" }]);
});

test("a stalled log write holds only the hook that made it", async ($, on) => {
  let release = () => {};
  const held = new Promise<void>((done) => (release = done));
  let stalled = false;
  const w = world(on, {
    model: "claude-sonnet-5-5",
    label: ROUTINE,
    beforeSet: async (key) => {
      if (key !== "flowLog" || stalled) return;
      stalled = true;
      await held;
    },
  });
  on("agent.spawn", async () => ({ model: "claude-haiku-5-5", agentId: "a1" }));
  const spawn = () =>
    $.agent.spawn({
      subagentType: "Explore",
      prompt: "find the config loader",
      provider: { plugin: "engine" },
    } as never);
  const first = spawn();
  while (!stalled) await settle();
  const second = spawn();
  const returned = await Promise.race([
    second.then(() => true),
    new Promise<boolean>((done) => setTimeout(() => done(false), 500)),
  ]);
  release();
  await Promise.all([first, second]);
  expect(returned).toBe(true);
  expect(spawns(w.store).length).toBe(2); // the waiting entry was written after it
});

test("a refused spawn is not logged", async ($, on) => {
  const w = world(on, { model: "claude-sonnet-5-5", label: ROUTINE });
  on("agent.spawn", async () => ({ deny: "no more agents" }));
  await $.agent.spawn({
    subagentType: "general-purpose",
    prompt: "find the config loader",
    provider: { plugin: "engine" },
  } as never);
  expect(spawns(w.store)).toEqual([]);
});
