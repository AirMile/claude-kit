import type { EngineInterface } from "claude-code";

import {
  displayName,
  type Effort,
  family,
  included,
  isEffort,
  modelOf,
  type Kind,
  modelsFor,
  offersSwitch,
  pick,
  type Profile,
  switchOf,
  withSwitch,
} from "./model-policy";
import { getPlan } from "./plan";

// What is set beside the profile: the model main requests are rewritten to once auto-model.ts
// or the band switched away from the session's own (kept in $.store per session id, so a mod
// reload or restart keeps it), an effort locked from the band and a model locked for every chat
// (both kept until unlocked).

const SWITCH_KEY = "switches";
const LOCK_KEY = "effortLock";
const MODEL_LOCK_KEY = "modelLock";

let chosen: string | undefined; // the model main requests are rewritten to
let base: string | undefined; // the session's model when `chosen` was picked
let restored = false; // this session's stored switch was looked up
let compacted = false; // the main chat was compacted between turns and no prompt came since
let lock: Effort | null | undefined; // undefined: not read yet; null: none

// A completed main-chat compaction (compaction.ts). One that core started itself (`auto`) falls
// inside a turn: its work goes on, and the context may be full again by the next prompt.
export function noteCompacted(trigger: string) {
  if (trigger !== "auto") compacted = true;
}

// Whether this is the first prompt since such a compaction; asking uses it up, and so does a
// turn that starts (auto-compact.ts) or the chat's end (register.tsx).
export function takeCompacted(): boolean {
  const was = compacted;
  compacted = false;
  return was;
}

// Drops the switch in memory; a new chat (`fresh`) also has nothing stored to pick up.
export function dropSwitch(fresh: boolean) {
  chosen = undefined;
  base = undefined;
  if (fresh) restored = true;
}

// The model main requests go to instead of the session's: none once the user picked
// another model by hand, or while the plan no longer includes the switched one.
export async function override(
  $: EngineInterface,
): Promise<string | undefined> {
  await restoreSwitch($);
  if (!chosen || (await $.session.model()) !== base) return undefined;
  return included(await getPlan($), chosen) ? chosen : undefined;
}

// The model main requests really go to.
export async function running($: EngineInterface): Promise<string> {
  return (await override($)) ?? (await $.session.model());
}

// Main requests go to `model` from now on (none when it is the session's own).
export async function switchTo($: EngineInterface, model: string) {
  const have = await $.session.model();
  const isOwn = family(model) === family(have);
  chosen = isOwn ? undefined : model;
  base = isOwn ? undefined : have;
  restored = true;
  try {
    const id = await $.session.id();
    const stored = await $.store.get(SWITCH_KEY);
    const s = chosen && base ? { chosen, base } : undefined;
    await $.store.set(SWITCH_KEY, withSwitch(stored, id, s));
  } catch {
    // Not kept across a reload, but this chat still switches.
  }
}

// The first look after a mod reload or restart picks this session's stored switch back up.
// True when it did.
export async function restoreSwitch($: EngineInterface): Promise<boolean> {
  if (restored) return false;
  restored = true;
  if (chosen) return false;
  try {
    const stored = await $.store.get(SWITCH_KEY);
    const saved = switchOf(stored, await $.session.id());
    if (!saved) return false;
    chosen = saved.chosen;
    base = saved.base;
    return true;
  } catch {
    return false; // nothing stored or no session id: the session's own model
  }
}

// The band's effort, with Auto off: every main request runs at it until set to Default.
export async function effortLock(
  $: EngineInterface,
): Promise<Effort | undefined> {
  if (lock === undefined) {
    const stored = await $.store.get(LOCK_KEY).catch(() => undefined);
    lock = isEffort(stored) ? stored : null;
  }
  return lock ?? undefined;
}

export async function setEffortLock(
  $: EngineInterface,
  level: Effort | undefined,
) {
  lock = level ?? null;
  const saved = level ? $.store.set(LOCK_KEY, level) : $.store.delete(LOCK_KEY);
  await saved.catch(() => {});
}

// The model family every new chat runs on while a profile picks the effort. Read fresh, as
// another chat may have set it; none while the plan does not include it.
export async function modelLock(
  $: EngineInterface,
): Promise<string | undefined> {
  const stored = await $.store.get(MODEL_LOCK_KEY).catch(() => undefined);
  if (typeof stored !== "string") return undefined;
  return modelOf(await getPlan($), stored) ? stored : undefined;
}

export async function setModelLock(
  $: EngineInterface,
  name: string | undefined,
) {
  const saved = name
    ? $.store.set(MODEL_LOCK_KEY, name)
    : $.store.delete(MODEL_LOCK_KEY);
  await saved.catch(() => {});
}

// Moves this chat to the locked model. A later pick by hand (/model) wins, as over any switch.
// True when a lock holds.
export async function applyModelLock($: EngineInterface): Promise<boolean> {
  const name = await modelLock($);
  const model = name && modelOf(await getPlan($), name);
  if (!model) return false;
  await switchTo($, model);
  return true;
}

// Clears or compacts as the person's own command; false, with a toast, when it could not
// now. $.prompt.submit refuses a text that starts with "/" (the host wants $.command.run), and
// $.session.compact is missing in a headless session (the desktop app). During a turn the line
// goes into the prompt box instead, for the person to send.
export async function reset(
  $: EngineInterface,
  way: "compact" | "clear",
): Promise<boolean> {
  try {
    await $.command.run({ command: way });
    return true;
  } catch (err) {
    if (/turn is running/i.test(String(err))) {
      const filled = await $.prompt
        .fill({ text: `/${way}` })
        .then(() => true, () => false);
      if (filled) {
        $.ui.toast(`kit: /${way} is in the prompt box, send it when this turn ends`);
        return false;
      }
    }
    $.ui.toast(`kit: could not ${way} (${String(err).replace(/^.*?kit: /, "")})`);
    return false;
  }
}

// The first prompt's model question, when the profile picks `want` and the session runs
// another. A session that already has turns (a resume, a mod reload) keeps its model without
// asking. True when it asked.
export async function askFirstModel(
  $: EngineInterface,
  want: string,
): Promise<boolean> {
  if ((await $.session.turns()) > 1) return false;
  return askModel($, want);
}

// The first prompt after a compaction: the context is small then, so another model has little to
// read again without the cache. Asks only when the prompt's own work gives reason to
// (`offersSwitch`) and no model is locked.
export async function askAfterCompact(
  $: EngineInterface,
  profile: Profile,
  kind: Kind,
  text: string,
) {
  if (await modelLock($)) return;
  const want = pick(await getPlan($), profile, kind).model;
  if (offersSwitch(await running($), want, kind, text)) await askModel($, want);
}

// Asks to switch to `want` or another of the plan's models, or to stay on the one running.
// True when it asked.
async function askModel(
  $: EngineInterface,
  want: string,
): Promise<boolean> {
  const have = await running($);
  if (family(want) === family(have)) return false;
  // The plan's models, the suggested one on top; the running one reads "Stay on".
  const models = modelsFor(await getPlan($));
  const ordered = [want, ...models.filter((m) => m !== want)];
  if (!ordered.some((m) => family(m) === family(have))) ordered.push(have);
  const labels = new Map(
    ordered.map((m) => [
      family(m) === family(have)
        ? `Stay on ${displayName(have)}`
        : `Switch to ${displayName(m)}`,
      m,
    ]),
  );
  const answer = await $.ui
    .ask(
      `This task fits ${displayName(want)}. Switch model for this session?`,
      { header: "Model", options: [...labels.keys()] },
    )
    .catch(() => undefined);
  const picked = answer === undefined ? undefined : labels.get(answer);
  if (picked && family(picked) !== family(have)) await switchTo($, picked);
  return true;
}
