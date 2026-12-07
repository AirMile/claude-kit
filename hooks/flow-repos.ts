import type { EngineInterface } from "claude-code";

import { checkNeeds } from "./flow-advice";
import type { Task } from "./flow-policy";
import { commandsMissing, requiredMissing } from "./flow-required";
import { within } from "./flow-store";
import { inRoot } from "./spec";

const ABSOLUTE = /^(\/|[a-zA-Z]:[\\/])/;

// A task whose code is in more than one repo, pure except `present` (flow-place.ts puts an edit
// in its repo). The task's own repo is the first one away from the session root (flow.ts's
// `away`); each further repo, the session root's own included once code changed there too, is a
// part: a sub-task with its own files, commands and check evidence, judged by tool calls. A
// check counts for the repo it ran in, and the task holds until every repo whose code changed
// has a passing check of its own.

// A part judged as the task's track asks (light: one passing check; else its listed kinds).
const view = (t: Task, part: Task): Task => ({ ...part, track: t.track });

const partChecked = (t: Task, part: Task): boolean => {
  const v = view(t, part);
  return (
    v.lastEditAt === 0 ||
    (!(v.openKinds ?? []).length &&
      v.lastCheckAt > v.lastEditAt &&
      !requiredMissing(v, undefined).length &&
      !commandsMissing(v, undefined).length)
  );
};

// The other repos still owed a passing check on their latest code.
export const openParts = (t: Task): [string, Task][] =>
  Object.entries(t.parts ?? {}).filter(([, part]) => !partChecked(t, part));

// What each open part still needs, for the hold's list.
export function partNeeds(t: Task): string[] {
  return openParts(t).flatMap(([repo, part]) => {
    const needs = checkNeeds(view(t, part), undefined);
    return needs.length
      ? needs.map((n) => `${n} in ${repo}`)
      : [`a passing check in ${repo} on its latest code`];
  });
}

// The hold's sentence for the other repos; undefined when none is open.
export function partSentence(t: Task): string | undefined {
  const open = openParts(t);
  if (!open.length) return undefined;
  const files = open.flatMap(([, part]) => part.files).slice(0, 3);
  return (
    `kit flow: code in ${open.map(([repo]) => repo).join(" and ")} changed too` +
    `${files.length ? ` (${files.join(", ")})` : ""} and still needs ${partNeeds(t).join("; ")}. ` +
    "A check counts only for the repo it runs in: cd <repo> && <check>."
  );
}

// Every failing check of the task, its parts' included: levels rise on the first one only.
export const failures = (t: Task): number =>
  Object.values(t.parts ?? {}).reduce((n, part) => n + part.failed, t.failed);

// The task without files that are gone from disk and that git never tracked (a deleted probe or
// temp file): the hold names what is there. A deleted tracked file is a change and stays. A part
// whose files are all gone that way no longer holds; one a shell command changed stays. Unknown → kept.
export async function present(
  $: EngineInterface,
  t: Task | undefined,
): Promise<Task | undefined> {
  if (!t) return t;
  const root = await $.session.root().catch(() => undefined);
  const repos = [t.away, ...Object.keys(t.parts ?? {}), root].filter(
    (r): r is string => !!r,
  );
  const gone = async (f: string): Promise<boolean> => {
    if (root === undefined && !ABSOLUTE.test(f)) return false;
    const path = inRoot(root ?? "", f);
    if (await $.fs.exists(path).catch(() => true)) return false;
    const repo = repos
      .filter((r) => within(path, r))
      .sort((x, y) => y.length - x.length)[0];
    if (!repo) return true;
    const r = await $.process
      // in HEAD or the index: a deletion git knows (staged too) is a change
      .run(
        ["git", "ls-files", "--error-unmatch", "--with-tree=HEAD", "--", path],
        {
          cwd: repo,
          timeoutMs: 10_000,
        },
      )
      .catch(() => null);
    return !!r && r.exitCode !== 0; // git could not run: kept
  };
  const keep = async (files: string[]) => {
    const out = await Promise.all(files.map(gone));
    return files.filter((_, i) => !out[i]);
  };
  const files = await keep(t.files);
  let parts = t.parts;
  let dropped = files.length !== t.files.length;
  if (t.parts) {
    const next: Record<string, Task> = {};
    for (const [repo, part] of Object.entries(t.parts)) {
      const left = await keep(part.files);
      if (left.length !== part.files.length) dropped = true;
      if (left.length || !part.files.length || part.shell)
        next[repo] = { ...part, files: left };
    }
    parts = Object.keys(next).length ? next : undefined;
  }
  return dropped ? { ...t, files, parts } : t;
}
