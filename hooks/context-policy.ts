// When the main chat compacts itself, pure: only while the chat's Warm switch reads Compact
// (limit-policy.ts), once the chat has sat idle after a turn that ended (not held, no background
// work) and asked the user nothing, with the context at or above half the window capped at an absolute limit, and not
// within a few turns of the last compaction. It waits as long as keep warm does before its
// first ping: the details stay as long as the prompt cache lives, the compact reads that cache
// just before its hour is over, and keep warm then renews a small context instead of a large
// one. Once the hour is over (a laptop that slept) the summary would pay the full context for
// nobody, so it does not run. auto-compact.ts wires it; the ledger of compactions lets the
// threshold be tuned from data.

import { CACHE_LIFE_MS, PING_EVERY_MS } from "./limit-policy";

export const SHARE = 0.5;
export const ABSOLUTE = 160_000;
export const COOLDOWN_TURNS = 3;
export const LEDGER_CAP = 50;

export type Boundary = "done" | "waiting";
// Inside the cache's hour, where keep-warm would ping; the same for both kinds of boundary.
export const IDLE_MS = PING_EVERY_MS;

// The prompt cache written at `since` has expired: compacting now would read it all uncached.
export const isCold = (since: number, now: number): boolean =>
  now - since >= CACHE_LIFE_MS;

// What a turn's end is: no boundary when it goes on (a hold) or work still runs in the background.
export function boundaryOf(i: {
  goesOn: boolean;
  closed: boolean;
  question: boolean;
}): Boundary | null {
  if (i.goesOn) return null;
  return i.closed && !i.question ? "done" : "waiting";
}

export const threshold = (window: number): number =>
  window > 0 ? Math.min(window * SHARE, ABSOLUTE) : ABSOLUTE;

export type Decision = {
  compact: boolean;
  reason: "off" | "no boundary" | "question" | "no reading" | "cooldown" | "below" | "over";
};

export function shouldCompact(i: {
  on: boolean;
  boundary: boolean;
  asks?: boolean; // a question waits on the user: its details must stay
  used: number;
  window: number;
  turn: number;
  lastCompactTurn: number | undefined;
}): Decision {
  if (!i.on) return { compact: false, reason: "off" };
  if (!i.boundary) return { compact: false, reason: "no boundary" };
  if (i.asks) return { compact: false, reason: "question" };
  if (!(i.used > 0)) return { compact: false, reason: "no reading" };
  if (
    i.lastCompactTurn !== undefined &&
    i.turn - i.lastCompactTurn < COOLDOWN_TURNS
  )
    return { compact: false, reason: "cooldown" };
  return i.used >= threshold(i.window)
    ? { compact: true, reason: "over" }
    : { compact: false, reason: "below" };
}

// The answer waits on the user: a question mark at the end, past closing markdown, quotes,
// brackets, emoji and a short parenthetical such as "(ja/nee)"; a closing parenthetical that
// is itself a question ("(Zal ik ook committen?)") counts too.
export function endsOnQuestion(text: string | undefined): boolean {
  // Only the tail matters, and a bounded input keeps the patterns below linear enough.
  let t = (text ?? "").slice(-200).trim();
  for (let prev = ""; prev !== t;) {
    prev = t;
    const aside = /\s*\(([^()\n]{0,80})\)$/.exec(t);
    if (aside?.[1]?.trim().endsWith("?")) return true;
    t = t
      .replace(/\s*\([^()\n]{0,40}\)$/, "")
      .replace(
        /[\s*_`"'\u201d\u2019)\]\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F\u200D]+$/u,
        "",
      );
  }
  return t.endsWith("?");
}

// The host refused because the user already started the next turn: skip, try at the next boundary.
export const isBusy = (err: unknown): boolean =>
  /turn is running/i.test(String(err));

// One completed compaction. `kit`: started by this policy; before/after: native token counts,
// absent when core gave none (a reused precomputed summary).
export type Row = {
  at: number;
  trigger: string;
  kit: boolean;
  before?: number;
  after?: number;
  notes?: Restored; // what kit put back after the summary (compaction.ts)
};

// kit's notes after a compaction: put back, shortened, or unreadable (an earlier copy stayed).
export type Restored = { restored: string[]; cut: string[]; failed: string[] };

export const addRow = (rows: readonly Row[], row: Row): Row[] =>
  [...rows, row].slice(-LEDGER_CAP);

const k = (n: number | undefined) =>
  n === undefined ? "?" : `${Math.round(n / 1000)}k`;

export function ledgerText(rows: readonly Row[], max = 5): string {
  if (!rows.length) return "no compactions recorded yet";
  return [...rows]
    .reverse()
    .slice(0, max)
    .map(
      (r) =>
        `${new Date(r.at).toISOString().slice(0, 16).replace("T", " ")} ` +
        `${r.kit ? "kit" : r.trigger} ${k(r.before)} → ${k(r.after)}` +
        (r.notes
          ? ` · restored: ${r.notes.restored.join(", ") || "none"}` +
            (r.notes.cut.length ? ` · shortened: ${r.notes.cut.join(", ")}` : "") +
            (r.notes.failed.length ? ` · unreadable: ${r.notes.failed.join(", ")}` : "")
          : ""),
    )
    .join("\n");
}
