import { expect, test } from "claude-code/testing";

import { band, runText, world } from "./auto-model-fixture";
import { LABELS } from "./model-policy";

// The model lock: one model for every chat while the profile still picks the effort.
const TYPED = { kind: "composer" } as const;
const marked = async (ui: Awaited<ReturnType<typeof band>>, key: string) =>
  ((await ui.find({ key })) as { props?: { variant?: string } } | undefined)
    ?.props?.variant === "primary";

test("a locked model asks nothing, and each prompt still gets its own effort", async ($, on) => {
  const w = world(on, {
    model: "claude-sonnet-5-6",
    label: LABELS.question,
    labels: [LABELS.question, LABELS.heavy],
    drawn: true,
    store: { modelLock: "opus" },
  });
  const ui = await band($, on);
  await $.prompt.submit({ text: "what does this do?", origin: TYPED });
  expect(await runText(ui)).toBe("▂ Opus 5.6");
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  expect(await runText(ui)).toBe("▇ Opus 5.6");
  expect(w.asked).toEqual([]);
});

test("main requests go to the locked model at the picked effort", async ($, on) => {
  world(on, {
    model: "claude-sonnet-5-6",
    label: LABELS.planning,
    store: { modelLock: "opus" },
  });
  const steps: unknown[] = [];
  on("turn.step", async function* (_$, e) {
    steps.push({ model: e.model, effort: e.effort });
    yield { kind: "text", index: 0, text: "ok" } as never;
    return { turnId: e.turnId, index: e.index, answer: "ok", toolUses: [], serverToolUses: [], stopReason: "end_turn", usage: null } as never;
  });
  await $.prompt.submit({ text: "design the importer", origin: TYPED });
  for await (const _ of $.turn.step({
    turnId: "t1",
    index: 0,
    model: "claude-sonnet-5-6",
    effort: "low",
  } as never)) {
    // drain
  }
  expect(steps).toEqual([{ model: "claude-opus-5-6", effort: "high" }]);
});

test("a lock below what the work needs raises the effort, not the model", async ($, on) => {
  const w = world(on, {
    model: "claude-opus-5-6",
    label: LABELS.heavy,
    drawn: true,
    store: { modelLock: "sonnet" },
  });
  const ui = await band($, on);
  await $.prompt.submit({ text: "refactor the auth layer", origin: TYPED });
  expect(await runText(ui)).toBe("▇ Sonnet 5.6");
  expect(w.asked).toEqual([]);
});

test("the menu locks a model at once; Auto lets go and keeps this chat's model", async ($, on) => {
  const w = world(on, {
    model: "claude-sonnet-5-6",
    label: LABELS.question,
    answer: "Stay on Sonnet 5.6",
    drawn: true,
  });
  const ui = await band($, on);
  expect(await marked(ui, "kit-model-auto")).toBe(true);
  expect(await ui.find({ key: "kit-model-fable" })).toBeFalsy(); // Pro
  await ui.press({ key: "kit-model-opus" });
  expect(w.store.modelLock).toBe("opus");
  expect(await marked(ui, "kit-model-opus")).toBe(true);
  expect(await marked(ui, "kit-model-auto")).toBe(false);
  expect(await runText(ui)).toBe("Opus 5.6");
  await ui.press({ key: "kit-model-auto" });
  expect(w.store.modelLock).toBe(undefined);
  expect(await runText(ui)).toBe("Opus 5.6");
});

test("a new chat picks the lock up; a running or resumed one keeps its model", async ($, on) => {
  const opts = {
    model: "claude-sonnet-5-6",
    label: LABELS.question,
    turns: 5,
    drawn: true as const,
    store: { modelLock: "opus" },
  };
  world(on, opts);
  const ui = await band($, on);
  await $.prompt.submit({ text: "what is this?", origin: TYPED });
  expect(await runText(ui)).toBe("▂ Sonnet 5.6");
  opts.turns = 0;
  await $.classic.SessionStart({ source: "clear" });
  await $.prompt.submit({ text: "what is this?", origin: TYPED });
  expect(await runText(ui)).toBe("▂ Opus 5.6");
});

test("a model picked by hand wins over the lock in that chat", async ($, on) => {
  const opts = {
    model: "claude-sonnet-5-6",
    label: LABELS.question,
    drawn: true as const,
    store: { modelLock: "opus" },
  };
  world(on, opts);
  const ui = await band($, on);
  await $.prompt.submit({ text: "what is this?", origin: TYPED });
  opts.model = "claude-haiku-5-5";
  await $.prompt.submit({ text: "and what is that?", origin: TYPED });
  expect(await runText(ui)).toBe("▆ Haiku 5.5");
});

test("profile off hides the model row and frees the model; on again it is back", async ($, on) => {
  world(on, {
    model: "claude-sonnet-5-6",
    label: LABELS.question,
    drawn: true,
  });
  const ui = await band($, on);
  await ui.press({ key: "kit-model-opus" });
  await ui.press({ key: "kit-mode-off" });
  expect(await ui.find({ key: "kit-row-Model" })).toBeFalsy();
  expect(await runText(ui)).toBe("Sonnet 5.6");
  await ui.press({ key: "kit-mode-balanced" });
  expect(await marked(ui, "kit-model-opus")).toBe(true);
  expect(await runText(ui)).toBe("Opus 5.6");
});

test("a Fable lock does not hold on Pro: the first prompt asks as before", async ($, on) => {
  const w = world(on, {
    model: "claude-opus-5-6",
    label: LABELS.question,
    login: "claude_pro",
    store: { modelLock: "fable" },
  });
  await $.prompt.submit({ text: "what is this?", origin: TYPED });
  expect(w.asked.length).toBe(1);
});

test("/mode model locks, shows and frees the model", async ($, on) => {
  const w = world(on, {
    model: "claude-sonnet-5-6",
    label: LABELS.question,
    login: "claude_pro",
  });
  const run = async (args: string) =>
    (await $.command.run({ command: "mode", args })).text ?? "";
  expect(await run("model opus")).toBe(
    "kit model: Opus, locked. The effort stays automatic.",
  );
  expect(w.store.modelLock).toBe("opus");
  expect(await run("")).toContain("model Opus (locked)");
  expect(await run("model fable")).toContain("Pick one: /mode model auto|sonnet|opus");
  expect(w.store.modelLock).toBe("opus");
  expect(await run("model auto")).toContain("kit model: Auto");
  expect(w.store.modelLock).toBe(undefined);
  await run("off");
  expect(await run("model opus")).toContain("The lock holds once a profile is on");
});
