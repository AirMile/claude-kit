import type { CommandSpec, EngineInterface } from "claude-code";

import {
  DEFAULT_HOLD,
  type Hold,
  wantsPing,
} from "./limit-policy";

// Keeps this chat's prompt cache warm: after 50 idle minutes (the cache lives an hour) a
// tiny fork of the chat ("reply with only ok") reads the whole cached prefix again, which
// renews it. Each ping costs a cache read of the context, never zero. When, the band's two
// switches decide (limit-guard.ts mirrors them here with syncHold; wantsPing in limit-policy.ts):
// - Limit: while work is open, a plan-limit pause near its reset (limit-guard.ts) or a turn
//   that ended with background work or a wake-up pending (noteStop, from classic.Stop);
// - Warm (or /warm): whenever the chat is idle, until a day without a turn; on Compact a
//   context over the threshold is compacted first (auto-compact.ts), then kept warm.

export const warmCommand: CommandSpec = {
  name: "warm",
  description: "Keep this chat's prompt cache warm while it is idle (on/off/compact)",
  argumentHint: "[on|off|compact]",
  immediate: true,
};

const PING_PROMPT =
  "Keep-alive ping from the kit plugin to keep this chat's prompt cache warm. " +
  "Reply with only: ok";
const TICK_MS = 5 * 60_000; // a ping lands within 55 idle minutes

type Timer = ReturnType<EngineInterface["clock"]["after"]>;

let hold: Hold = DEFAULT_HOLD; // this chat's, set by limit-guard.ts
let openWork = false;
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

// A main-chat turn ended (classic.Stop): is work still open that will wake it?
export async function noteStop($: EngineInterface, open: boolean) {
  if (pinging) return;
  lastTurn = await $.clock.now();
  openWork = open;
  if (open) ensureTicker($);
}

export const warmHold = () => hold;

// Limit starts the ticker once work is open (noteStop, warmForPause); Warm at once.
export function syncHold($: EngineInterface, next: Hold) {
  hold = next;
  if (next.warm !== "off") ensureTicker($);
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
    // Warm drops back to off (Limit stays as it is); limit-guard.ts sees that and stores it.
    if (pauseUntil !== null) pauseRefused = true;
    else {
      openWork = false; // Limit's own pings stop too
      if (hold.warm !== "off") {
        hold = { ...hold, warm: "off" };
        $.ui.toast("kit: keep warm stopped, a ping failed (api error).");
      }
    }
  }
  $.ui.invalidate("ui.render");
}
