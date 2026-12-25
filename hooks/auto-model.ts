import type { CommandSpec, EngineInterface, On } from "claude-code";

import { agentCalls, askedEffort } from "./agent-effort";
import { limitPrompt, limitStep } from "./limit-guard";
import { promptGone } from "./limit-own";
import { replayDropped, replayOf } from "./limit-queue";
import {
  agentKind,
  carry,
  commandKind,
  DEFAULT_MODE,
  type Effort,
  escalation,
  family,
  familyName,
  isMode,
  type Kind,
  kindOfLabel,
  LABELS,
  type Mode,
  modelOf,
  modelsFor,
  pick,
  type Profile,
  profileName,
  PROFILES,
  stretch,
  subagentEffort,
} from "./model-policy";
import {
  applyModelLock,
  askFirstModel,
  askAfterCompact,
  dropSwitch,
  effortLock,
  modelLock,
  override,
  restoreSwitch,
  running,
  setModelLock,
  takeCompacted,
} from "./model-switch";
import { forgetPlan, getPlan, planCommand, planName } from "./plan";
import { notePrompt } from "./auto-compact";
import { flowPrompt, flowUntyped } from "./flow";
import { spawnRecorded } from "./spawn-record";

// Picks model and effort before the model runs (it cannot change its own turn's effort):
// - the first prompt of a chat (a new session or after /clear) picks a model from the profile,
//   before the prompt is sent; when it differs from the session's, the user is asked to
//   switch or stay, and a switch rewrites every main request; a locked model (the band's menu,
//   /mode model) is taken instead, without asking;
// - every prompt picks the effort (a short reply like "ja" keeps the kind of work it continues);
//   a later prompt that needs a stronger model than the one running gets the stretch effort
//   (model-policy.ts `escalation`), never a model question mid-session;
//   only the first prompt after a compaction between turns may get one (`offersSwitch`);
// - a subagent the engine defines gets its own model and effort for its task, unless its Agent
//   call asked for an effort (agent-effort.ts).
// The profile (lean, balanced, quality, off) is kept in $.store across sessions, a switch per
// session id, so a mod reload or restart keeps it. The Claude plan (plan.ts) bounds the models.

export const modeCommand: CommandSpec = {
  name: "mode",
  description:
    "Pick kit's model/effort profile (lean, balanced, quality, off), lock the model or set the Claude plan",
  argumentHint: "[lean|balanced|quality|off | model auto|sonnet|opus|fable | plan auto|pro|max]",
  immediate: true,
};

const STORE_KEY = "mode";
const CLASSIFY_CHARS = 4000;

let mode: Mode | undefined; // read from $.store on first use
let decided = false; // the session's model question was settled
let effort: Effort | undefined; // the effort for the current prompt's requests
let lastKind: Kind | undefined; // the kind of work the last typed prompt ran as
const agentEffort = new Map<string, Effort>(); // subagent id → its effort

export async function getMode($: EngineInterface): Promise<Mode> {
  if (mode === undefined) {
    const stored = await $.store.get(STORE_KEY).catch(() => undefined);
    mode = isMode(stored) ? stored : DEFAULT_MODE;
  }
  return mode;
}

export async function setMode($: EngineInterface, next: Mode) {
  const was = await getMode($);
  mode = next;
  await $.store.set(STORE_KEY, next).catch(() => {});
  if (next === "off") {
    dropSwitch(false);
    effort = undefined;
  } else if (was === "off") {
    if (await applyModelLock($)) decided = true;
  }
  await showStatus($);
  $.ui.invalidate("ui.render");
}

// Locks every chat's model to a family from now on, this chat at once; undefined lets go, and
// this chat keeps the model it runs. The profile still picks the effort.
export async function lockModel($: EngineInterface, name: string | undefined) {
  await setModelLock($, name);
  if ((await getMode($)) !== "off" && (await applyModelLock($))) decided = true;
  await showStatus($);
}

async function lockCommand($: EngineInterface, value: string) {
  const plan = await getPlan($);
  if (value === "auto") {
    await lockModel($, undefined);
    return "kit model: Auto. The profile picks it again from the next chat; this chat keeps its model.";
  }
  if (modelOf(plan, value)) {
    await lockModel($, value);
    const how =
      (await getMode($)) === "off"
        ? "The lock holds once a profile is on"
        : "The effort stays automatic";
    return `kit model: ${familyName(value)}, locked. ${how}.`;
  }
  const names = modelsFor(plan).map((m) => family(m));
  return `kit model: ${await lockName($)}. Pick one: /mode model ${["auto", ...names].join("|")}`;
}

async function lockName($: EngineInterface) {
  const lock = await modelLock($);
  return lock ? `${familyName(lock)} (locked)` : "Auto";
}

async function kindOf(
  $: EngineInterface,
  text: string,
): Promise<Kind | undefined> {
  const known = commandKind(text);
  if (known) return known;
  const label = await $.model
    .classify(text.slice(0, CLASSIFY_CHARS), Object.values(LABELS), {
      model: "haiku",
    })
    .catch(() => undefined);
  return kindOfLabel(label);
}

// What the band shows: whether kit picks (auto), the model main requests really go to (the
// picker keeps the session's) and the effort they run at: kit's pick, or with the profile off
// the band's effort (undefined: the session's own).
export async function runState($: EngineInterface) {
  const auto = (await getMode($)) !== "off";
  return {
    auto,
    model: await running($),
    effort: auto ? effort : await effortLock($),
  };
}

async function showStatus($: EngineInterface) {
  $.ui.invalidate("ui.render");
}

// The profile's part of a typed prompt: the model and effort for its kind of work, the first
// prompt's model question, and the stretch effort when it needs a stronger model than the one
// running. A replayed command (limit-queue.ts) runs unattended: no question.
async function profilePick(
  $: EngineInterface,
  profile: Profile,
  kind: Kind,
  text: string,
  replay: boolean,
  compacted: boolean, // the first prompt since a compaction
) {
  // A command's kind is explicit; a thin reply keeps the work's kind.
  const ran = commandKind(text) ? kind : carry(kind, lastKind, text);
  lastKind = ran;
  const p = pick(await getPlan($), profile, ran);
  if (await restoreSwitch($)) decided = true; // a reload kept the switch
  if (!decided && (await modelLock($))) {
    decided = true;
    // A chat that already ran (a resume, a mod reload) keeps its model, as without a lock.
    if ((await $.session.turns()) <= 1) await applyModelLock($);
  } else if (compacted) {
    decided = true; // the chat ran before, also when a mod reload forgot it
    if (!replay) await askAfterCompact($, profile, kind, text);
  } else if (!decided && !replay) {
    decided = true;
    await askFirstModel($, p.model);
  }
  const step = escalation(await running($), p.model);
  effort = step.step === "effort" ? step.effort : p.effort;
  await showStatus($);
}

export function autoModel(on: On) {
  // A new chat (startup or /clear) asks again; a resume keeps the model it ran on.
  on(
    "classic.SessionStart",
    { source: /^(startup|clear)$/ },
    async ($, e, next) => {
      const started = await next(e);
      if (e.agent_type) return started;
      forgetPlan();
      decided = false;
      takeCompacted();
      dropSwitch(true); // a new chat: nothing stored to pick up
      effort = undefined;
      lastKind = undefined;
      agentEffort.clear();
      await showStatus($);
      return started;
    },
  );

  on("prompt.submit", async ($, e, next) => {
    notePrompt(); // a new turn: a planned auto-compact is stale (auto-compact.ts)
    const replay = replayOf(e);
    const held = await limitPrompt($, e);
    if (held) {
      $.ui.toast(held, { timeoutMs: 10_000 });
      return { drop: held };
    }
    const now = await getMode($);
    // Typed, or started by kit on the user's own click (a band button).
    const typed =
      e.origin.kind === "composer" ||
      e.origin.kind === "bridge" ||
      (e.origin.kind === "plugin" && e.origin.name === "kit");
    if (!typed) {
      flowUntyped();
      const ran = await next(e);
      // A real untyped turn (a side session's task, a peer's message) means the chat runs
      // already: a later typed prompt is no session start, so it gets no first-model question.
      // A dropped prompt or a hidden notice (isMeta) starts no turn.
      if (ran.drop === undefined && !e.isMeta) decided = true;
      replayDropped(replay, ran.drop);
      if (ran.drop !== undefined) promptGone(e);
      return ran;
    }
    const compacted = takeCompacted();
    const sorted = await kindOf($, e.text);
    const kind = sorted ?? "routine"; // unsorted: no ground for a model question after a compact
    // The profile picks the model and effort; flow (flow.ts) the workflow. Neither needs the
    // other.
    if (now !== "off") await profilePick($, now, kind, e.text, !!replay, compacted && !!sorted);
    const notes = [await flowPrompt($, e.text, kind)].filter(
      (n): n is string => n !== undefined,
    );
    const ran = await next(
      notes.length ? { ...e, context: [...(e.context ?? []), ...notes] } : e,
    );
    replayDropped(replay, ran.drop);
    if (ran.drop !== undefined) promptGone(e);
    return ran;
  });

  // A streaming event: the hook is a generator that forwards the chunks beneath.
  on("turn.step", async function* ($, e, next) {
    const stopped = await limitStep($, e); // the plan limit is nearly used up
    if (stopped) return stopped;
    let step = e;
    const isOn = (await getMode($)) !== "off";
    if (e.agentId) {
      const own = agentEffort.get(e.agentId);
      if (isOn && own && e.effort !== undefined) step = { ...e, effort: own };
    } else {
      // A profile picks the effort; with it off the band's effort holds, if one is set.
      const model = isOn ? ((await override($)) ?? e.model) : e.model;
      const want = isOn ? effort : await effortLock($);
      const level = want && e.effort !== undefined ? want : e.effort;
      step = { ...e, model, effort: level };
    }
    return yield* next(step);
  });

  on("agent.spawn", async ($, e, next) => {
    const now = await getMode($);
    if (now === "off" || e.fork) return spawnRecorded($, e, await next(e));
    const isEngine = e.provider.plugin === "engine";
    const known = agentKind(e.subagentType);
    // A plugin's or user's agent keeps its own definition unless kit knows its work.
    if (!isEngine && !known) return spawnRecorded($, e, await next(e));
    const kind = known ?? (await kindOf($, e.prompt)) ?? "routine";
    const p = pick(await getPlan($), now, kind);
    const spawned = await next(
      isEngine && !e.model ? { ...e, model: p.model } : e,
    );
    const own = subagentEffort(askedEffort(e.tool_use_id), p.effort);
    if (spawned.agentId && own) agentEffort.set(spawned.agentId, own);
    return spawnRecorded($, e, spawned);
  });

  agentCalls(on);

  on("command.run", { command: "mode" }, async ($, e) => {
    const arg = e.args.trim().toLowerCase();
    const [head, value = ""] = arg.split(/\s+/);
    if (head === "plan") return { text: await planCommand($, value) };
    if (head === "model") return { text: await lockCommand($, value) };
    if (isMode(arg)) {
      await setMode($, arg);
      return { text: `kit profile: ${profileName(arg)}.` };
    }
    const now = await getMode($);
    return {
      text: `kit profile: ${profileName(now)}, model ${await lockName($)}, plan ${await planName($)}. Pick one: /mode ${[...PROFILES, "off"].join("|")}, /mode model auto|<model>, or /mode plan auto|pro|max`,
    };
  });
}
