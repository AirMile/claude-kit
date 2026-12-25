import type { CommandSpec, EngineInterface, On } from "claude-code";

import {
  addRow,
  IDLE_MS,
  isBusy,
  isCold,
  ledgerText,
  shouldCompact,
  threshold,
  type Boundary,
  type Restored,
  type Row,
} from "./context-policy";

export type { Restored };
import { clean } from "./guard-policy";
import { noteCompactPlan, noteTurnStart, resetWarm, waitsOnUser } from "./keep-warm";
import { pausedTurnStart } from "./limit-flow";
import { limitPaused, limitTurnStart } from "./limit-guard";
import { getHold, setWarm } from "./limit-hold";
import { takeCompacted } from "./model-switch";

// While the chat's Warm switch reads Compact (the band, /warm compact, /kitcompact on), the
// chat compacts itself once it sits idle after a turn (context-policy.ts says when).
// classic.Stop notes the boundary (register.tsx, after flow's verdict); register.tsx's
// turn.complete, the mod's only one, calls afterTurn, which runs /compact outside the hook after
// the boundary's idle wait, unless the prompt cache went cold meanwhile (a laptop that slept).
// keep-warm.ts sends no ping while a compact is planned. compaction.ts records every completed
// compaction in a per-project
// ledger, which /kitcompact shows (/autocompact is Claude Code's own). The earlier per-project
// switch (the "kit:autocompact" key) is no longer read.

const LEDGER = "kit:context-ledger";

export const autoCompactCommand: CommandSpec = {
  name: "kitcompact",
  description:
    "kit: the Warm switch's compact (once the chat sits idle) and the latest compactions",
  argumentHint: "[on | off | status]",
  immediate: true,
};

// `epoch` goes up on anything that makes a planned compact stale: a prompt (also one queued
// while a turn runs), /clear, and every compaction (typing has its own count, `typed`). A boundary counts only when nothing came in
// since its turn started, and a planned compact runs only while the epoch is still the
// boundary's.
let epoch = 0;
let turnEpoch = 0; // the epoch when the current main-chat turn started
// Main-chat turns, counted here: $.session.turns() counts the transcript's user messages and
// drops after a compaction, which would defeat the cooldown.
let mainTurns = 0;
// The last turn's boundary, if it ended at one: its epoch and kind.
let boundary: { epoch: number; kind: Boundary } | null = null;
// `acts` goes up when a main-chat turn starts, on /clear and on every compaction: what ends the
// stretch after a turn in which its boundary can still be planned. `ended` is that boundary.
let acts = 0;
let ended: { kind: Boundary; from: number; acts: number } | null = null;
let lastCompactTurn: number | undefined;
let kitStarted = false; // the next completed compaction is ours
// Edits in the prompt box: one after a compact was planned cancels it. Apart from `epoch`, so a
// draft typed while the turn runs does not void that turn's boundary.
let typed = 0;
// The one pending plan: planning again cancels its timer, and one that already fired sees a
// newer `plans` and stands down.
let plans = 0;
let timer: ReturnType<EngineInterface["clock"]["after"]> | null = null;

export function noteBoundary(kind: Boundary | null) {
  boundary = kind && epoch === turnEpoch ? { epoch, kind } : null;
}

// A main-chat compaction began (compaction.ts): a planned compact must not start a second one.
export function compactionStarted() {
  epoch += 1;
  acts += 1;
}

// The Warm button was pressed (band-modes.ts): a planned compact is void, also in the second
// before the new mode is set. Resting on Compact plans it again.
export function warmPressed() {
  typed += 1;
}

// A prompt came in (auto-model.ts), maybe queued behind the running turn.
export function notePrompt() {
  epoch += 1;
}

// /clear: a fresh chat starts without a boundary, a cooldown or anything to stay warm for.
export function resetAutoCompact() {
  epoch += 1;
  acts += 1;
  boundary = null;
  ended = null;
  lastCompactTurn = undefined;
  resetWarm();
}

const key = (dir: string) => clean(dir).replace(/\/$/, "").toLowerCase();

async function stored<T>(
  $: EngineInterface,
  k: string,
): Promise<Record<string, T>> {
  const v = await $.store.get(k).catch(() => undefined);
  return v && typeof v === "object" ? { ...(v as Record<string, T>) } : {};
}

async function isOn($: EngineInterface): Promise<boolean> {
  return (await getHold($)).warm === "compact";
}

async function rowsFor($: EngineInterface, dir: string): Promise<Row[]> {
  const v = (await stored<Row[]>($, LEDGER))[key(dir)];
  return Array.isArray(v) ? v : [];
}

// A main-chat turn that the model answered has ended (register.tsx): compact when the policy says so.
export async function afterTurn($: EngineInterface): Promise<void> {
  const noted = boundary;
  boundary = null;
  ended = null;
  if (noted === null || noted.epoch !== epoch) return;
  ended = { kind: noted.kind, from: await $.clock.now(), acts };
  await planCompact($);
}

// Plans the compact for the last turn's boundary: at that turn's end, and again when the Warm
// switch is put on Compact afterwards (the band, /warm compact, /kitcompact on), as long as no
// turn or compaction came since. The wait counts from the turn's end either way.
export async function planCompact($: EngineInterface): Promise<void> {
  const typedAt = typed; // typing from here on, also during the reads below, cancels
  const planned = epoch;
  const last = ended;
  if (last === null || last.acts !== acts || limitPaused()) return;
  const dir = await $.session.root().catch(() => undefined);
  if (!dir) return;
  const usage = await $.session.usage().catch(() => undefined);
  const turn = mainTurns;
  const used = usage?.context.tokens ?? 0;
  const window = usage?.context.window ?? 0;
  const d = shouldCompact({
    on: await isOn($),
    boundary: true,
    asks: waitsOnUser(), // kept warm whole instead, until the user answers
    used,
    window,
    turn,
    lastCompactTurn,
  });
  if (!d.compact) return;
  // Outside the hook, after the idle wait: $.command.run rejects inside a hook the turn waits
  // on. When it fires, everything is checked again after the last await: a prompt, a turn, /clear,
  // a compaction, the plan-limit pause or the switch leaving Compact since the plan cancels it, and
  // so does a wait that outlasted the cache (the turn's last request wrote it about `from`).
  const from = last.from;
  const start = await $.clock.now();
  if (isCold(from, start)) return;
  const due = from + IDLE_MS;
  // Never at once: chosen from a command or the band, the compact must start after that hook.
  const idle = Math.max(1000, due - start);
  const noted = last;
  if (ended !== noted) return; // used, or replaced, during the reads above
  // Newest plan wins: Compact chosen again (or the band cycled back to it) replaces the plan,
  // so timers that share one due time cannot each pass their checks and each run /compact.
  timer?.cancel();
  const mine = (plans += 1);
  noteCompactPlan(due);
  timer = $.clock.after(idle, async () => {
    try {
      const now = await $.clock.now();
      const on = await isOn($);
      // No await from here to runCompact's command: one timer at most passes per boundary.
      if (mine !== plans || ended !== noted) return;
      if (!on || epoch !== planned || typed !== typedAt || limitPaused())
        return;
      if (isCold(from, now)) return;
      ended = null; // this boundary is used: Compact chosen again plans nothing for it
      await runCompact($, noted.kind, IDLE_MS, used, window);
    } finally {
      // Only the live plan clears keep-warm's pause.
      if (mine === plans) noteCompactPlan(null, due);
    }
  });
}

async function runCompact(
  $: EngineInterface,
  kind: Boundary,
  idle: number,
  used: number,
  window: number,
): Promise<void> {
  kitStarted = true;
  const why = kind === "done" ? "task done" : "work waits on you";
  $.ui.toast(
    `kit: ${why}, idle ${Math.round(idle / 60_000)} min, context at ${Math.round(used / 1000)}k ` +
      `(threshold ${Math.round(threshold(window) / 1000)}k): compacting`,
  );
  try {
    const ran = await $.command.run({ command: "compact" });
    // A completed compaction cleared the flag (recordCompaction). Still set: core skipped it,
    // which starts no cooldown and must not mark a later compaction as ours.
    if (kitStarted) {
      kitStarted = false;
      const why = (ran as { text?: unknown } | undefined)?.text;
      $.ui.toast(
        `kit: auto-compact did not run${typeof why === "string" && why.trim() ? ` (${why.trim().slice(0, 120)})` : ""}; the next idle turn tries again`,
      );
    }
  } catch (err) {
    kitStarted = false;
    if (isBusy(err)) return; // the user went on: next boundary
    if (!(await isOn($))) return; // the user moved the switch meanwhile: theirs stands
    await setWarm($, "warm"); // the cache stays warm, the compact is off for this chat
    $.ui.toast(
      `kit: auto-compact could not run here (${String(err)}); the Warm switch is back on Warm`,
    );
  }
}

// A completed compaction (compaction.ts), any trigger but precompute.
export async function recordCompaction(
  $: EngineInterface,
  c: { trigger: string; before?: number; after?: number; notes?: Restored },
): Promise<void> {
  epoch += 1; // a planned compact is stale now
  acts += 1;
  const kit = kitStarted;
  kitStarted = false;
  lastCompactTurn = mainTurns;
  const dir = await $.session.root().catch(() => undefined);
  if (!dir) return;
  const all = await stored<Row[]>($, LEDGER);
  const k = key(dir);
  all[k] = addRow(Array.isArray(all[k]) ? all[k] : [], {
    at: await $.clock.now(),
    trigger: c.trigger,
    kit,
    before: c.before,
    after: c.after,
    ...(c.notes ? { notes: c.notes } : {}),
  });
  await $.store.set(LEDGER, all).catch(() => {});
}

export async function autoCompactCommandRun(
  $: EngineInterface,
  e: { args: string },
) {
  const dir = await $.session.root().catch(() => undefined);
  if (!dir) return { text: "kit autocompact: no project folder here." };
  const verb = e.args.trim().toLowerCase() || "status";
  // on and off set the chat's Warm switch: Compact, or back to Warm.
  if (verb === "on") {
    await setWarm($, "compact");
    await planCompact($);
  } else if (verb === "off" && (await isOn($))) await setWarm($, "warm");
  const window =
    (await $.session.usage().catch(() => undefined))?.context.window ?? 0;
  return {
    text:
      `kit autocompact: ${(await isOn($)) ? "on" : "off"} for this chat (the Warm switch on Compact) · ` +
      `threshold ${Math.round(threshold(window) / 1000)}k · after ${IDLE_MS / 60_000} min idle\n` +
      ledgerText(await rowsFor($, dir)),
  };
}

export function autoCompact(on: On) {
  // The main loop's turn begins: prompts submitted before it are its own, later ones are not.
  on("turn.start", async ($, e, next) => {
    if (e.agentId === undefined) {
      mainTurns += 1;
      acts += 1;
      epoch += 1; // a turn without a prompt (a continuation) also voids a planned compact
      turnEpoch = epoch;
      takeCompacted(); // its own prompt had the chance (auto-model.ts); a later one comes too late
      await noteTurnStart($);
      await limitTurnStart($, e);
      await pausedTurnStart($);
    }
    return next(e);
  });
  // Typing an answer (or a recalled or filled prompt) voids a planned compact: the chat never
  // compacts under the user's hands. Observed only, so the box is as the editor made it.
  on("prompt.edit", async (_$, e, next) => {
    typed += 1;
    return next(e);
  });
  on("prompt.change", async (_$, e, next) => {
    typed += 1;
    return next(e);
  });
  on("command.run", { command: "kitcompact" }, autoCompactCommandRun);
}
