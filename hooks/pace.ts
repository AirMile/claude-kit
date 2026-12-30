import type { Family, Meters, Window } from "./delegate-policy";
import { ahead, gptRefusal, reserveRefusal, runCost } from "./gpt-limits";

// On Claude Max: who gives a review below V3 or a blind second plan. Both plans have a week of
// their own, so the one whose use runs least ahead of the time gone by takes the work: Sol when
// ChatGPT is behind Claude's Fable week, else a fresh Fable, else Opus (Fable's own week does not
// count it). A heavy review goes to Astra while ChatGPT is far behind its week. The last part of
// ChatGPT's windows stays free for V3 reviews. Pure: delegate-policy.ts asks, meters in, a pick out.

export const PACE = {
  lead: 10, // points ahead of the week from which a plan takes no more of this work
  spare: 15, // points ChatGPT must be behind its week before a heavy review runs on Astra
  full: 95, // a Fable week this far used takes nothing more
} as const;

export type PaceInput = {
  heavy: boolean; // the review of a V2 task
  gptOut?: string; // why GPT is out whatever its meters say (off, Codex missing)
  gpt?: Meters;
  has: (family: Family) => boolean; // the family is in Codex's catalog
  claude?: Meters;
  fable?: number; // percent of the weekly Fable limit; its week resets with Claude's own
  now: number;
};
export type ClaudeEyes = { to: "fable" | "opus"; why: string };
export type PacePick = ClaudeEyes | { to: "astra" | "sol"; why: string };

const read = (w: Window | undefined) => Number.isFinite(w?.pct);
const points = (n: number) => {
  const r = Math.round(n);
  return r > 0 ? `${r} ahead of` : r < 0 ? `${-r} behind` : "level with";
};

// How far Fable's week runs ahead; Claude's whole week stands in for a missing Fable figure.
function fableLead(i: PaceInput): { pct: number; lead: number } | undefined {
  const week = i.claude?.seven_day;
  if (!week?.resetsAt) return undefined;
  const used = i.fable ?? week.pct;
  return { pct: used, lead: ahead({ ...week, pct: used }, i.now) };
}

// The Claude side alone: for GPT's own code, or when GPT cannot take it.
export function claudeEyes(i: PaceInput): ClaudeEyes {
  if (i.fable !== undefined && i.fable >= PACE.full)
    return { to: "opus", why: `Fable's week is at ${Math.round(i.fable)}%` };
  const f = fableLead(i);
  if (!f) return { to: "fable", why: "Claude's week could not be read" };
  const why = `Fable's week is ${points(f.lead)} the time gone by`;
  return { to: f.lead > PACE.lead || f.pct >= PACE.full ? "opus" : "fable", why };
}

export function pacePick(i: PaceInput): PacePick {
  const claude = claudeEyes(i);
  const week = i.gpt?.seven_day;
  const out =
    i.gptOut ??
    // both windows, and when the week resets: a half-read meter shows room that may not be there
    (!week?.resetsAt || !read(week) || !read(i.gpt?.five_hour)
      ? "ChatGPT's limits could not be read"
      : undefined) ??
    gptRefusal(i.gpt!, i.now, runCost("review", "sol"));
  if (out) return { ...claude, why: `${out}; ${claude.why}` };
  const lead = ahead(week, i.now);
  const mine = `ChatGPT's week is ${points(lead)} the time gone by`;
  const kept = (f: Family) =>
    reserveRefusal(i.gpt!, i.now, runCost("review", f), "V3 reviews");
  if (i.heavy && lead <= -PACE.spare && i.has("astra") && !kept("astra"))
    return { to: "astra", why: `a heavy review, and ${mine}` };
  if (!i.has("sol"))
    return { ...claude, why: `no sol model in Codex's catalog; ${claude.why}` };
  const full = kept("sol");
  if (full) return { ...claude, why: `${full}; ${claude.why}` };
  const f = fableLead(i);
  // Fable out of room itself: Sol needs only its own room, not less use than Fable
  if (lead <= PACE.lead && (claude.to === "opus" || (f && lead < f.lead)))
    return { to: "sol", why: `${mine}, ${claude.why}` };
  return { ...claude, why: `${claude.why}, ${mine}` };
}
