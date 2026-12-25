import type { CommandSpec, EngineInterface } from "claude-code";

import { limitInfo, limitPaused, resumeNow, setLimit } from "./limit-guard";
import { getHold, setWarm } from "./limit-hold";
import { type Limit, LIMITS, type Warm, WARMS } from "./limit-policy";
import { planCompact } from "./auto-compact";
import { hasKept, keptCount, sendingNow } from "./limit-queue";

export const limitCommand: CommandSpec = {
  name: "limit",
  description: "Control kit's plan-limit pause",
  argumentHint: "[status|auto|on|off|resume]",
  immediate: true,
};

const LIMIT_SAYS: Partial<Record<Limit, string>> = {
  auto:
    " Near the 5-hour limit running work pauses and goes on after the reset; what you type " +
    "goes through.",
  on:
    " Limit pauses near the 5-hour limit, not at once; what you type then is kept and sent " +
    "after the reset.",
};
const WARM: Record<Warm, string> = {
  auto: "Auto",
  warm: "Warm",
  compact: "Warm + compact",
  off: "Off",
};
const WARM_SAYS: Record<Warm, string> = {
  auto: "Keep warm auto: while a turn runs, work is open or a question waits on you",
  warm: "Keep warm on: whenever this chat is idle",
  compact:
    "Keep warm on: whenever this chat is idle; a context over the threshold is compacted " +
    "first, unless a question waits on you",
  off: "Keep warm off.",
};

const prompts = (n: number) => `${n} kept prompt${n === 1 ? "" : "s"}`;

// Never waits on the replay: it starts once this command has answered. The answers carry no
// "kit:" prefix, the engine puts the plugin name before a command's text.
export async function limitCommandRun($: EngineInterface, args: string) {
  const arg = args.trim().toLowerCase();
  if (arg === "resume") {
    if (sendingNow() && !limitPaused())
      return "a send is already under way; /limit status shows what is left.";
    const wasPaused = limitPaused();
    if (await resumeNow($)) return "resuming; what was kept is sent now.";
    return wasPaused ? "the pause ended; nothing was kept." : "nothing to resume.";
  }
  // "pause" is the earlier word for on.
  const set = arg === "pause" ? "on" : LIMITS.find((l) => l === arg);
  if (set) {
    await setLimit($, set);
    // Off ends a pause and retries what a failed send left behind.
    if (set === "off" && hasKept()) {
      const what = keptCount() ? prompts(keptCount()) : "the continue prompt";
      return `limit button: Off; sending ${what}.`;
    }
  } else if (arg && arg !== "status") {
    return "Usage: /limit [status|auto|on|off|resume]; keep warm is /warm [auto|on|compact|off]";
  }
  const hold = await getHold($);
  const info = await limitInfo($);
  const n = keptCount();
  const parts = [
    `Limit ${hold.limit}`,
    info,
    /queued|kept/.test(info) ? "" : `${n} kept`,
    `warm button: ${WARM[hold.warm]}`,
  ];
  const says = (set && LIMIT_SAYS[set]) ?? "";
  return `limit button: ${parts.filter(Boolean).join(" · ")}.${says}`;
}

// /warm: a mode of the Warm button by name, `on` for warm (Compact stays Compact); bare, it
// toggles between auto and warm.
export async function warmCommandRun($: EngineInterface, args: string) {
  const arg = args.trim().toLowerCase();
  const now = (await getHold($)).warm;
  const warming = now === "warm" || now === "compact";
  const next: Warm | undefined =
    arg === "on"
      ? now === "compact" ? "compact" : "warm"
      : arg
        ? WARMS.find((w) => w === arg)
        : warming ? "auto" : "warm";
  if (!next) return "Usage: /warm [auto|on|compact|off]";
  await setWarm($, next);
  if (next === "compact") await planCompact($); // the turn that just ended counts
  if (next === "off") return WARM_SAYS.off;
  return `${WARM_SAYS[next]}. After 50 idle minutes a tiny request renews the prompt cache.`;
}
