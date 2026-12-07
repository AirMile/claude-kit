import type { EngineInterface } from "claude-code";

import { reopen } from "./flow-kinds";
import { checkOf } from "./flow-check";
import { isSource, newTask, type Task } from "./flow-policy";
import { load, save, state } from "./flow-state";
import { scratch, toplevel, within, worktreePrint } from "./flow-store";
import { inRoot } from "./spec";

// Where a change of an away task lands (flow-repos.ts): the task's own repo or one of its parts.
// Pure except `shellBefore`/`shellAfter`, which see a shell command change another repo.

// A change at `now` in a further repo `key`: its part, made or reopened. `file`: the path, when
// known (a shell change has none). The task as a whole changed too (its review and verifier are
// stale), its own repo did not. A new part for the session root (`root`) takes that root's
// commands from the own repo, which reads its own again (flow-required.ts).
export function addPart(
  t: Task,
  key: string,
  now: number,
  file?: string,
  root?: string,
): Task {
  const old = t.parts?.[key];
  const files = old?.files ?? [];
  const part: Task = {
    ...(old ? reopen(old, now) : newTask(now, "light")),
    files: file && !files.includes(file) ? [...files, file] : files,
    lastEditAt: now,
    ...(file ? {} : { shell: true as const }), // never dropped with deleted files
  };
  const reread = !old && key === root;
  return {
    ...t,
    ownEditAt: t.ownEditAt ?? t.lastEditAt,
    lastEditAt: Math.max(t.lastEditAt, now),
    parts: { ...t.parts, [key]: part },
    ...(reread
      ? { required: undefined, requiredRoot: undefined, listed: undefined }
      : {}),
  };
}

// A source edit whose repo is now known (`away`: its git root when not the session root's).
// `t` holds the edit as one in the task's own repo (`edited`: the task that first recorded it;
// `before`: the task before it). The first repo away from the session root becomes the task's
// own, as before; the session root's code edited earlier becomes a part, and the own repo then
// starts with no evidence of its own. A later edit in another repo goes to that repo's part and
// leaves the own repo's evidence as it was, unless something else changed it meanwhile.
export function placeEdit(
  t: Task,
  before: Task | undefined,
  edited: Task,
  path: string,
  now: number,
  away: string | undefined,
  root: string | undefined,
  rootTop?: string, // the session root's git root: a session in a subfolder owns all of it
  rootPrint?: string, // at the switch: the session root's print now, when git can tell
): Task {
  const p = path.replace(/\\/g, "/");
  const inSession = (f: string) =>
    root !== undefined && within(inRoot(root, f), rootTop ?? root);
  if (!t.away) {
    if (!away) return t;
    const rootFiles = t.files.filter(
      (f) =>
        f !== p &&
        isSource(f) &&
        !within(inRoot(root ?? "/", f), away) &&
        inSession(f),
    );
    // The evidence before this edit, unless a root edit placed meanwhile is not in it (then the
    // task now, on the safe side).
    const base =
      t.lastEditAt === now && rootFiles.every((f) => before?.files.includes(f))
        ? (before ?? t)
        : t;
    const judged = rootPrint !== undefined && base.basePrint !== undefined;
    const moved = judged && rootPrint !== base.basePrint; // git saw it change, a shell too
    const part =
      root && (rootFiles.length || moved)
        ? {
            ...(judged ? byTime(base, rootPrint) : base),
            files: rootFiles,
            basePrint: undefined,
            parts: undefined,
            ...(moved ? { shell: true as const } : {}),
          }
        : undefined;
    // Evidence so far was the session root's: with a part to hold it, the own repo starts clean.
    const fresh = part ? newTask(t.id, t.track) : t;
    return {
      ...t,
      away,
      basePrint: undefined,
      required: undefined,
      requiredRoot: undefined,
      listed: undefined,
      // Failures seen before the first edit were the session root's, not that repo's.
      baseline: {},
      cmdPassed: undefined,
      cmdBaseline: undefined,
      openKinds: fresh.openKinds,
      closedKinds: fresh.closedKinds,
      closedPrints: fresh.closedPrints,
      failedAt: fresh.failedAt,
      passedAt: fresh.passedAt,
      passedPrints: fresh.passedPrints,
      lastCheckAt: fresh.lastCheckAt,
      checkedPrint: undefined,
      parts: part && root ? { [root]: part } : undefined,
      ownEditAt: now,
    };
  }
  const target = away ?? (inSession(p) ? root : undefined);
  if (target === undefined || target === t.away)
    return { ...t, ownEditAt: Math.max(t.ownEditAt ?? 0, now) };
  // The edit was first taken as the own repo's: put that repo's kinds back while nothing else
  // touched them (another edit or a check meanwhile keeps what it left, on the safe side).
  const untouched =
    before?.away === t.away &&
    t.openKinds === edited.openKinds &&
    t.closedKinds === edited.closedKinds &&
    t.failedAt === edited.failedAt;
  const restored = untouched
    ? {
        ...t,
        openKinds: before.openKinds,
        closedKinds: before.closedKinds,
        closedPrints: before.closedPrints,
        failedAt: before.failedAt,
      }
    : t;
  // The own repo's edit time is set by its own placed edits; a task gone away without one
  // falls back to the time before this edit.
  const own =
    t.ownEditAt ?? (before?.away === t.away ? before.lastEditAt : t.lastEditAt);
  return addPart(
    { ...restored, ownEditAt: own, parts: unplaced(t.parts, p, target, root) },
    target,
    now,
    p,
    root,
  );
}

// A file the away switch put in the session root's part (its repo was not known yet) that is
// another repo's: out of that part, and the part gone when nothing else is in it.
function unplaced(
  parts: Task["parts"],
  p: string,
  target: string,
  root: string | undefined,
): Task["parts"] {
  const part = root && target !== root ? parts?.[root] : undefined;
  if (!root || !part?.files.includes(p)) return parts;
  const files = part.files.filter((f) => f !== p);
  const next = { ...parts };
  if (files.length || part.shell) next[root] = { ...part, files };
  else delete next[root];
  return next;
}

// The session root's evidence by git's print, as a part judges it (by time): only what passed on
// the code as it is now (`print`) stands, and any change since the task began needs it.
function byTime(t: Task, print: string): Task {
  const on = (p: string | undefined) => p === print;
  const passedAt = Object.fromEntries(
    Object.entries(t.passedAt ?? {}).filter(([k]) =>
      on(t.passedPrints?.[k as keyof typeof t.passedPrints]),
    ),
  );
  const cmdPassed = Object.fromEntries(
    Object.entries(t.cmdPassed ?? {}).filter(([, run]) => on(run.print)),
  );
  return {
    ...t,
    passedAt,
    passedPrints: undefined,
    cmdPassed,
    lastCheckAt: on(t.checkedPrint) ? t.lastCheckAt : 0,
    checkedPrint: undefined,
    closedPrints: undefined,
    lastEditAt: print === t.basePrint ? 0 : 1, // before every check that stands
  };
}

// Whether a shell command does more than run checks (and `cd`): only then may it change code.
export function otherWork(command: string): boolean {
  return command
    .split(/&&|\|\||;|\n/)
    .map((s) => s.trim())
    .filter((s) => s && !/^cd(?:\s|$)/.test(s))
    .some(
      (s) => !checkOf(s) || /\s--(?:fix|write)\b|[:-](?:fix|write)\b/.test(s),
    );
}

// A shell command about to run in `dir`, for an away task: the repo it is in, other than the
// task's own, and that repo's print now; undefined when there is nothing to watch.
export async function shellBefore(
  $: EngineInterface,
  dir: string | undefined,
): Promise<{ key: string; print: string } | undefined> {
  await state.lookup;
  await load($);
  const away = state.task?.away;
  if (!away || !dir) return undefined;
  const top = await toplevel($, dir);
  if (!top || top === away) return undefined;
  const root = await $.session.root().catch(() => undefined);
  if (scratch(top, root)) return undefined; // a throwaway test worktree, as for edits
  const rootTop = root ? await toplevel($, root) : undefined;
  const key = top === rootTop && root ? root : top;
  const print = await worktreePrint($, top);
  return print === undefined ? undefined : { key, print };
}

// After the command: code it changed there (a `git subtree pull`, a codemod) is this task's,
// in that repo's part, so it is held until that repo has a passing check.
export async function shellAfter(
  $: EngineInterface,
  seen: { key: string; print: string },
  dir: string,
) {
  const top = (await toplevel($, dir)) ?? dir;
  const after = await worktreePrint($, top);
  if (after === undefined || after === seen.print) return;
  await load($);
  if (!state.task?.away) return;
  const root = await $.session.root().catch(() => undefined);
  state.task = addPart(
    state.task,
    seen.key,
    await $.clock.now(),
    undefined,
    root,
  );
  await save($);
}
