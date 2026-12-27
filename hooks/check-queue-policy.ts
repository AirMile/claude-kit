// The check queue, pure: which command is a check, what it is remembered by, and whether it is
// heavy. Heavy is measured, never guessed: a check whose recent runs took long waits for its
// turn, any other starts at once. A check nobody has timed yet runs at once and is timed.

import { cdFrom, cdTarget, commandKey, norm, rawParts } from "./flow-listed";
import { kindOf } from "./flow-runners";

export const HEAVY_MS = 20_000; // a run this long makes a check heavy
export const KEEP_RUNS = 3; // its latest runs: a red run that stops early does not make it quick
export const MAX_CHECKS = 100; // remembered, the least recently run go first
export const MAX_WAIT_MS = 5 * 60_000; // then it runs beside the other one
// The slot goes back after this, even when its check still runs: a background command nobody ends
// (a watcher) must not cost every other check its longest wait all day.
export const MAX_HOLD_MS = 30 * 60_000;
export const TELL_MS = 5_000; // a shorter wait is not worth a word
export const SLOW_MS = 2 * 60_000; // a test suite whose latest runs all took this long gets a hint
export const HINT_MS = 7 * 24 * 60 * 60_000; // at most one hint per project in this time

export type Runs = { ms: number[]; at: number }; // one check's latest runs, and the last one's time

// A project's own check scripts (playtests, probes) and headless engine runs: flow knows no
// kind for them, but they load the machine the same.
// Not one that ships or serves: that waits for no test, and would hold the slot for hours.
const NO_CHECK =
  /(?:tools|scripts|tests?)\/\S*(?:deploy|release|publish|serve|watch|\bdev\b|\bstart\b)/i;
const SCRIPT =
  /^(?:(?:\S*\/)?(?:sh|bash|zsh|node|python[\d.]*)\s+)?(?:\S*\/)?(?:tools|scripts|tests?)\/\S+\.\w+(?=\s|$)/;
const HEADLESS = /^(?:\S*\/)?godot\S*\s(?:.*\s)?--headless(?=\s|$)/;
const EVAL = /^claude\s+plugin\s+eval(?=\s|$)/;
// What the shell puts around a command: `(`, `do`, a closing `)`, what follows a lone `&`.
const OPENS = /^\s*(?:[({!]\s*|(?:do|then|if)\s+)+/;
const CLOSES = /[)}\s]*(?:(?<![&>|<])&(?![&>]).*)?$/s;

const isCheck = (command: string): boolean =>
  kindOf(command) !== undefined ||
  HEADLESS.test(command) ||
  EVAL.test(command) ||
  (SCRIPT.test(command) && !NO_CHECK.test(command));

// A folder's project: a worktree of it is the same project.
const project = (dir: string): string =>
  norm(dir)
    .replace(/\/\.claude\/worktrees\/[^/]+/, "")
    .split("/")
    .pop() ?? "";

// What a shell command's checks are remembered by (`<project>: <checks>`); undefined: no check.
// `known`: the caller says it is one (run_task's), whatever its name.
export function queueKey(
  command: string,
  root: string,
  known = false,
): string | undefined {
  let dir = root;
  const found: string[] = [];
  for (const [i, part] of rawParts(command).entries()) {
    if (i % 2) continue;
    const to = cdTarget(part);
    if (to) dir = cdFrom(dir, to);
    const own = commandKey(part.replace(OPENS, "").replace(CLOSES, ""));
    if (isCheck(own)) found.push(own);
  }
  if (known && !found.length) found.push(command.trim());
  return found.length
    ? `${project(dir)}: ${[...new Set(found)].join(" && ")}`.slice(0, 300)
    : undefined;
}

export const isHeavy = (runs: Runs | undefined): boolean =>
  (runs?.ms ?? []).some((ms) => ms >= HEAVY_MS);

// A check's runs with this one added; undefined: nothing worth keeping (a quick check stays
// unknown).
export const withRun = (
  known: Runs | undefined,
  ms: number,
  at: number,
): Runs | undefined =>
  known || ms >= HEAVY_MS
    ? { ms: [...(known?.ms ?? []), Math.round(ms)].slice(-KEEP_RUNS), at }
    : undefined;

export type Slot = {
  slot: "held" | "busy" | "none";
  waited: number;
  by?: string;
};

// The helper's one line (check-queue.cjs); anything else means no slot and no waiting.
export function readSlot(line: string): Slot {
  try {
    const s = JSON.parse(line) as Partial<Slot>;
    if (s.slot === "held" || s.slot === "busy")
      return { slot: s.slot, waited: Number(s.waited) || 0, by: s.by };
  } catch {
    // not the helper's line
  }
  return { slot: "none", waited: 0 };
}

const spent = (ms: number): string => {
  const s = Math.round(ms / 1000);
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
};

// What the model is told: its wait is no slowness of the check, a run beside another may be.
export function slotNote(s: Slot): string | undefined {
  const by = s.by ? ` (${s.by})` : "";
  if (s.slot === "busy")
    return `kit queue: another heavy check on this machine${by} was still running after ${spent(s.waited)}, so this one ran beside it: it may be slower, and a timeout may be the load.`;
  return s.slot === "held" && s.waited >= TELL_MS
    ? `kit queue: this check first waited ${spent(s.waited)} for another heavy check on this machine${by}; that is not its own run time.`
    : undefined;
}

// A project's own test script (`tools/test.sh`): the script that runs, never an argument of a
// playtest or an eval (`fixtures/test.json`).
const TEST_SCRIPT =
  /^(?:(?:\S*\/)?(?:sh|bash|zsh|node|python[\d.]*)\s+)?(?:\S*\/)?tests?(?:[-_.]\w+)*\.\w+(?=\s|$)/i;

// The project whose test suite keeps taking long, by the key of queueKey; undefined: no hint.
// Every kept run has to be long: one slow run may be a busy machine. Every part has to be a test:
// the time is that of the whole chain, so in `build && test` the build may be the slow one.
export function slowSuite(
  key: string,
  runs: Runs | undefined,
): string | undefined {
  const at = key.indexOf(": ");
  const tests = key
    .slice(at + 2)
    .split(" && ")
    .every((own) => kindOf(own) === "test" || TEST_SCRIPT.test(own));
  return tests &&
    runs &&
    runs.ms.length >= KEEP_RUNS &&
    runs.ms.every((ms) => ms >= SLOW_MS)
    ? key.slice(0, at)
    : undefined;
}

export const slowNote = (key: string, runs: Runs): string =>
  `kit: the last ${runs.ms.length} runs of this test suite (${key}) took ${runs.ms.map(spent).join(", ")}. Tell the user so in one line at the end of your answer: \`/perf tests\` can look for the cause. Do not start it or change a test for it yourself, and go on running this suite as usual.`;

// Where a command that went to the background writes; undefined: it ended with the call.
export function backgroundFile(
  result: unknown,
  text: string | undefined,
): { file?: string } | undefined {
  const id = (result as { backgroundTaskId?: unknown } | undefined)
    ?.backgroundTaskId;
  if (typeof id !== "string" || !id) return undefined;
  const file = /Output is being written to: (.+?\.output)(?=[.\s]|$)/.exec(
    text ?? "",
  )?.[1];
  return file ? { file } : {};
}

export function statusText(off: boolean, all: Record<string, Runs>): string {
  const heavy = Object.entries(all)
    .filter(([, runs]) => isHeavy(runs))
    .sort(([, a], [, b]) => b.at - a.at);
  return [
    `kit check queue: ${off ? "off" : "on"} for every chat on this machine`,
    heavy.length
      ? `${heavy.length} heavy check${heavy.length === 1 ? "" : "s"} (a recent run took ${HEAVY_MS / 1000}s or more), latest first:`
      : "no heavy check seen yet: each check's first long run makes it one",
    ...heavy
      .slice(0, 10)
      .map(([key, runs]) => `  ${key} · ${runs.ms.map(spent).join(", ")}`),
  ].join("\n");
}
