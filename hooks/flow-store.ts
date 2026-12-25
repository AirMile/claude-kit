import type { EngineInterface } from "claude-code";

import { DOCS_PATHSPEC, hashText } from "./flow-check";
import { keep, type LogEntry } from "./flow-log";
import type { Task } from "./flow-policy";

// What flow keeps (flow.ts): the open task per session (the newest 20 sessions) and the log
// in $.store, and the worktree's git fingerprint it judges changes by.

const LOG_KEY = "flowLog";
const TASKS_KEY = "flowTasks";
const MAX_SESSIONS = 20;

export async function readLog($: EngineInterface): Promise<LogEntry[]> {
  const stored = await $.store.get(LOG_KEY).catch(() => undefined);
  return Array.isArray(stored) ? (stored as LogEntry[]) : [];
}

export async function writeLog($: EngineInterface, list: LogEntry[]) {
  await $.store.set(LOG_KEY, list).catch(() => {});
}

// One writer at a time: entries logged while a write runs (subagents spawned at once) join the
// next one, else each would read the same list and the last write would drop the others. Nobody
// waits on another hook's write, so a stalled store call holds only the hook that made it.
const pending: LogEntry[] = [];
let writing = false;

export async function log(
  $: EngineInterface,
  entry: Omit<LogEntry, "at"> & { at?: number },
) {
  const full = { ...entry, at: entry.at ?? (await $.clock.now()) };
  try {
    $.ui.log(`kit flow: ${JSON.stringify(full)}`, { to: "debug" });
  } catch {
    // no debug log here: the store keeps it
  }
  pending.push(full);
  if (writing) return; // the running writer takes it along
  writing = true;
  try {
    while (pending.length) {
      const stored = await readLog($);
      await writeLog($, pending.splice(0).reduce(keep, stored));
    }
  } finally {
    writing = false;
  }
}

// The session's task, or undefined when it has none. Rejects when the store can't be read: an
// unreadable store is not an empty one (flow-state.ts tries again later).
export async function loadTask(
  $: EngineInterface,
  session: string,
): Promise<Task | undefined> {
  const all = await $.store.get(TASKS_KEY);
  return all && typeof all === "object"
    ? ((all as Record<string, Task>)[session] ?? undefined)
    : undefined;
}

// Writes nothing when the store can't be read: a write from an empty read would drop every
// other session's task.
export async function saveTask(
  $: EngineInterface,
  session: string,
  task: Task | undefined,
) {
  let stored: unknown;
  try {
    stored = await $.store.get(TASKS_KEY);
  } catch {
    return;
  }
  const all = {
    ...(stored && typeof stored === "object"
      ? (stored as Record<string, Task>)
      : {}),
  };
  delete all[session];
  if (task) all[session] = task;
  const recent = Object.fromEntries(Object.entries(all).slice(-MAX_SESSIONS));
  await $.store.set(TASKS_KEY, recent).catch(() => {});
}

// A directory's git root; undefined outside git or when git cannot tell. Asked again each time:
// a folder can become a worktree.
export async function toplevel(
  $: EngineInterface,
  dir: string,
): Promise<string | undefined> {
  const r = await $.process
    .run(["git", "rev-parse", "--show-toplevel"], {
      cwd: dir,
      timeoutMs: 10_000,
    })
    .catch(() => null);
  const top = r && r.exitCode === 0 ? r.stdout.trim() : "";
  return top || undefined;
}

// An absolute path with `\` read as `/` and `.` and `..` resolved; case kept.
function plain(path: string): string {
  const parts: string[] = [];
  for (const s of path.replace(/\\/g, "/").split("/")) {
    if (s === "" || s === ".") continue;
    if (s === "..") parts.pop();
    else parts.push(s);
  }
  return `${/^[\\/]/.test(path) ? "/" : ""}${parts.join("/")}`;
}

// Whether a folder lies in a repo root (both absolute).
export function within(dir: string, root: string): boolean {
  const d = plain(dir);
  const r = plain(root);
  return d === r || d.startsWith(`${r}/`);
}

// Which of a task's repos a folder is in: undefined for the task's own (always, for a task
// that is not away), a key of `parts` for one of its other repos, null for none of them (an
// unknown folder too). The deepest root wins: a worktree lies under the session root.
export function scopeOf(
  t: Pick<Task, "away" | "parts">,
  dir: string | undefined,
): string | undefined | null {
  if (!t.away) return undefined;
  if (dir === undefined) return null;
  const roots = [t.away, ...Object.keys(t.parts ?? {})]
    .filter((r) => within(dir, r))
    .sort((x, y) => plain(y).length - plain(x).length);
  const best = roots[0];
  return best === undefined ? null : best === t.away ? undefined : best;
}

// A throwaway file: in Claude Code's own temp folder (`/tmp/claude-<uid>/`: the session
// scratchpad, a `git worktree add --detach` made there to test on HEAD) outside the session
// root. Flow counts it neither as task code nor as another repo, so a removed test worktree never
// becomes where the task's checks must run. Any other temp folder (an eval sandbox in
// /private/tmp/e-*) is a project's. Without a root nothing is scratch; macOS's /private is ignored.
const TEMP = /^\/tmp\/claude-\d+\//;
const bare = (path: string): string =>
  plain(path).replace(/^\/private(?=\/)/, "");
export function scratch(path: string, root: string | undefined): boolean {
  if (root === undefined) return false;
  const p = bare(path);
  return TEMP.test(p) && !within(p, bare(root));
}

// The git root of a file in another repo than the session root's (a worktree under it, or a
// second checkout); undefined when it is the same repo or either cannot be told. A new file's
// folder may not exist yet: its nearest parents are asked, three at most.
export async function awayRoot(
  $: EngineInterface,
  path: string,
): Promise<string | undefined> {
  const root = await $.session.root().catch(() => undefined);
  if (!root) return undefined;
  const mine = await toplevel($, root);
  if (!mine) return undefined;
  const theirs = await repoOf($, path);
  return theirs && theirs !== mine ? theirs : undefined;
}

// Whether git places `dir` in the session root's own repo; false when it cannot tell.
export async function sameRepo(
  $: EngineInterface,
  dir: string,
): Promise<boolean> {
  const root = await $.session.root().catch(() => undefined);
  if (!root || !within(dir, root)) return false;
  const mine = await toplevel($, root);
  return !!mine && mine === (await toplevel($, dir)); // the folder itself, no parent
}

// The git root of a file's nearest existing folder, three parents at most.
async function repoOf(
  $: EngineInterface,
  path: string,
): Promise<string | undefined> {
  let dir = path.replace(/\\/g, "/");
  for (let i = 0; i < 4; i += 1) {
    const up = dir.replace(/\/[^/]*$/, "");
    if (!up || up === dir) return undefined;
    dir = up;
    const top = await toplevel($, dir);
    if (top) return top;
  }
  return undefined;
}

// A throwaway file (`scratch`) that git does not place in the session root's own repo: a
// project in that folder (a session in one of its subfolders) keeps its edits.
export async function scratchFile(
  $: EngineInterface,
  path: string,
): Promise<boolean> {
  const root = await $.session.root().catch(() => undefined);
  if (!root || !scratch(path, root)) return false;
  const mine = await toplevel($, root);
  return !mine || (await repoOf($, path)) !== mine;
}

// The worktree's fingerprint: each code file's content (git's blob id, never written), docs
// left out. It names the content, not the change from HEAD, so a commit leaves it as it was.
// Undefined outside git: flow then goes by the tool calls.
export async function worktreePrint(
  $: EngineInterface,
  at?: string, // another repo's folder; default the session root
): Promise<string | undefined> {
  const root = at ?? (await $.session.root().catch(() => undefined));
  if (!root) return undefined;
  const git = (args: string[], stdin?: string) =>
    $.process
      .run(["git", ...args], { cwd: root, stdin, timeoutMs: 10_000 })
      .catch(() => null);
  const scope = ["--", ".", ...DOCS_PATHSPEC];
  // Every path from the repo's top: `git diff` names them so and `hash-object --stdin-paths`
  // reads them so, also when the root is a subfolder of the repo.
  const index = await git(["ls-files", "-s", "--full-name", ...scope]);
  if (!index || index.exitCode !== 0) return undefined;
  const edited = await git([
    "diff",
    "--name-status",
    "--no-renames",
    "--no-ext-diff",
    "--no-relative", // a user's diff.relative would name them from the root again
    ...scope,
  ]);
  const fresh = await git([
    "ls-files",
    "--others",
    "--exclude-standard",
    "--full-name",
    ...scope,
  ]);
  if (!edited || edited.exitCode !== 0 || !fresh || fresh.exitCode !== 0)
    return undefined;
  // The index's blob per path, then what the worktree holds where it differs.
  const blobs = new Map<string, string>();
  for (const line of index.stdout.split("\n")) {
    const [meta, path] = line.split("\t");
    if (path) blobs.set(path, meta?.split(" ")[1] ?? "");
  }
  const reread: string[] = [];
  for (const line of edited.stdout.split("\n")) {
    const [state, path] = line.split("\t");
    if (!path) continue;
    if (state === "D") blobs.delete(path);
    else reread.push(path);
  }
  reread.push(...fresh.stdout.split("\n").filter(Boolean));
  if (reread.length) {
    const hashed = await git(
      ["hash-object", "--stdin-paths"],
      reread.join("\n"),
    );
    if (!hashed || hashed.exitCode !== 0) return undefined;
    const ids = hashed.stdout.split("\n");
    reread.forEach((path, i) => blobs.set(path, ids[i] ?? ""));
  }
  const listing = [...blobs].sort(([x], [y]) => (x < y ? -1 : 1));
  return hashText(listing.map(([path, blob]) => `${path}\0${blob}`).join("\n"));
}
