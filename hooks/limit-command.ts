import type { CommandSpec, EngineInterface } from "claude-code";

import {
  getHold, limitInfo, limitPaused, resumeNow, setLimit, setWarm,
} from "./limit-guard";
import { type Warm, warmShown } from "./limit-policy";
import { planCompact } from "./auto-compact";
import { hasKept, keptCount, sendingNow } from "./limit-queue";

export const limitCommand: CommandSpec = {
  name: "limit",
  description: "Control kit's plan-limit pause",
  argumentHint: "[status|on|off|resume]",
  immediate: true,
};

const WARM = { off: "Off", auto: "Auto", warm: "Warm", compact: "Warm + compact" } as const;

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
  const on = arg === "on" || arg === "pause"; // "pause" is the earlier word for on
  if (on || arg === "off") {
    await setLimit($, on);
    // Off ends a pause and retries what a failed send left behind.
    if (!on && hasKept()) {
      const what = keptCount() ? prompts(keptCount()) : "the continue prompt";
      return `limit button: Off; sending ${what}.`;
    }
  } else if (arg && arg !== "status") {
    return "Usage: /limit [status|on|off|resume]; keep warm is /warm [on|off|compact]";
  }
  const hold = await getHold($);
  const info = await limitInfo($);
  const n = keptCount();
  const parts = [
    hold.limit ? "Limit on" : "Limit off",
    info,
    /queued|kept/.test(info) ? "" : `${n} kept`,
    `warm button: ${WARM[warmShown(hold)]}`,
  ];
  return (
    `limit button: ${parts.filter(Boolean).join(" · ")}.` +
    (on ? " Limit pauses near the 5-hour limit, not at once." : "")
  );
}

// /warm: on keeps the cache warm, compact also compacts a large context first, off stops both;
// bare, it toggles between off and warm.
export async function warmCommandRun($: EngineInterface, args: string) {
  const arg = args.trim().toLowerCase();
  const now = (await getHold($)).warm;
  const next: Warm =
    arg === "compact"
      ? "compact"
      : arg === "on"
        ? now === "compact" ? "compact" : "warm"
        : arg === "off" || now !== "off"
          ? "off"
          : "warm";
  await setWarm($, next);
  if (next === "compact") await planCompact($); // the turn that just ended counts
  if (next === "off") return "Keep warm off.";
  return (
    "Keep warm on: after 50 idle minutes a tiny request renews the prompt cache" +
    (next === "compact" ? "; a context over the threshold is compacted first." : ".")
  );
}
