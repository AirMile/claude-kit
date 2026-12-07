import type { EngineInterface } from "claude-code";

import { checkOf, hashText, type CheckKind } from "./flow-check";
import {
  cdFrom,
  cdTarget,
  commandKey,
  idOf,
  inFolder,
  lineCommands,
  rawParts,
  type Listed,
} from "./flow-listed";
import type { Task } from "./flow-policy";
import { load, state } from "./flow-state";
import { inRoot } from "./spec";
import { scopeOf } from "./flow-store";

// Which checks a task must have seen pass, and which failures were there before it began, pure
// except `ensureRequired` and `listedCommands`. The project's own commands (`AGENTS.md §
// Commands`) say which kinds it has and which commands it wants: another run of the same kind
// (one test file, one linter of several) stands in for neither. A suite that was already red
// before the first edit must not hold the task forever.

const HEADING = /^##\s+Commands\b/i;
const LINE =
  /^\s*(?:[-*]\s*)?(Test|Lint(?:\s*\/\s*typecheck)?|Typecheck|Build)\s*:\s*(.*)$/i;
const NONE = /^(?:—|–|-|none|n\/a|geen)?$/i;

const PLACEHOLDER = /<[^<>\s](?:[^<>]*[^<>\s])?>/;

// The parts of a listed command that can be seen passing as written: each side of `&&`, with
// the folder its `cd` names. A masked or piped one cannot, and is wanted by its kind only.
function exact(code: string, kind: CheckKind): Listed[] {
  const parts = rawParts(code);
  if (parts.some((p, i) => i % 2 === 1 && p !== "&&")) return [];
  const found: Listed[] = [];
  let dir: string | undefined;
  for (let i = 0; i < parts.length; i += 2) {
    const command = (parts[i] ?? "").trim();
    const to = cdTarget(command);
    if (to !== undefined) dir = cdFrom(dir, to);
    if (to !== undefined || !command) continue;
    const l: Listed = { command, key: commandKey(command), kind };
    if (dir !== undefined) l.dir = dir;
    const run = checkOf(command, [{ ...l, dir: undefined }]);
    if (run?.commands?.length && !run.masked && !run.piped) found.push(l);
  }
  return found;
}

// What `## Commands` asks for, by line: Test → test, Lint (/ typecheck) → static, Build → build.
// A value of `—`, `-` or none means the project has no such command.
// `kinds`: the line's first command is one flow knows as that kind. `listed`: the commands
// wanted as written, each backticked one that stands alone, and the one the value opens with
// when flow knows it, words after it or not; one with a `<placeholder>` never.
export function parseCommands(agentsMd: string): {
  kinds: CheckKind[];
  listed: Listed[];
} {
  const kinds = new Set<CheckKind>();
  const listed: Listed[] = [];
  let inside = false;
  for (const line of agentsMd.split(/\r?\n/)) {
    if (/^##\s/.test(line)) inside = HEADING.test(line);
    if (!inside) continue;
    const m = LINE.exec(line);
    const name = m?.[1]?.toLowerCase();
    if (!name) continue;
    const value = m?.[2] ?? "";
    if (NONE.test(value.replace(/`/g, "").trim())) continue;
    const kind: CheckKind =
      name.startsWith("lint") || name === "typecheck"
        ? "static"
        : name === "test"
          ? "test"
          : "build";
    // Words alone name no command flow could see passing: they ask for nothing.
    const head = /`([^`]+)`/.exec(value)?.[1] ?? value.trim();
    if (checkOf(head)?.kinds.includes(kind)) kinds.add(kind);
    for (const { code, opens, alone } of lineCommands(value)) {
      if (NONE.test(code) || PLACEHOLDER.test(code)) continue;
      if (!alone && !(opens && checkOf(code))) continue;
      for (const l of exact(code, kind))
        if (!listed.some((o) => idOf(o) === idOf(l) && o.kind === l.kind))
          listed.push(l);
    }
  }
  return { kinds: [...kinds], listed };
}

// Every kind the file asks for.
export function parseRequired(agentsMd: string): CheckKind[] {
  const { kinds, listed } = parseCommands(agentsMd);
  return [...new Set([...kinds, ...listed.map((l) => l.kind)])];
}

// When the task's own repo last changed: an edit in one of its other repos (`parts`,
// flow-repos.ts) leaves the evidence for this one standing.
export const editOf = (t: Task): number => t.ownEditAt ?? t.lastEditAt;

// A required kind with no passing run on the latest code. Light tasks need one passing check
// (flow-evidence's `checked`), not every kind. A baseline-red kind still has to run on the latest
// code: its unchanged failure counts as that run (flow-kinds.ts), so it needs no pass.
export function requiredMissing(
  t: Task,
  print: string | undefined,
): CheckKind[] {
  if (t.track === "light") return [];
  const byGit = print !== undefined && t.basePrint !== undefined;
  return (t.required ?? []).filter((k) =>
    byGit ? t.passedPrints?.[k] !== print : (t.passedAt?.[k] ?? 0) <= editOf(t),
  );
}

// A wanted command with no passing run on the latest code (an unchanged baseline failure of it,
// run on its own, counts as that run).
export function commandsMissing(t: Task, print: string | undefined): Listed[] {
  if (t.track === "light") return [];
  const byGit = print !== undefined && t.basePrint !== undefined;
  const missing = (t.listed ?? []).filter((l) => {
    const run = t.cmdPassed?.[idOf(l)];
    return byGit ? run?.print !== print : (run?.at ?? 0) <= editOf(t);
  });
  return missing.filter(
    (l, i) => missing.findIndex((o) => idOf(o) === idOf(l)) === i,
  );
}

const ANSI = /\x1b\[[0-9;]*m/g;
const TIMING = /\(?\d+(?:\.\d+)?\s?(?:ms|s|%)\)?/g;
const PASSED = /\b\d+ (?:passed|passing)\b,?/g;
const FAILING =
  /\bFAIL\b|\bFAILED\b|✗|✖|✕|●|\bError\b|\berror TS\d+|\b[1-9]\d* (?:failed|failing|errors?)\b/;

// What a red run says, without what changes between runs: the failing lines, minus timings and
// the number of passes, sorted. undefined when the output names no failing line, so an
// unrecognised failure is never mistaken for a known one.
export function failureHash(output: string): string | undefined {
  const lines = output
    .replace(ANSI, "")
    .split(/\r?\n/)
    .map((line) =>
      line.replace(TIMING, "").replace(PASSED, "").replace(/\s+/g, " ").trim(),
    )
    .filter((line) => FAILING.test(line));
  return lines.length
    ? hashText([...new Set(lines)].sort().join("\n"))
    : undefined;
}

// The task has not touched code yet: a failing check now was already failing.
export const pristine = (t: Task, print: string | undefined): boolean =>
  t.basePrint !== undefined && print !== undefined
    ? print === t.basePrint
    : t.lastEditAt === 0;

// Reads the project's commands when a task is open, and again whenever AGENTS.md changed since
// (a `## Commands` the task itself fills in). A task read before the hash was kept stays as read.
// Only the newest read writes, and a read that failed never wipes what was read before.
let reads = 0;
export async function ensureRequired($: EngineInterface) {
  await ensureOwn($);
  await ensureParts($);
}

async function ensureOwn($: EngineInterface) {
  const task = state.task;
  if (!task) return;
  if (task.required !== undefined && task.requiredHash === undefined) return;
  const seq = ++reads;
  const session = await $.session.root().catch(() => undefined);
  // A task with code in another repo (flow.ts's `away`) reads that repo's commands only: code it
  // changes in the session root (an edit, or a shell command flow.ts watches) is a part of its
  // own, held to the session root's commands (flow-repos.ts).
  const own = task.away ?? session;
  const roots = own ? [own] : [];
  const texts: (string | undefined)[] = [];
  for (const root of roots)
    texts.push(
      await $.fs
        .read(inRoot(root, "AGENTS.md"))
        .then(String)
        .catch(() => undefined),
    );
  const cur = state.task;
  if (seq !== reads || cur?.id !== task.id || cur.away !== task.away) return;
  if (cur.required !== undefined && (!session || texts.includes(undefined)))
    return;
  const hash = hashText(texts.map((t) => t ?? "").join("\0"));
  if (cur.required !== undefined && cur.requiredHash === hash) return;
  const required = new Set<CheckKind>();
  let listed: Listed[] = [];
  for (const [i, root] of roots.entries()) {
    const found = parseCommands(texts[i] ?? "");
    for (const kind of found.kinds) required.add(kind);
    if (root !== own) continue;
    listed = found.listed;
    for (const l of listed) required.add(l.kind);
  }
  state.task = {
    ...cur,
    required: [...required],
    requiredRoot: own,
    listed,
    requiredHash: hash,
  };
}

// Reads each other repo's commands (flow-repos.ts) once, from that repo's AGENTS.md only.
async function ensureParts($: EngineInterface) {
  const parts = state.task?.parts ?? {};
  for (const [repo, part] of Object.entries(parts)) {
    if (part.required !== undefined) continue;
    const text = String(
      await $.fs.read(inRoot(repo, "AGENTS.md")).catch(() => ""),
    );
    const found = parseCommands(text);
    const now = state.task?.parts?.[repo];
    if (!state.task || now !== part) continue;
    const required = [
      ...new Set([...found.kinds, ...found.listed.map((l) => l.kind)]),
    ];
    state.task = {
      ...state.task,
      parts: {
        ...state.task.parts,
        [repo]: { ...part, required, requiredRoot: repo, listed: found.listed },
      },
    };
  }
}

// The open task's wanted commands a run in `folder` can be, read first when need be.
export async function listedCommands(
  $: EngineInterface,
  folder: string | undefined,
): Promise<Listed[]> {
  await state.lookup; // an edit's repo, still being found, decides which commands count
  await load($);
  await ensureRequired($);
  const task = state.task;
  if (task) {
    const repo = scopeOf(task, folder);
    const part = repo ? task.parts?.[repo] : repo === null ? undefined : task;
    return inFolder(part?.listed ?? [], part?.requiredRoot, folder);
  }
  // No task open (a shell change opens none until the turn ends): the session root's commands,
  // so a run of them still counts for the task that end opens (flow.ts's loose checks).
  const root = await $.session.root().catch(() => undefined);
  if (!root) return [];
  const text = await $.fs
    .read(inRoot(root, "AGENTS.md"))
    .then(String)
    .catch(() => "");
  return inFolder(parseCommands(text).listed, root, folder);
}
