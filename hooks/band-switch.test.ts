import { expect, test } from "claude-code/testing";

import { bandWorld, measure, mountBand } from "./band-fixture";

// The GPT switch in the usage table.
type $ = Parameters<typeof measure>[0];
const wait = () => new Promise((r) => setTimeout(r, 60));
const twice = async ($: $) => {
  await measure($);
  await wait();
  await measure($);
  await wait();
};
type Found = { find: (q: object) => Promise<{ text?: string } | undefined> };
const state = async (ui: Found, plan: "gpt") =>
  (await ui.find({ key: `kit-switch-${plan}` }))?.text;
const shows = async (ui: Found, text: string) =>
  Boolean(await ui.find({ type: "Text", text }));

test("no GPT button: the usage table holds a switch for GPT", async ($, on) => {
  bandWorld(on);
  await twice($);
  const ui = await mountBand($, "desktop");
  expect(await ui.find({ key: "kit-gpt" })).toBeFalsy();
  expect(await state(ui, "gpt")).toBe("on");
  expect(await ui.find({ key: "kit-switch-claude" })).toBeFalsy();
  await ui.unmount();
});

// The band's own line, without its table.
const line = async (ui: Found) => (await ui.find({ key: "kit-meters" }))?.text;

test("GPT off and on again: its share goes and comes back, the table keeps its figures", async ($, on) => {
  const w = bandWorld(on);
  await twice($);
  const ui = await mountBand($, "desktop");
  expect(await line(ui)).toContain("● 10%");
  await ui.press({ key: "kit-switch-gpt" });
  await wait();
  expect(w.store.gpt).toBe(false);
  expect(await line(ui)).toBe("5h ● 6% 4h25mwk ● 35% 4d13h");
  expect(await shows(ui, "5h 10%")).toBe(true);
  await measure($); // a turn while it is off
  await ui.press({ key: "kit-switch-gpt" });
  await wait();
  expect(await state(ui, "gpt")).toBe("on");
  expect(await line(ui)).toContain("● 10%");
  await ui.unmount();
});

test("GPT off from the start: the table offers it with its figures, the line shows Claude only", async ($, on) => {
  bandWorld(on, { store: { gpt: false } });
  await twice($);
  const ui = await mountBand($, "desktop");
  expect(await state(ui, "gpt")).toBe("off");
  expect(await shows(ui, "wk 22%")).toBe(true);
  expect(await line(ui)).toBe("5h ● 6% 4h25mwk ● 35% 4d13h");
  await ui.unmount();
});

test("a switch flipped in another chat shows at the next draw", async ($, on) => {
  const w = bandWorld(on);
  await twice($);
  w.store.gpt = false;
  const ui = await mountBand($, "desktop");
  expect(await state(ui, "gpt")).toBe("off");
  await ui.unmount();
});

test("before any plan reported, the desktop band still offers the switch", async ($, on) => {
  bandWorld(on);
  const ui = await mountBand($, "desktop");
  expect(await state(ui, "gpt")).toBe("on");
  expect(await line(ui)).toBe("5h ● –wk ● –");
  await ui.unmount();
});
