import type { CommandSpec, EngineInterface } from "claude-code";

import {
  DEFAULT_HOLD,
  type Hold,
  wantsPing,
} from "./limit-policy";

// Keeps this chat's prompt cache warm: after 50 idle minutes (the cache lives an hour) a
// tiny fork of the chat ("reply with only ok") reads the whole cached prefix again, which
// renews it. Each ping costs a cache read of the context, never zero. When, the chat's Limit and
// Warm settings decide (limit-hold.ts mirrors them here with syncHold; wantsPing in
// limit-policy.ts). Auto needs to know whether something is still to come: a turn that runs
// (noteTurnStart to noteTurnEnd; a question card or a permission prompt holds it open), or one
// that ended with background work, a wake-up or a question to the user (noteStop).

export const warmCommand: CommandSpec = {
  name: "warm",
  description: "Keep this chat's prompt cache warm while it is idle (auto/on/compact/off)",
  argumentHint: "[auto|on|compact|off]",
  immediate: true,
};

const PING_PROMPT =
  "Keep-alive ping from the kit plugin to keep this chat's prompt cache warm. " +
  "Reply with only: ok";
const TICK_MS = 5 * 60_000; // a ping lands within 55 idle minutes

type Timer = ReturnType<EngineInterface["clock"]["after"]>;

let hold: Hold = DEFAULT_HOLD; // this chat's, set by limit-hold.ts
let openWork = false;
let running = false; // a main-chat turn runs
let asks = false; // the last answer ended on a question to the user
let lastTurn = 0; // when the chat last ended a turn
let pauseUntil: number | null = null; // set while limit-guard holds the chat
let pauseRefused = false; // a ping during the pause hit the limit: no more
let lastActive = 0; // when the chat last made a request
let pings = 0;
let pinging = false; // a ping's own turn end is not the chat's
let ticker: Timer | null = null;
// When auto-compact.ts's planned compact fires; null when none is planned or it is over.
let compactAt: number | null = null;

// A compact is planned for `at`, or (null) the one planned for `was` fired and is over. A
// cancelled plan stays until its timer fires: by then the user was back, or a ping still fits.
export function noteCompactPlan(at: number | null, was?: number) {
  if (at !== null) compactAt = at;
  else if (compactAt === was) compactAt = null;
}

// A response arrived (session.measure): the cache was just renewed.
export async function noteActive($: EngineInterface) {
  lastActive = await $.clock.now();
}

// A main-chat turn starts, which answers whatever the last one asked.
export async function noteTurnStart($: EngineInterface) {
  if (pinging) return;
  running = true;
  asks = false;
  lastTurn = await $.clock.now();
  ensureTicker($);
}

// It ended, whatever the reason (turn.complete): an aborted one raises no Stop.
export function noteTurnEnd() {
  if (!pinging) running = false;
}

// This chat was left (/clear, /resume): nothing of it is still to come.
export function resetWarm() {
  running = openWork = asks = false;
}

// The last answer waits on the user: auto-compact.ts then leaves the context whole.
export const waitsOnUser = () => asks;

// A main-chat turn ended (classic.Stop): is work still open that will wake it, or does its
// answer end on a question?
export async function noteStop(
  $: EngineInterface,
  open: boolean,
  question: boolean,
) {
  if (pinging) return;
  lastTurn = await $.clock.now();
  openWork = open;
  asks = question;
  if (open || question) ensureTicker($);
}

export const warmHold = () => hold;

// Auto starts the ticker with a turn (noteTurnStart), Warm and Compact at once.
export function syncHold($: EngineInterface, next: Hold) {
  hold = next;
  if (next.warm === "warm" || next.warm === "compact") ensureTicker($);
}

export function warmForPause($: EngineInterface, until: number) {
  pauseUntil = until;
  pauseRefused = false;
  ensureTicker($);
}

export function endPauseWarm() {
  pauseUntil = null;
}

// How often the cache was kept warm, on the band's Warm button; empty before the first ping.
export const warmInfo = () => (pings ? ` ♨×${pings}` : "");

function ensureTicker($: EngineInterface) {
  if (!ticker) ticker = $.clock.every(TICK_MS, () => void tick($));
}

async function tick($: EngineInterface) {
  const now = await $.clock.now();
  lastActive ||= now; // no request or turn yet since a reload: count from here
  lastTurn ||= now;
  const state = {
    hold,
    openWork,
    running,
    asks,
    pauseUntil,
    pauseRefused,
    lastTurn,
    lastActive,
    compactDue: compactAt !== null,
  };
  if (pinging || !wantsPing(state, now)) return;
  pinging = true;
  const r = await $.model
    .fork({ prompt: PING_PROMPT })
    .catch(() => null)
    .finally(() => (pinging = false));
  if (r?.isAnswered) {
    lastActive = now;
    pings += 1;
  } else if (r?.reason === "api-error") {
    // The limit (or the API) refused it: retrying every 5 minutes would not help.
    // Auto rests until the next turn, and Warm and Compact drop back to it; limit-hold.ts
    // sees that and stores it.
    if (pauseUntil !== null) pauseRefused = true;
    else {
      resetWarm();
      if (hold.warm === "warm" || hold.warm === "compact") {
        hold = { ...hold, warm: "auto" };
        $.ui.toast("kit: keep warm is back on Auto, a ping failed (api error).");
      }
    }
  }
  $.ui.invalidate("ui.render");
}
