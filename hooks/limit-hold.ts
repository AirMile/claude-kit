import type { EngineInterface } from "claude-code";

import { syncHold, warmHold } from "./keep-warm";
import {
  DEFAULT_HOLD,
  type Hold,
  holdOf,
  type Warm,
  withHold,
} from "./limit-policy";

// This chat's two settings, Limit and Warm (limit-policy.ts), kept in $.store per session id.
// limit-guard.ts pauses by the first, keep-warm.ts follows the second (syncHold).

const HOLD_KEY = "limitHold";
let hold: Hold = DEFAULT_HOLD;
let holdFor: string | null | undefined; // the session `hold` belongs to; undefined: not read

async function sessionId($: EngineInterface): Promise<string | null> {
  try {
    return await $.session.id();
  } catch {
    return null; // no session id: the hold lives in memory only
  }
}

// Read from $.store when the session changes (a new chat, a reload). True when it was read now.
async function readSession($: EngineInterface): Promise<boolean> {
  const id = await sessionId($);
  if (id === holdFor) return false;
  holdFor = id;
  const stored = id
    ? await $.store.get(HOLD_KEY).catch(() => undefined)
    : undefined;
  hold = id ? holdOf(stored, id) : DEFAULT_HOLD;
  syncHold($, hold);
  return true;
}

export async function getHold($: EngineInterface): Promise<Hold> {
  // A failed ping put Warm back on Auto: stored, and nothing kept is sent for it.
  if (!(await readSession($)) && hold.warm !== warmHold().warm)
    await storeHold($, { ...hold, warm: warmHold().warm });
  return hold;
}

async function storeHold($: EngineInterface, next: Hold) {
  hold = next;
  syncHold($, next);
  if (holdFor) {
    const stored = await $.store.get(HOLD_KEY).catch(() => undefined);
    await $.store
      .set(HOLD_KEY, withHold(stored, holdFor, next))
      .catch(() => {});
  }
  $.ui.invalidate("ui.render");
}

// Set by hand: on this chat, also right after a /clear that nothing has read yet.
export async function changeHold($: EngineInterface, change: Partial<Hold>) {
  await getHold($); // a failed ping's Auto counts too
  await storeHold($, { ...hold, ...change }); // `hold` as it is now: both can change at once
}

export async function setWarm($: EngineInterface, warm: Warm) {
  await changeHold($, { warm });
}
