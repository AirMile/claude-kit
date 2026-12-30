import { expect, test } from "claude-code/testing";

import { newest, route, type RouteInput } from "./delegate-policy";
import { claudeEyes, type PaceInput, pacePick } from "./pace";

const NOW = Date.parse("2026-12-30T12:00:00Z");
const in_ = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString();
// 84 of the week's 168 hours left: 50% of the time is gone.
const five_hour = { pct: 1, resetsAt: in_(4) };
const week = (pct: number) => ({
  five_hour,
  seven_day: { pct, resetsAt: in_(84) },
});
const at = (over: Partial<PaceInput>): PaceInput => ({
  heavy: false,
  gpt: week(50),
  has: () => true,
  claude: week(50),
  fable: 50,
  now: NOW,
  ...over,
});
const to = (over: Partial<PaceInput>) => pacePick(at(over)).to;

test("the plan whose week runs least ahead takes the work; a tie stays on Fable", async () => {
  expect(to({ gpt: week(49) })).toBe("sol");
  expect(to({})).toBe("fable");
  expect(to({ gpt: week(51) })).toBe("fable");
  expect(pacePick(at({ gpt: week(40), fable: 55 })).why).toBe(
    "ChatGPT's week is 10 behind the time gone by, Fable's week is 5 ahead of the time gone by",
  );
});

test("each week counts from its own reset: a fresh ChatGPT week beats a Fable week ahead", async () => {
  const gpt = { five_hour, seven_day: { pct: 1, resetsAt: in_(166) } };
  const claude = { seven_day: { pct: 20, resetsAt: in_(146) } };
  expect(to({ gpt, claude, fable: 23 })).toBe("sol");
});

test("both too far ahead → Opus; the edge of 10 points still counts as room", async () => {
  expect(to({ gpt: week(61), fable: 70 })).toBe("opus");
  expect(to({ gpt: week(60), fable: 70 })).toBe("sol");
  expect(to({ gpt: week(70), fable: 60 })).toBe("fable");
  expect(to({ gpt: week(70), fable: 61 })).toBe("opus");
});

test("a Fable week that is nearly used up goes to Opus even on pace", async () => {
  const claude = { seven_day: { pct: 60, resetsAt: in_(2) } };
  expect(claudeEyes(at({ claude, fable: 94 })).to).toBe("fable");
  expect(claudeEyes(at({ claude, fable: 95 })).to).toBe("opus");
  expect(claudeEyes(at({ claude: {}, fable: 95 })).to).toBe("opus");
  // with Fable out, Sol needs only room of its own: 5 points ahead is fine, 11 is not
  expect(to({ claude, fable: 95, gpt: week(55) })).toBe("sol");
  expect(to({ claude, fable: 95, gpt: week(61) })).toBe("opus");
});

test("the last part of ChatGPT's windows is kept for V3 reviews", async () => {
  const five = (pct: number) => ({
    ...week(20),
    five_hour: { pct, resetsAt: in_(3) },
  });
  expect(to({ gpt: five(65) })).toBe("sol");
  const kept = pacePick(at({ gpt: five(66) }));
  expect(kept.to).toBe("fable");
  expect(kept.why).toContain("is at 66%, the rest is kept for V3 reviews");
  // late in the week, on pace but past 75%
  const late = { five_hour, seven_day: { pct: 76, resetsAt: in_(5) } };
  expect(to({ gpt: late, claude: late, fable: 90 })).toBe("fable");
});

test("a heavy review runs on Astra only while ChatGPT is far behind its week", async () => {
  expect(to({ heavy: true, gpt: week(35) })).toBe("astra");
  expect(to({ heavy: true, gpt: week(36) })).toBe("sol");
  expect(to({ gpt: week(35) })).toBe("sol");
  const five = { ...week(20), five_hour: { pct: 53, resetsAt: in_(3) } };
  expect(to({ heavy: true, gpt: five })).toBe("sol");
  expect(to({ heavy: true, gpt: week(20), has: (f) => f !== "astra" })).toBe(
    "sol",
  );
});

test("an unread meter never sends work to GPT blind; no Fable figure → Claude's whole week", async () => {
  expect(to({ gpt: {} })).toBe("fable");
  expect(to({ gpt: { five_hour } })).toBe("fable");
  const none = { pct: null, resetsAt: in_(4) } as never; // a window without a figure
  expect(to({ gpt: { ...week(0), five_hour: none } })).toBe("fable");
  expect(to({ gpt: { seven_day: week(0).seven_day } })).toBe("fable");
  expect(to({ gpt: { five_hour, seven_day: { pct: 0 } } })).toBe("fable");
  expect(to({ gpt: week(0), claude: {} })).toBe("fable");
  expect(to({ gpt: week(0), has: () => false })).toBe("fable");
  expect(to({ gpt: week(0), gptOut: "GPT is off in the band" })).toBe("fable");
  expect(to({ gpt: week(55), claude: week(58), fable: undefined })).toBe("sol");
  expect(to({ gpt: week(90), claude: week(70), fable: undefined })).toBe("opus");
});

const routed = (over: Partial<RouteInput>) =>
  route({
    role: "review",
    gptOn: true,
    models: newest([{ id: "gpt-6.2-sol" }, { id: "gpt-6.3-astra" }]),
    gpt: week(30),
    claude: week(50),
    fable: 70,
    now: NOW,
    ...over,
  });

test("the route follows the pace on Max, for reviews and second plans alike", async () => {
  expect(routed({})).toMatchObject({ model: "gpt-6.2-sol", review: true });
  expect(routed({ role: "plan" })).toMatchObject({
    model: "gpt-6.2-sol",
    review: false,
    sandbox: "read-only",
  });
  expect(routed({ heavy: true })).toMatchObject({ model: "gpt-6.3-astra" });
  expect(routed({ role: "plan", heavy: true })).toMatchObject({
    model: "gpt-6.2-sol",
  });
  expect(routed({ gpt: week(80) })).toMatchObject({
    provider: "claude",
    model: "opus",
    subagentType: "general-purpose",
  });
  expect(routed({ role: "plan", gpt: week(80), fable: 40 })).toMatchObject({
    provider: "claude",
    model: "fable",
    subagentType: "Plan",
  });
});

test("GPT's own code stays with Claude, V3 with GPT, a follow-up with its model", async () => {
  expect(routed({ author: "gpt" })).toMatchObject({
    provider: "claude",
    model: "opus",
  });
  expect(routed({ author: "gpt", fable: 40 })).toMatchObject({ model: "fable" });
  // past the share, V3 still has the room kept for it
  expect(routed({ risky: true, gpt: week(80) })).toMatchObject({
    model: "gpt-6.3-astra",
  });
  expect(routed({ continues: "sol", gpt: week(80) })).toMatchObject({
    model: "gpt-6.2-sol",
  });
  // Pro is unchanged
  expect(routed({ plan: "pro", gpt: week(80) })).toMatchObject({
    model: "gpt-6.2-sol",
  });
});
