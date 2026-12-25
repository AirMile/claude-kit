import { expect, test } from "claude-code/testing";

import { mountBand } from "./band-fixture";
import { measure, typed, world } from "./limit-queue-fixture";

// The Limit button during a pause that keeps a prompt (Limit on On). `state.reset` fires the
// newest timer: the pressed button's.
const wait = () => new Promise((r) => setTimeout(r, 60));

test("passing through Off to Auto leaves the pause and the kept prompt alone", async ($, on) => {
  const w = world(on);
  await $.session.measure(measure());
  await $.prompt.submit(typed());
  const ui = await mountBand($, "desktop");
  await ui.press({ key: "kit-limit" });
  await ui.press({ key: "kit-limit" });
  w.state.reset();
  await wait();
  expect(w.store.limitHold).toEqual({ s1: { limit: "auto", warm: "auto" } });
  expect(w.entered).toEqual([]);
  expect(await ui.find({ key: "kit-resume" })).toBeDefined();
  await ui.unmount();
});

test("resting on Off ends the pause and sends the kept prompt", async ($, on) => {
  const w = world(on);
  await $.session.measure(measure());
  await $.prompt.submit(typed());
  const ui = await mountBand($, "desktop");
  await ui.press({ key: "kit-limit" });
  expect(w.entered).toEqual([]);
  w.state.reset();
  await w.arrives();
  expect(w.entered.map((e) => e.text)).toEqual(["next step"]);
  await ui.unmount();
});
