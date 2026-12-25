import type { EngineInterface } from "claude-code";

import { planCompact, warmPressed } from "./auto-compact";
import { setLimit } from "./limit-guard";
import { getHold, setWarm } from "./limit-hold";
import { type Hold, type Limit, LIMITS, type Warm, WARMS } from "./limit-policy";

// The band's Limit and Warm buttons (kit-band.tsx): each press shows the next mode at once, and
// the one the button rests on is set a second later. So a mode that is only passed through does
// nothing: Limit's Off would end a pause and send the kept prompts, Warm's Compact could start
// a compact.

export type Switch = keyof Hold;

export const LIMIT_LABEL: Record<Limit, string> = {
  auto: "⏸ Auto",
  on: "⏸ On",
  off: "⏸ Off",
};
export const WARM_LABEL: Record<Warm, string> = {
  auto: "♨ Auto",
  warm: "♨ Warm",
  compact: "♨ Compact",
  off: "♨ Off",
};
export const LIMIT_NOTE: Record<Limit, string> = {
  auto: "near the 5-hour limit running work waits for the reset; what you type goes through",
  on: "near the 5-hour limit everything waits; what you type is kept and sent at the reset",
  off: "nothing waits; ends a pause and sends what was kept",
};
export const WARM_NOTE: Record<Warm, string> = {
  auto: "kept warm only while more is coming: a running turn, background work, a question to you",
  warm: "kept warm whenever this chat is idle, up to a day",
  compact: "as Warm, but a large context is first summarized, after 50 idle minutes (not while a question waits on you)",
  off: "never kept warm",
};

const REST_MS = 1000;

type Press = {
  change: Partial<Hold>;
  timer?: ReturnType<EngineInterface["clock"]["after"]>;
};
const picks: Partial<Record<Switch, Press>> = {}; // pressed, not set yet

// What the buttons show: the chat's modes, with a press that is still to be set over them.
export const shownHold = (hold: Hold): Hold => ({
  ...hold,
  ...picks.limit?.change,
  ...picks.warm?.change,
});

function after<T>(modes: readonly T[], mode: T): T {
  return modes[(modes.indexOf(mode) + 1) % modes.length] as T;
}

// A press: `hold` is the chat's as drawn; `say` tells the new mode in a toast, for a terminal,
// where the legend needs a pointer.
export function pressSwitch(
  $: EngineInterface,
  which: Switch,
  hold: Hold,
  say: boolean,
) {
  const now = shownHold(hold);
  const pick: Press = {
    change:
      which === "limit"
        ? { limit: after(LIMITS, now.limit) }
        : { warm: after(WARMS, now.warm) },
  };
  if (which === "warm") warmPressed();
  picks[which]?.timer?.cancel();
  picks[which] = pick;
  pick.timer = $.clock.after(REST_MS, async () => {
    if (picks[which] !== pick) return;
    try {
      await setModes($, pick.change);
      if (say) $.ui.toast(`kit: ${noteOf(pick.change)}`);
    } finally {
      if (picks[which] === pick) delete picks[which];
      $.ui.invalidate("ui.render");
    }
  });
  $.ui.invalidate("ui.render");
}

function noteOf({ limit, warm }: Partial<Hold>): string {
  if (limit) return `Limit ${LIMIT_LABEL[limit]}: ${LIMIT_NOTE[limit]}`;
  return warm ? `Cache ${WARM_LABEL[warm]}: ${WARM_NOTE[warm]}` : "";
}

// Back on the mode the chat already has: nothing to set, but a compact is planned again.
async function setModes($: EngineInterface, { limit, warm }: Partial<Hold>) {
  const hold = await getHold($);
  if (limit && limit !== hold.limit) await setLimit($, limit);
  if (warm && warm !== hold.warm) await setWarm($, warm);
  if (warm === "compact") await planCompact($); // the turn that just ended counts
}

// This chat was left (/clear, /resume): a press in it is not for the next one.
export function dropPicks() {
  for (const which of ["limit", "warm"] as const) {
    picks[which]?.timer?.cancel();
    delete picks[which];
  }
}
