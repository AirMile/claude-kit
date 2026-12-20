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

test("the desktop band draws a 5h and a week ring, with only the time until reset beside each", async ($, on) => {
  bandWorld(on);
  await twice($);
  const ui = await mountBand($, "desktop");
  expect(await ui.findAll({ type: "Svg" })).toHaveLength(2);
  // the ring is the share: no percentage beside it, only the time
  expect((await ui.find({ key: "kit-meters" }))?.text).toBe("4h25m4d13h");
  // the hover table names both with their own figures
  for (const name of ["● Claude", "● GPT"])
    expect(await ui.find({ type: "Text", text: name })).toBeDefined();
  expect(await ui.find({ type: "Text", text: "Fable wk 82%" })).toBeDefined();
  expect(await ui.find({ type: "Text", text: "5h 10%" })).toBeDefined();
  await ui.unmount();
});

test("on the right: the model and profile, then Limit and Warm, the context rightmost", async ($, on) => {
  bandWorld(on);
  await twice($);
  const ui = await mountBand($, "desktop");
  expect((await ui.find({ key: "kit-actions" }))?.text).toMatch(
    /^.*Sonnet 5\.5[○◔◑●]⏸ Off♨ Off\d+k$/,
  );
  await ui.unmount();
});

test("Limit on with Warm off: the Warm button reads Auto, since Limit warms while work is open", async ($, on) => {
  const w = bandWorld(on, { store: { limitHold: { s1: { limit: true, warm: "off" } } } });
  await twice($);
  const ui = await mountBand($, "desktop");
  expect((await ui.find({ key: "kit-actions" }))?.text).toMatch(/⏸ Limit♨ Auto/);
  await ui.press({ key: "kit-warm" }); // a press goes to Warm, as from Off
  await wait();
  expect((w.store.limitHold as Record<string, unknown>).s1).toEqual({ limit: true, warm: "warm" });
  expect((await ui.find({ key: "kit-actions" }))?.text).toMatch(/⏸ Limit♨ Warm/);
  await ui.press({ key: "kit-limit" }); // Limit off: the plain Off is back after the cycle
  await wait();
  await ui.press({ key: "kit-warm" });
  await ui.press({ key: "kit-warm" });
  await wait();
  expect((await ui.find({ key: "kit-actions" }))?.text).toMatch(/⏸ Off♨ Off/);
  await ui.unmount();
});

test("the terminal band keeps its text meters, draws no ring and ends on the Fable week", async ($, on) => {
  bandWorld(on, { surface: "terminal" });
  await twice($);
  const ui = await mountBand($, "terminal");
  expect(await ui.find({ type: "Svg" })).toBeUndefined();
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
  expect(await ui.findAll({ type: "Svg" })).toHaveLength(2);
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
