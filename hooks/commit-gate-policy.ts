import {
  byPrint,
  changed,
  checkAdvice,
  checked,
  missing,
  roundOf,
  verified,
  verifierCurrent,
} from "./flow-evidence";
import type { Task } from "./flow-policy";
import { editOf } from "./flow-required";
import type { CheckKind } from "./flow-runners";

// The commit gate, pure: a `git commit` while the open medium or heavy task is not verified on
// the current code. The evidence is the Stop gate's (flow-evidence.ts), so nothing is re-run.

const GIT_GLOBAL = String.raw`(?:\s+(?:-[cC]\s+\S+|--(?:git-dir|work-tree|namespace|exec-path|config-env)\s+\S+|--[\w-]+(?:=\S+)?|-[a-zA-Z]))*`;
const WRAPPER = String.raw`(?:(?:command|time|exec|sudo|nohup)\s+)*`;
const COMMIT = new RegExp(
  String.raw`(?:^|[;&|(\n]\s*|\b(?:then|do|else)\s+)(?:\w+=\S*\s+)*${WRAPPER}git(?:\.exe)?${GIT_GLOBAL}\s+commit(?=[\s;&|)]|$)`,
  "g",
);

// What the shell runs, not what it prints: line continuations joined, heredoc bodies and quoted
// strings (a commit message that mentions `--dry-run`, a script that contains `git commit`)
// blanked first. Length is kept, so an index into it is an index into the command.
export const bare = (command: string): string =>
  command
    .replace(/\\\r?\n/g, (m) => " ".repeat(m.length))
    .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2\b/g, (m) =>
      m.replace(/[^\n]/g, " "),
    )
    .replace(
      /"(?:[^"\\]|\\.)*"|'[^']*'/g,
      (m) => `${m[0]}${"_".repeat(m.length - 2)}${m[0]}`,
    );

// Each commit in the command: where its own arguments start and end (in `bare`, so also in the
// command), those arguments (quotes blanked), and whether a `--dry-run` belongs to it.
export function commits(command: string) {
  const text = bare(command);
  return [...text.matchAll(COMMIT)].map((m) => {
    const at = (m.index ?? 0) + m[0].length;
    const rest = text.slice(at).split(/[;&|\n]/)[0] ?? "";
    return { at, end: at + rest.length, rest, dry: /--dry-run/.test(rest) };
  });
}
// Some commit in the command is a real one: a `--dry-run` only excuses the commit it belongs to.
export const isCommit = (command: string): boolean =>
  commits(command).some((c) => !c.dry);
// A dry-run commit: /commit's way to ask for the stamp (the hook answers with it).
export const isDryRunCommit = (command: string): boolean =>
  commits(command).some((c) => c.dry);

// The gate per project: on (the default) holds, observe logs what it would hold, off neither.
export type GateMode = "on" | "observe" | "off";
export const GATE_MODES: readonly GateMode[] = ["on", "observe", "off"];
// Stored per project root: `true` is the older form of "off". The deepest root wins.
export function modeOf(stored: unknown, dir: string): GateMode {
  const all =
    stored && typeof stored === "object"
      ? (stored as Record<string, unknown>)
      : {};
  let best = "";
  let mode: GateMode = "on";
  for (const [root, v] of Object.entries(all)) {
    const m: GateMode | undefined =
      v === true || v === "off"
        ? "off"
        : v === "observe"
          ? "observe"
          : undefined;
    if (!m || !(dir === root || dir.startsWith(`${root}/`))) continue;
    if (root.length >= best.length) [best, mode] = [root, m];
  }
  return mode;
}

// What this commit still lacks, or [] when it may go: no task, a light one, a verified one, a
// waived one, or work whose only missing piece is a review no reviewer can give.
export function commitWants(
  task: Task | undefined,
  print: string | undefined,
): string[] {
  if (!task || task.track === "light" || task.stopAsked) return [];
  if (!changed(task, print) || verified(task, print)) return [];
  const review = task.noReviewer?.round !== roundOf(task, print);
  return missing(task, print).filter(
    (item) => review || !item.startsWith("a review:"),
  );
}

// Why this commit should wait, or undefined when it may go.
export function commitBlock(
  task: Task | undefined,
  print: string | undefined,
): string | undefined {
  const wants = commitWants(task, print);
  if (!task || !wants.length) return undefined;
  return (
    `kit commit gate: this ${task.track} task still needs ${wants.join("; ")} before it is committed. ` +
    `Run that first, then commit.${checkAdvice(task, print)} ` +
    'The user can send only "skip verify" or run /commitgate off.'
  );
}

// A closed task and the print it was verified on; none when it went by its tool calls.
export type Verified = { task: Task; print: string | undefined };

const KIND_WORD: Record<CheckKind, string> = {
  test: "tests",
  static: "static",
  build: "build",
};

// The commit's `Verified:` trailer, from the evidence the flow already holds on this code:
// verifier, review and the kinds of check that passed. Nothing on record → `none`, with the
// waiver when the gate let unverified work through. `last`, the chat's last verified task, speaks
// while no open task changed code and the code is exactly what it closed on (`print`; one repo
// only: the print covers no other).
export function stamp(
  open: Task | undefined,
  print: string | undefined,
  mode: GateMode = "on",
  last?: Verified,
): string {
  const idle = !open || !changed(open, print);
  const same =
    last &&
    last.print === print &&
    byPrint(last.task, print) &&
    !last.task.parts;
  const task = idle ? (same ? last.task : undefined) : open;
  if (!task || !changed(task, print)) return "Verified: none";
  // a review covers every repo of the task; a kind's pass only its own (flow-repos.ts)
  const current = (
    at: number | undefined,
    p: string | undefined,
    since = task.lastEditAt,
  ) => (byPrint(task, print) ? p === print : (at ?? 0) > since);
  const parts: string[] = [];
  if (task.verifier === "pass" && verifierCurrent(task, print))
    parts.push("verifier");
  const r = task.review;
  if (r?.outcome === "pass" && current(r.at, r.print))
    parts.push(`review(${r.family})`);
  const unrun = task.openKinds ?? [];
  for (const kind of Object.keys(KIND_WORD) as CheckKind[])
    if (
      !unrun.includes(kind) &&
      task.baseline?.[kind] === undefined &&
      current(task.passedAt?.[kind], task.passedPrints?.[kind], editOf(task))
    )
      parts.push(KIND_WORD[kind]);
  if (
    !parts.some((p) => Object.values(KIND_WORD).includes(p)) &&
    checked(task, print)
  )
    parts.push("checks");
  const waiver = task.stopAsked
    ? "skip verify"
    : mode !== "on" && commitWants(task, print).length
      ? `commit gate ${mode}`
      : undefined;
  return `Verified: ${parts.join("+") || "none"}${waiver ? ` (waived: ${waiver})` : ""}`;
}
