import type { EngineInterface } from "claude-code";

import type { Verified } from "./commit-gate-policy";
import { reopen } from "./flow-evidence";
import { maxTrack, sizeTrack, type Task } from "./flow-policy";
import { editOf } from "./flow-required";
import { loadTask, saveTask, worktreePrint } from "./flow-store";

// Shared by the turn and agent glue: one session's task in memory, backed by $.store.
// `unreadFor`: the session whose stored task could not be read yet; until it is, the task in
// memory holds what this session did meanwhile; `block`, a readiness block a turn wrote then
// with no task in memory, goes on the stored task once it is read.
export const state: {
  task?: Task;
  last?: Verified; // what this chat verified and closed last, for the commit's stamp; not stored
  // The last typed prompt was a bare "skip verify" with no task open: it waives that turn's commits.
  waived?: boolean;
  loadedFor?: string;
  unreadFor?: string;
  block?: { for: string; text: string };
  lookup?: Promise<unknown>; // edits' repo lookups still running (flow.ts): checks and the commit gate wait
  lookups?: number; // how many have started: a judgement made while one began is made again
  // With no task open: a shell command changed the session root since its baseline print
  // (flow.ts's promptPrint); a task that baseline opens takes it as its `rootShell`.
  rootShell?: true;
} = {};

// Changes when code does: by an edit's tool call, or in git (a shell command). Two marks that are
// the same: no code changed between them.
export async function codeMark($: EngineInterface): Promise<string> {
  await load($);
  const print = await worktreePrint($);
  return `${state.task?.lastEditAt ?? 0} ${print ?? ""}`;
}

// `judge` once no repo lookup runs, again (a few times at most) when one started meanwhile.
export async function settled<T>(judge: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i += 1) {
    const seen = state.lookups ?? 0;
    await state.lookup;
    const verdict = await judge();
    if ((state.lookups ?? 0) === seen || i >= 4) return verdict;
  }
}

// true once the session's stored task is known.
export async function load($: EngineInterface): Promise<boolean> {
  const id = await $.session.id().catch(() => "");
  if (state.loadedFor === id) return true;
  if (state.unreadFor !== id) {
    state.last = undefined; // another session's, as is a waiver
    state.waived = undefined;
  }
  let stored: Task | undefined;
  try {
    stored = await loadTask($, id);
  } catch {
    if (state.unreadFor !== id) {
      state.task = undefined; // another session's task is not this one's
      state.block = undefined;
    }
    state.unreadFor = id;
    state.loadedFor = undefined;
    return false; // the next flow event tries again
  }
  const meanwhile = state.unreadFor === id ? state.task : undefined;
  state.loadedFor = id;
  state.unreadFor = undefined;
  state.task = joined(stored, meanwhile);
  // Only this session's, and only when no later turn wrote one on the task in memory.
  if (state.block?.for === id && stored && state.task && !meanwhile?.readiness)
    state.task = { ...state.task, readiness: state.block.text };
  state.block = undefined;
  return true;
}

const TRACKS: Task["track"][] = ["light", "medium", "heavy"];

// Both halves' further repos; a half away in another repo becomes that repo's part, and the
// stored task's own repo is never one of its parts.
function mergedParts(
  base: Task,
  meanwhile: Task,
  otherAway: string | undefined,
): Record<string, Task> {
  const parts: Record<string, Task> = { ...base.parts, ...meanwhile.parts };
  if (otherAway)
    parts[otherAway] = { ...meanwhile, parts: undefined, away: undefined };
  if (base.away) delete parts[base.away];
  return parts;
}

// The stored task goes on; edits made while it could not be read join it, so the gate still
// sees them.
function joined(stored?: Task, meanwhile?: Task): Task | undefined {
  if (!stored || !meanwhile) return stored ?? meanwhile;
  // An edit since reopens what passed before it, as flow-policy's onEdit does.
  const base =
    meanwhile.lastEditAt > stored.lastEditAt
      ? reopen(stored, meanwhile.lastEditAt)
      : stored;
  const files = [...new Set([...stored.files, ...meanwhile.files])];
  // Both halves may be light while all their files together are not. Growth past the stored
  // track raises the stored task's Verify level, as an edit's growth does (flow.ts).
  const grown = maxTrack(
    maxTrack(base.track, meanwhile.track),
    sizeTrack({ ...base, files }),
  );
  const gateV = Math.max(base.gateV ?? 0, meanwhile.gateV ?? 0) || undefined;
  // One step per track passed, as each growth note raises it once (on the safe side when one
  // edit jumps two).
  const steps = TRACKS.indexOf(grown) - TRACKS.indexOf(base.track);
  const raised =
    steps > 0 && base.levels
      ? Math.min(3, (base.gateV ?? base.levels.v) + steps)
      : 0;
  const otherAway =
    meanwhile.away && base.away && meanwhile.away !== base.away
      ? meanwhile.away
      : undefined;
  return {
    ...base,
    // Code in another repo meanwhile: the whole task goes by tool calls from now (flow.ts).
    // Its commands are read again, from both repos.
    ...(meanwhile.away && !base.away
      ? {
          away: meanwhile.away,
          basePrint: undefined,
          required: undefined,
          requiredRoot: undefined,
          listed: undefined,
          baseline: {},
          cmdPassed: undefined,
          cmdBaseline: undefined,
        }
      : {}),
    files,
    // Further repos from either half; the own repo's edit time is the later of both. Code in
    // another away repo meanwhile becomes that repo's part, so it still needs its own check.
    ...(base.parts || meanwhile.parts || otherAway
      ? {
          parts: mergedParts(base, meanwhile, otherAway),
          ownEditAt: Math.max(
            editOf(base),
            otherAway
              ? (meanwhile.parts?.[base.away ?? ""]?.lastEditAt ?? 0)
              : editOf(meanwhile),
          ),
        }
      : {}),
    lastEditAt: Math.max(stored.lastEditAt, meanwhile.lastEditAt),
    readiness: meanwhile.readiness ?? stored.readiness,
    ...((meanwhile.plan ?? stored.plan)
      ? { plan: meanwhile.plan ?? stored.plan }
      : {}),
    // an answer given meanwhile (a stand-in dialog) joins the stored ones
    ...((meanwhile.standIn ?? stored.standIn)
      ? { standIn: { ...stored.standIn, ...meanwhile.standIn } }
      : {}),
    // Who wrote and how big it got may only grow: a review must still see every writer.
    track: grown,
    gateV: (Math.max(gateV ?? 0, raised) || undefined) as Task["gateV"],
    spec: base.spec || meanwhile.spec,
    gptWrote: base.gptWrote || meanwhile.gptWrote || undefined,
    claudeWrote: base.claudeWrote || meanwhile.claudeWrote || undefined,
    rootShell: base.rootShell || meanwhile.rootShell || undefined,
  };
}

// The print the open task is judged by: none for a task whose code is in another repo
// (flow.ts's `away`), which goes by tool calls; the session root's otherwise.
export async function taskPrint(
  $: EngineInterface,
): Promise<string | undefined> {
  return state.task?.away ? undefined : worktreePrint($);
}

// Nothing is written while the stored task is unread: the task in memory may be only part of
// it, and would replace it.
export async function save($: EngineInterface) {
  if (state.loadedFor === undefined) return;
  await saveTask($, state.loadedFor, state.task);
}
