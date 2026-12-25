import type { EngineInterface } from "claude-code";

// Where a shell command works: the folder of a leading `cd`, each `git -C`, and a `~` the shell
// would make the home folder. Anything else it computes is not resolved: undefined.

// The home folder `~` stands for in this command; undefined when the command names HOME itself
// (it may set another), in quoted pieces too.
export const homeIn = (
  command: string,
  home: string | undefined,
): string | undefined =>
  home && !/\bHOME\b/.test(command.replace(/["'\\]/g, ""))
    ? home.replace(/\/+$/, "")
    : undefined;

// A word as typed whose leading unquoted `~` is the home folder: that folder and the rest of the
// word. Undefined for `~user`, `~+`, a quote right after the `~`, or no known home.
export function tilde(
  word: string,
  home: string | undefined,
): { home: string; rest: string } | undefined {
  return home && /^~(?:\/|$)/.test(word)
    ? { home, rest: word.slice(1) }
    : undefined;
}

// One folder word, quotes off, against `base` when relative.
function folder(
  word: string,
  base: string | undefined,
  home: string | undefined,
): string | undefined {
  const at = tilde(word, home);
  if (at)
    return /[$`*?[\]{}'"\\]/.test(at.rest) ? undefined : at.home + at.rest;
  const dir = word.replace(/^["']|["']$/g, "");
  if (!dir || /^[~$]/.test(dir)) return undefined; // not resolved here: counts nowhere
  if (/^(?:[a-zA-Z]:)?[\\/]/.test(dir)) return dir;
  return base ? `${base.replace(/[\\/]+$/, "")}/${dir}` : undefined;
}

// Where a command runs: a leading `cd <dir> &&`, else `base`, the session's folder. Any other
// `cd` (`;` after it, a second one) is not followed.
export function cdTarget(
  command: string,
  base: string | undefined,
  home: string | undefined,
): string | undefined {
  // Every cd the shell may run (`command cd`, `builtin cd`, a quoted "cd" where a command
  // starts too); other quoted text (a test filter `-t "cd"`) and comments left out.
  const cds = command
    .replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, (q, at: number) =>
      /^["'](?:cd|pushd|popd)["']$/.test(q) &&
      /(?:^|[;&|(\n]|\b(?:command|builtin|exec|then|do|else))\s*$/.test(
        command.slice(0, at),
      )
        ? "cd"
        : '""',
    )
    .replace(/(^|\s)#[^\n]*/g, "$1")
    .match(/(?<![\w./-])(?:cd|pushd|popd)(?![\w./-])/g);
  if (!cds) return base;
  const m = /^\s*cd\s+("[^"]+"|'[^']+'|[^\s;&|]+)\s*&&/.exec(command);
  if (!m || cds.length > 1) return undefined;
  return folder(m[1]!, base, homeIn(command, home));
}

// The folders a command works in: its own, and each `git -C <dir>` (against its own when
// relative).
export function gitDirs(
  command: string,
  dir: string | undefined,
  home: string | undefined,
): string[] {
  const dirs = new Set<string>(dir ? [dir] : []);
  for (const m of command.matchAll(
    /\bgit\s+-C\s+("[^"]+"|'[^']+'|[^\s;&|]+)/g,
  )) {
    const to = folder(m[1] ?? "", dir, homeIn(command, home));
    if (to) dirs.add(to);
  }
  return [...dirs];
}

// The user's home folder, asked only for a command with a `~`.
export async function homeOf(
  $: EngineInterface,
  command: string,
): Promise<string | undefined> {
  return command.includes("~")
    ? await $.env.get("HOME").catch(() => undefined)
    : undefined;
}

// The folder the shell is in now; the session root when that is not known.
export async function shellHere(
  $: EngineInterface,
): Promise<string | undefined> {
  return (
    (await $.session.cwd().catch(() => undefined)) ??
    (await $.session.root().catch(() => undefined))
  );
}

// Both for a Bash call: where it runs, and every folder it works in.
export async function shellDirs(
  $: EngineInterface,
  command: string,
): Promise<{ dir: string | undefined; dirs: string[] }> {
  const base = await shellHere($);
  const home = await homeOf($, command);
  const dir = cdTarget(command, base, home);
  return { dir, dirs: gitDirs(command, dir, home) };
}
