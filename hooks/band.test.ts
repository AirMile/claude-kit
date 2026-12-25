import { expect, test } from "claude-code/testing";

import { usageAnswer, bandWorld, measure, mountBand } from "./band-fixture";

type $ = Parameters<typeof measure>[0];
// Meters are read in the background after a measure and drawn at the next one.
const wait = () => new Promise((r) => setTimeout(r, 60));
const twice = async ($: $) => {
  await measure($);
  await wait();
  await measure($);
  await wait();
};

test("the desktop band shows both plans' percentages per window, with Claude's time until reset", async ($, on) => {
  bandWorld(on);
  await twice($);
  const ui = await mountBand($, "desktop");
  expect(await ui.find({ type: "Svg" })).toBeUndefined();
  expect((await ui.find({ key: "kit-meters" }))?.text).toBe(
    "5h ● 6% ● 10% 4h25mwk ● 35% ● 22% 4d13h",
  );
  // the hover table names both with their own figures
  for (const name of ["● Claude", "● GPT"])
    expect(await ui.find({ type: "Text", text: name })).toBeDefined();
  expect(await ui.find({ type: "Text", text: "Fable wk 82%" })).toBeDefined();
  expect(await ui.find({ type: "Text", text: "5h 10%" })).toBeDefined();
  await ui.unmount();
});

test("on the right: the model and profile, then Limit, Warm rightmost, no context figure", async ($, on) => {
  bandWorld(on);
  await twice($);
  const ui = await mountBand($, "desktop");
  expect((await ui.find({ key: "kit-actions" }))?.text).toMatch(
    /^.*Sonnet 5\.6[○◔◑●]⏸ Auto♨ Auto$/,
  );
  await ui.unmount();
});

const held = (w: { store: Record<string, unknown> }) =>
  (w.store.limitHold as Record<string, unknown> | undefined)?.s1;

test("each press on Warm sets the next mode for this chat; the legend says what each does", async ($, on) => {
  const w = bandWorld(on);
  await twice($);
  const ui = await mountBand($, "desktop");
  const legend = (await ui.find({ key: "kit-menu-warm" }))?.text ?? "";
  for (const said of ["♨ Autokept warm only while", "♨ Warm", "♨ Compact", "♨ Offnever"])
    expect(legend).toContain(said);
  for (const [warm, label] of [
    ["warm", "♨ Warm"], ["compact", "♨ Compact"], ["off", "♨ Off"], ["auto", "♨ Auto"],
  ]) {
    await ui.press({ key: "kit-warm" });
    await wait();
    expect(held(w)).toEqual({ limit: "auto", warm });
    expect((await ui.find({ key: "kit-warm" }))?.text).toBe(label);
  }
  expect(w.toasts).toEqual([]);
  await ui.unmount();
});

test("each press on Limit sets the next mode for this chat; the legend says what each does", async ($, on) => {
  const w = bandWorld(on);
  await twice($);
  const ui = await mountBand($, "desktop");
  const legend = (await ui.find({ key: "kit-menu-limit" }))?.text ?? "";
  for (const said of ["⏸ Autonear the 5-hour limit running", "⏸ On", "⏸ Offnothing waits"])
    expect(legend).toContain(said);
  for (const [limit, label] of [["on", "⏸ On"], ["off", "⏸ Off"], ["auto", "⏸ Auto"]]) {
    await ui.press({ key: "kit-limit" });
    await wait();
    expect(held(w)).toEqual({ limit, warm: "auto" });
    expect((await ui.find({ key: "kit-limit" }))?.text).toBe(label);
  }
  await ui.unmount();
});

test("quick presses show at once, and only the mode they end on is set", async ($, on) => {
  const w = bandWorld(on, { held: true });
  await twice($);
  const ui = await mountBand($, "desktop");
  await ui.press({ key: "kit-warm" });
  await ui.press({ key: "kit-warm" });
  await ui.press({ key: "kit-limit" });
  expect((await ui.find({ key: "kit-actions" }))?.text).toMatch(/⏸ On♨ Compact$/);
  await ui.press({ key: "kit-warm" });
  expect(held(w)).toBeUndefined();
  w.rest();
  await wait();
  expect(held(w)).toEqual({ limit: "on", warm: "off" });
  await ui.unmount();
});

test("a press just before /clear is not for the next chat", async ($, on) => {
  const w = bandWorld(on, { held: true });
  await twice($);
  const ui = await mountBand($, "desktop");
  await ui.press({ key: "kit-limit" });
  await $.session.end({ reason: "clear" } as never);
  w.rest();
  await wait();
  expect(held(w)).toBeUndefined();
  expect((await ui.find({ key: "kit-limit" }))?.text).toBe("⏸ Auto");
  await ui.unmount();
});

test("on a terminal a toast says what the new mode does", async ($, on) => {
  const w = bandWorld(on, { surface: "terminal" });
  await twice($);
  const ui = await mountBand($, "terminal");
  await ui.press({ key: "kit-limit" });
  await wait();
  expect(w.toasts.some((t) => t.includes("⏸ On: near the 5-hour limit everything waits"))).toBe(true);
  await ui.unmount();
});

test("the band has no Compact now, Clear or context size", async ($, on) => {
  bandWorld(on);
  await twice($);
  const ui = await mountBand($, "desktop");
  for (const key of ["kit-compact", "kit-clear", "kit-ctx", "kit-row-Context"])
    expect(await ui.find({ key })).toBeUndefined();
  await ui.unmount();
});

test("the terminal band keeps its text meters, and ends on the Fable week", async ($, on) => {
  bandWorld(on, { surface: "terminal" });
  await twice($);
  const ui = await mountBand($, "terminal");
  expect(await ui.find({ type: "Text", text: "·10%" })).toBeDefined();
  expect(await ui.find({ type: "Text", text: "82%" })).toBeDefined();
  expect((await ui.find({ key: "kit-meters" }))?.text).toMatch(/fable 82%$/);
  await ui.unmount();
});

test("the CLI is asked at most every 10 minutes, without kit in it or a kept session", async ($, on) => {
  const w = bandWorld(on);
  await twice($);
  expect(w.asked).toHaveLength(1);
  expect(w.asked[0]).toContain("--safe-mode");
  expect(w.asked[0]).toContain("--no-session-persistence");
  w.clock.now += 11 * 60_000;
  await twice($);
  expect(w.asked).toHaveLength(2);
});

test("a /usage that took a model turn is not asked again and shows no Fable figure", async ($, on) => {
  const w = bandWorld(on, {
    usage: usageAnswer("Current week (Fable): 82% used", 1),
  });
  await twice($);
  w.clock.now += 11 * 60_000;
  await twice($);
  expect(w.asked).toHaveLength(1);
  const ui = await mountBand($, "desktop");
  expect((await ui.find({ key: "kit-meters" }))?.text).toContain("● 35%");
  expect(await ui.find({ type: "Text", text: "Fable wk 82%" })).toBeUndefined();
  await ui.unmount();
});

test("an unreadable answer is asked again later; a model turn stops the reading whatever the exit", async ($, on) => {
  const w = bandWorld(on, { usage: "not json" });
  await twice($);
  w.clock.now += 11 * 60_000;
  await twice($);
  expect(w.asked).toHaveLength(2);
  Object.assign(w.answer, {
    stdout: usageAnswer("Current week (Fable): 82% used", 1),
    exitCode: 1,
  });
  w.clock.now += 11 * 60_000;
  await twice($);
  w.clock.now += 11 * 60_000;
  await twice($);
  expect(w.asked).toHaveLength(3);
});

test("a figure read on Max leaves the band once the plan is Pro", async ($, on) => {
  bandWorld(on);
  await twice($);
  const max = await mountBand($, "desktop");
  expect(await max.find({ type: "Text", text: "Fable wk 82%" })).toBeDefined();
  await max.unmount();
  await $.command.run({ command: "mode", args: "plan pro" } as never);
  const ui = await mountBand($, "desktop");
  expect(await ui.find({ type: "Text", text: "Fable wk 82%" })).toBeUndefined();
  await ui.unmount();
});

test("on Pro, which has no Fable limit of its own, the CLI is not asked", async ($, on) => {
  const w = bandWorld(on, { store: { plan: "pro" } });
  await twice($);
  expect(w.asked).toHaveLength(0);
});
