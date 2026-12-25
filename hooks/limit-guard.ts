import type {
  CommandRunInput,
  CommandRunResult,
  EngineInterface,
  PromptSubmitInput,
  TurnStartInput,
  TurnStepInput,
  TurnStepResult,
} from "claude-code";

import { type TurnBase, turnBase } from "./flow";
import { getPlan } from "./plan";
import { endPauseWarm, noteActive, warmForPause } from "./keep-warm";
import { changeHold, getHold } from "./limit-hold";
import {
  clockTime,
  type Limit,
  overLimit,
  type Reading,
  rise,
  stopAt,
} from "./limit-policy";

import {
  dropKept, hasKept, keepCommand, keepPrompt, keepResume, keptCount, leftBehind,
  noteCutStep, noteFork, notePrompted, queueInfo, replayDropped, replayKept, replayOf, watchFork,
} from "./limit-queue";
import {
  commandStarts, forgetOwn, isOwn, isPerson, noteReading, promptTyped, turnStarts,
} from "./limit-own";

// Pauses this chat before the 5-hour plan limit runs out, has keep-warm.ts keep
// its prompt cache warm while the reset is near, and resumes at the reset.
// - register.tsx feeds every usage reading to noteLimits;
// - auto-model.ts asks limitStep before each model request (main and subagents) and
//   limitPrompt before a prompt enters;
// - Limit on: the reading over the pause point pauses the chat; a prompt is queued and sent at
//   the reset. Limit auto: the pause starts at the first request over that point that the person
//   did not start there (limit-own.ts), so an idle chat shows none and nothing is queued;
// - the band shows limitInfo and offers resumeNow; its Limit button sets which of the two holds
//   (setLimit, kept per chat by limit-hold.ts).

// What the pause cut: the main turn, and the steps of subagents and forks. `written`: the
// person wrote on during it (Auto).
type Pause = {
  until: number; percent: number; cut: boolean; agentCuts: number; written: boolean;
};

const last = new Map<string, Reading>();
let rises: number[] = []; // recent rises per reading, all windows
let paused: Pause | null = null;
let near: { until: number; percent: number } | null = null; // over the pause point, by then
let waived = 0; // resumed by hand: Auto leaves the chat alone until that reset
let drawn = false; // a screen was seen on this session
// The pause cut the main-chat turn that runs or just ended: what its changes count from, read at
// the cut, as a prompt typed after it resets that.
let turnCut: TurnBase | null = null;
// While paused near the plan limit nothing should spend tokens (auto-compact.ts).
export const limitPaused = (): boolean => paused !== null;
// The turn that ends was cut: it is not done, so nothing judges it (register.tsx).
export const limitCutTurn = (): TurnBase | null => turnCut;
type Timer = ReturnType<EngineInterface["clock"]["after"]>;

let resumeTimer: Timer | null = null;

// Set by hand. A pause goes on between Auto and On, with what it kept.
export async function setLimit($: EngineInterface, limit: Limit) {
  await changeHold($, { limit });
  if (limit === "off") await resumeNow($); // without Limit nothing holds a chat
  waived = 0;
}

export async function noteLimits(
  $: EngineInterface,
  readings: readonly Reading[],
) {
  await noteActive($);
  for (const r of readings) {
    const d = rise(last.get(r.kind), r);
    if (d !== null) rises = [...rises, d].slice(-5);
    last.set(r.kind, r);
  }
  await hasScreen($);
  if (!readings.some((r) => r.kind === "five_hour")) return; // no news on the window
  const now = await $.clock.now();
  near = overLimit(readings, stopAt(rises, await getPlan($)), now);
  noteReading(near?.until ?? 0, now);
  const { limit } = await getHold($);
  if (near && limit === "on" && !paused) pause($, near, now, false);
}

// A run nobody watches (`claude -p`, the Agent SDK) would end at the cut, its work lost: Auto
// never pauses one. A screen seen once counts for good, an app can let go of a chat in the
// background.
async function hasScreen($: EngineInterface): Promise<boolean> {
  if (!drawn)
    drawn = (await $.session.surfaces().catch(() => [])).length > 0;
  return drawn;
}

// The reset the plan limit is near now, by the last reading; 0: it is not near.
async function nearUntil($: EngineInterface): Promise<number> {
  const now = await $.clock.now();
  const until = (paused ?? near)?.until ?? 0;
  return until > now ? until : 0;
}

function pause(
  $: EngineInterface,
  { until, percent }: { until: number; percent: number },
  now: number,
  auto: boolean,
) {
  paused = { until, percent, cut: false, agentCuts: 0, written: false };
  const at = `kit: plan limit at ${Math.round(percent)}%`;
  const when = clockTime(until, now);
  $.ui.toast(
    auto
      ? `${at}, running work paused until ${when}; it goes on then. What you type still goes through.`
      : `${at}, paused until ${when}. Prompts you send now are kept and sent then.`,
    { timeoutMs: 10_000 },
  );
  // A tick past the reset, so the first reading after it is fresh.
  resumeTimer = $.clock.after(until - now + 60_000, () => void resumeNow($, false));
  warmForPause($, until);
  $.ui.invalidate("ui.render");
}

function endPause($: EngineInterface) {
  resumeTimer?.cancel();
  resumeTimer = null;
  endPauseWarm();
  paused = null;
  rises = [];
  $.ui.invalidate("ui.render");
}

// /clear or /resume ends this chat: its pause goes with it, and the kept prompts are
// dropped, since sending them would put them in another chat.
export function leavePause($: EngineInterface) {
  forgetOwn();
  waived = 0;
  turnCut = null;
  if (!paused && !hasKept()) return;
  const wasPaused = !!paused;
  const n = dropKept();
  endPause($);
  const count = n ? `${n} kept prompt${n === 1 ? "" : "s"} dropped` : "";
  if (!wasPaused && !count) return;
  const said = wasPaused
    ? `the pause ended with that chat${count ? `; ${count}` : ""}`
    : `${count} with that chat`;
  $.ui.toast(`kit: ${said}.`, { timeoutMs: 10_000 });
}

// No command hook waits for replay: the worker starts outside it, also on a retry. By hand
// before the reset, Auto leaves the chat alone until then: it would cut the resumed work again.
export async function resumeNow($: EngineInterface, byHand = true) {
  if (paused) {
    const { until, cut, agentCuts, written } = paused;
    if (byHand) waived = until;
    endPause($);
    if (cut || agentCuts > 0) keepResume(written);
  }
  const waiting = hasKept();
  replayKept($);
  return waiting;
}

// A main-chat turn starts (auto-compact.ts).
export async function limitTurnStart($: EngineInterface, e: TurnStartInput) {
  turnCut = null;
  turnStarts(e, await nearUntil($));
}

// Before a model request: while paused, end the turn here instead (no request is made). On Auto
// this is where a pause starts, and what the person started near the limit goes on.
export async function limitStep(
  $: EngineInterface,
  e: TurnStepInput,
): Promise<TurnStepResult | null> {
  if (e.agentId) noteFork(e.agentId);
  const own = isOwn(e); // asked every time: it notes whose a fork is at its first request
  if (!paused && !near) return null;
  const auto = (await getHold($)).limit === "auto";
  const now = await $.clock.now();
  if (auto) {
    if (own || (paused && paused.until <= now)) return null; // past the reset nothing waits
    const screen = await hasScreen($);
    // Nothing is awaited from here to the pause: subagents ask at the same moment.
    if (!paused && near && near.until > now && now >= waived && screen)
      pause($, near, now, true);
  }
  if (!paused) return null;
  if (e.agentId) {
    paused.agentCuts += 1;
    noteCutStep(e.agentId);
  } else {
    paused.cut = true;
    turnCut = turnBase();
  }
  const when = clockTime(paused.until, now);
  const more = auto && !e.agentId ? " What you type now still goes through." : "";
  return {
    turnId: e.turnId,
    index: e.index,
    answer: `kit: paused for the plan limit until ${when}; this continues then.${more}`,
    toolUses: [],
    stopReason: "end_turn",
    usage: null,
  };
}

// Before a prompt enters: while paused with Limit on, keep it for the reset; the reason says so.
// On Auto it enters: the person's goes on, any other one's turn is cut and resumed at the reset.
export async function limitPrompt(
  $: EngineInterface,
  e: PromptSubmitInput,
): Promise<string | null> {
  if (e.command) notePrompted(e.command.name);
  if (leftBehind(e)) return "kit: dropped with the chat it was kept in.";
  const { limit } = await getHold($);
  if (!paused || limit !== "on") {
    promptTyped(e, await nearUntil($));
    if (paused && !e.isMeta && isPerson(e.origin)) paused.written = true;
    return null;
  }
  const replay = replayOf(e);
  const keep = replay || !e.command || (await isPromptCommand($, e.command.name));
  const now = await $.clock.now();
  if (!paused) return null; // the pause ended while the command was looked up
  const attachments = e.attachments?.length ? " attachments are not kept." : "";
  const held =
    `kit: paused for the plan limit; this prompt is sent at ${clockTime(paused.until, now)}.`;
  if (replay) {
    replayDropped(replay, held);
    return held;
  }
  if (!keep)
    return (
      `kit: paused for the plan limit; /${e.command?.name} is built in or unknown, so it is ` +
      "not sent again; what it already did stands. Run it again after the pause if " +
      "nothing happened." + attachments
    );
  keepPrompt(e);
  return held + attachments;
}

// Around a typed command: a forked one raises no prompt.submit, so a pause that cuts its
// subagent is seen only here. It is kept and run again after the pause.
export async function limitCommandWatch(
  $: EngineInterface,
  e: CommandRunInput,
  next: (e: CommandRunInput) => Promise<CommandRunResult>,
): Promise<CommandRunResult> {
  const forkCut = watchFork(e.command);
  const ended = isPerson(e.origin) ? commandStarts(await nearUntil($)) : undefined;
  const ran = await next(e).finally(() => ended?.());
  const cuts = forkCut();
  if (!cuts) return ran;
  const keep = await isPromptCommand($, e.command);
  const now = await $.clock.now();
  let said = "is not kept; run it again after the pause";
  if (keep && paused) {
    settleForkCuts(cuts); // it runs again: no "continue" prompt on its account
    keepCommand(e.command, e.args);
    said = `is kept, it runs again at ${clockTime(paused.until, now)}`;
    $.ui.invalidate("ui.render");
  }
  $.ui.toast(`kit: the plan-limit pause cut /${e.command}; it ${said}.`, {
    timeoutMs: 10_000,
  });
  return ran;
}

// Cut steps of a command that is kept are made good by running it again.
export function settleForkCuts(n: number) {
  if (paused) paused.agentCuts = Math.max(0, paused.agentCuts - n);
}

// Built-in prompt commands the skill listing leaves out (the person's to run only); measured
// live. One that is missing here is not kept, and the chat says so.
const PROMPT_BUILTINS = ["batch", "debug", "run-skill-generator"];

async function isPromptCommand($: EngineInterface, name: string): Promise<boolean> {
  try {
    const command = (await $.command.list()).find((c) => c.name === name);
    if (!command) return false;
    if (command.source !== "builtin" || PROMPT_BUILTINS.includes(name)) return true;
    const usage = await $.session.usage({ breakdown: "summary" });
    return !!usage.context.breakdown?.skills?.skillFrontmatter.some((s) => s.name === name);
  } catch {
    return false; // never repeat a command whose effects we cannot identify
  }
}

// Keep the band's retry button available after a refused send.
export async function limitInfo($: EngineInterface): Promise<string> {
  if (!paused) return queueInfo();
  const until = clockTime(paused.until, await $.clock.now());
  const what = (await getHold($)).limit === "auto" ? "work paused" : "paused";
  const parts = [`${what} until ${until}`];
  const n = keptCount();
  if (n) parts.push(`${n} queued`);
  return parts.join(" · ");
}
