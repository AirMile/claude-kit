import type { Change, Task, Track } from "./flow-policy";
import { TRACKS } from "./flow-policy";
import type { Kind } from "./model-policy";

// Flow's log, pure: what it picked and held, kept 14 days in $.store, and /flow's report. A
// count alone can't say whether a pick was right, so each task's end records its first and
// last track, files, checks and verifier, and the user marks a pick too heavy or too light, a
// hold right or wrong.

export type Mark = "too-heavy" | "too-light" | "hold-right" | "hold-wrong";
export const MARKS: readonly Mark[] = [
  "too-heavy",
  "too-light",
  "hold-right",
  "hold-wrong",
];
export type Ending =
  "verified" | "unresolved" | "unverified" | "no change" | "reset" | "waived";

export type LogEntry = {
  at: number;
  task?: number;
  event: string; // task events, decision, levels, read-note, delegate, spawn
  text: string; // the prompt's first 60 characters, the files it is about, or a subagent's type
  track?: Track;
  first?: Track;
  kind?: Kind;
  change?: Change;
  reason?: string; // what grew a task, what a hold missed, or why a delegate got its model
  files?: number;
  spec?: boolean;
  checks?: number;
  failed?: number;
  verifier?: "pass" | "fail";
  holds?: number;
  outcome?: Ending | "ok" | "failed";
  provider?: "gpt" | "claude" | "none";
  durationMs?: number;
  mark?: Mark;
  levels?: string; // task-policy's levels, as the band shows them ("D1 E1 V1")
  claude5h?: number; // both 5h meters when the levels were decided
  gpt5h?: number;
  model?: string; // a delegate: the model it went to; a spawn: the model the subagent runs on, and the model that spawned it
  parent?: string;
  ctx?: number; // the main chat's context in tokens: at a task's first edit, first pass, end
};

export const KEEP_MS = 14 * 86_400_000;
export const LOG_MAX = 2000;

// Subagent spawns and the rest each hold LOG_MAX entries: a fan-out never pushes tasks, holds
// or the user's marks out.
export function keep(log: readonly LogEntry[], entry: LogEntry): LogEntry[] {
  const live = [...log.filter((e) => entry.at - e.at < KEEP_MS), entry];
  const same = (e: LogEntry) =>
    (e.event === "spawn") === (entry.event === "spawn");
  let over = live.filter(same).length - LOG_MAX;
  return over > 0 ? live.filter((e) => !same(e) || over-- <= 0) : live;
}

export function endEntry(t: Task, outcome: Ending, at: number): LogEntry {
  return {
    at,
    task: t.id,
    event: "end",
    text: t.files.slice(0, 3).join(", "),
    first: t.first,
    track: t.track,
    files: t.files.length,
    spec: t.spec,
    checks: t.checks,
    failed: t.failed,
    verifier: t.verifier,
    holds: t.blocks,
    outcome,
  };
}

const NOTABLE = new Set(["start", "escalate", "block", "end"]);
// The last ten picks and holds, newest first, as /flow numbers them.
export const notable = (log: readonly LogEntry[]): LogEntry[] =>
  log
    .filter((e) => NOTABLE.has(e.event))
    .slice(-10)
    .reverse();

// The log with the user's mark on the n-th of /flow's list, or undefined for no such entry.
export function marked(
  log: readonly LogEntry[],
  n: number,
  mark: Mark,
): LogEntry[] | undefined {
  const target = notable(log)[n - 1];
  if (!target) return undefined;
  return log.map((e) => (e === target ? { ...e, mark } : e));
}

const line = (e: LogEntry, n: number): string => {
  const what =
    e.event === "end"
      ? `end ${e.track}${e.first !== e.track ? ` (from ${e.first})` : ""} · ${e.files} files · ` +
        `${e.checks} checks${e.failed ? ` (${e.failed} failed)` : ""}` +
        `${e.verifier ? ` · verifier ${e.verifier}` : ""} · ${e.outcome}`
      : `${e.event}${e.track ? ` ${e.track}` : ""}${e.change ? ` (asked ${e.change}, ${e.kind})` : ""}` +
        `${e.reason ? ` · ${e.reason}` : ""}`;
  return `  ${n}. ${what}: ${e.text || "-"}${e.mark ? ` [${e.mark}]` : ""}`;
};

const levelOf = (e: LogEntry, system: string): number | undefined => {
  const m = e.levels?.match(new RegExp(`${system}(\\d)`));
  return m ? Number(m[1]) : undefined;
};

// The decisions per level, and how many that wanted GPT to execute (E1+) saw a GPT run before
// the next decision: whether the note alone moves work to GPT.
export function decisionLines(log: readonly LogEntry[]): string[] {
  const decisions = log.filter((e) => e.event === "decision");
  if (!decisions.length) return ["decisions: none yet"];
  const per = (system: string, top: number) =>
    Array.from({ length: top + 1 }, (_, n) => {
      const c = decisions.filter((e) => levelOf(e, system) === n).length;
      return `${system}${n} ${c}`;
    }).join(" ");
  let wanted = 0;
  let ran = 0;
  log.forEach((e, i) => {
    if (e.event !== "decision" || (levelOf(e, "E") ?? 0) < 1) return;
    wanted++;
    const after = log.slice(i + 1);
    const end = after.findIndex((n) => n.event === "decision");
    if (
      (end < 0 ? after : after.slice(0, end)).some(
        (n) => n.event === "delegate" && n.provider === "gpt",
      )
    )
      ran++;
  });
  return [
    `decisions ${decisions.length}: ${per("D", 3)} · ${per("E", 3)} · ${per("V", 3)} · ` +
      `raised ${log.filter((e) => e.event === "levels").length}`,
    `E1+ decisions with a GPT run: ${ran} of ${wanted}`,
  ];
}

// The subagents by type and the model each ran on, the most frequent first. A resumed run goes
// on with an agent already counted: it is named apart.
export function spawnLines(log: readonly LogEntry[]): string[] {
  const logged = log.filter((e) => e.event === "spawn");
  const spawns = logged.filter((e) => e.reason !== "resume");
  const resumed = logged.length - spawns.length;
  const apart = resumed ? ` · ${resumed} resumed, not counted` : "";
  if (!spawns.length) return [`subagent spawns: none yet${apart}`];
  const types = new Map<string, Map<string, number>>();
  for (const e of spawns) {
    const models = types.get(e.text) ?? new Map<string, number>();
    const model = e.model ?? "unknown";
    types.set(e.text, models.set(model, (models.get(model) ?? 0) + 1));
  }
  const total = (models: Map<string, number>) =>
    [...models.values()].reduce((sum, n) => sum + n, 0);
  const most = <T>(of: Map<string, T>, size: (value: T) => number) =>
    [...of].sort(
      ([a, x], [b, y]) => size(y) - size(x) || a.localeCompare(b),
    );
  return [
    `subagent spawns ${spawns.length}${apart} (type: resolved model):`,
    ...most(types, total).map(
      ([type, models]) =>
        `  ${type} ${total(models)}: ${most(models, (n) => n)
          .map(([model, n]) => `${model} ${n}`)
          .join(" · ")}`,
    ),
  ];
}

// The model a delegate answer went to and why, from its head (delegate.ts writes it): `GPT Sol
// 6.2 (review, …` with a `Why this model:` line, or `Route: Claude (why). … model "fable"`.
export function picked(result: string): Pick<LogEntry, "model" | "reason"> {
  const [first = "", second = ""] = result.split("\n");
  const gpt = /^GPT (.+?) \(/.exec(first)?.[1];
  const claude = /^Route: Claude \((.*?)\)\. Run the brief .*?model "(\w+)"/.exec(first);
  const model = gpt ?? claude?.[2];
  const reason = gpt ? /^Why this model: (.*)$/.exec(second)?.[1] : claude?.[1];
  return { ...(model ? { model } : {}), ...(reason ? { reason } : {}) };
}

// Reviews and second plans handed out per model (a failed GPT run left out), to see whether the pace (pace.ts) spreads them.
export function eyesLine(log: readonly LogEntry[]): string {
  const of = (role: string) => {
    const n = new Map<string, number>();
    for (const e of log)
      if (e.event === "delegate" && e.text === role && e.model && e.outcome === "ok")
        n.set(e.model, (n.get(e.model) ?? 0) + 1);
    return (
      [...n]
        .sort(([a, x], [b, y]) => y - x || a.localeCompare(b))
        .map(([m, c]) => `${m} ${c}`)
        .join(", ") || "none yet"
    );
  };
  return `reviews by model: ${of("review")} · second plans: ${of("plan")}`;
}

// The median context at each point of a task, in k tokens: whether compacting mid-task would pay.
export function contextLine(log: readonly LogEntry[]): string {
  const median = (event: string, text?: string) => {
    const v = log
      .filter((e) => e.event === event && (text === undefined || e.text === text))
      .map((e) => e.ctx)
      .filter((n): n is number => typeof n === "number")
      .sort((a, b) => a - b);
    if (!v.length) return "-";
    const m = v.length % 2 ? v[(v.length - 1) / 2]! : (v[v.length / 2 - 1]! + v[v.length / 2]!) / 2;
    return `${Math.round(m / 1000)}k (${v.length})`;
  };
  return (
    `context, median (tasks): first edit ${median("ctx", "first edit")} · ` +
    `first pass ${median("ctx", "first pass")} · end ${median("end")}`
  );
}

// /flow's report: the first picks against how the tasks ended, the holds, the user's marks.
export function report(log: readonly LogEntry[]): string {
  const ends = log.filter((e) => e.event === "end");
  const delegates = log.filter((e) => e.event === "delegate");
  const delegated = delegates.filter(
    (e) => e.outcome === "ok" && e.provider !== "none",
  );
  const count = (f: (e: LogEntry) => boolean, of: readonly LogEntry[] = log) =>
    of.filter(f).length;
  const lines = [
    "kit flow",
    log.length
      ? `log: ${log.length} entries since ${new Date(log[0]!.at).toISOString().slice(0, 10)} (kept 14 days)`
      : "log: empty",
    `tasks by first pick: ${TRACKS.map((t) => `${t} ${count((e) => e.event === "start" && e.track === t)}`).join(" · ")}`,
    `grew after the first pick (too light?): ${count((e) => e.first !== e.track, ends)} · heavy ` +
      `ending with 2 files or fewer and no spec (too heavy?): ${count((e) => e.first === "heavy" && (e.files ?? 0) <= 2 && !e.spec, ends)}`,
    `holds ${count((e) => e.event === "block")} · ended ${(["verified", "waived", "unresolved", "unverified"] as const).map((o) => `${o} ${count((e) => e.outcome === o, ends)}`).join(" · ")}`,
    `your marks: ${MARKS.map((m) => `${m} ${count((e) => e.mark === m)}`).join(" · ")}`,
    contextLine(log),
    ...decisionLines(log),
    eyesLine(log),
    ...spawnLines(log),
    `read notes ${count((e) => e.event === "read-note")} · delegated ${delegated.length} (gpt ${count((e) => e.provider === "gpt", delegated)}, claude ${count((e) => e.provider === "claude", delegated)}) · not delegated ${count((e) => e.provider === "none", delegates)} · failed ${count((e) => e.provider !== "none" && e.outcome === "failed", delegates)}`,
  ];
  const last = notable(log);
  if (last.length) lines.push("last:", ...last.map((e, i) => line(e, i + 1)));
  lines.push(`Mark one: /flow mark <n> ${MARKS.join("|")}.`);
  return lines.join("\n");
}
