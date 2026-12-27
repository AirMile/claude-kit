import type { CommandSpec, EngineInterface, On } from "claude-code";

import { pruneChats } from "./chat-store";
import {
  backgroundFile,
  HINT_MS,
  isHeavy,
  MAX_CHECKS,
  MAX_HOLD_MS,
  MAX_WAIT_MS,
  queueKey,
  readSlot,
  type Runs,
  type Slot,
  slotNote,
  slowNote,
  slowSuite,
  statusText,
  withRun,
} from "./check-queue-policy";

// The check queue: one heavy check at a time on this machine, over all chats and projects
// (check-queue-policy.ts says what is heavy). The slot is held by a child process
// (check-queue.cjs), so the system frees it when a chat dies. Every failure here lets the check
// run: the queue never refuses one. `/checkqueue off` switches it off for every chat.

const OFF = "kit:checkqueue-off";
// One entry per check, not one for all: chats write at the same moment, and in a shared entry the
// last writer drops the other's run (its check then starts beside this one, unknown).
const RUNS = "kit:checkqueue-run:";
const HINT = "kit:checkqueue-hint:"; // per project, when it was last told its suite is slow

export const checkQueueCommand: CommandSpec = {
  name: "checkqueue",
  description: "kit: one heavy check at a time on this machine (on by default)",
  argumentHint: "[on | off | status]",
  immediate: true,
};

// This chat's mark in the environment while it holds the slot: a chat that its check starts (an
// eval, `claude -p`) reads another chat's mark and does not wait for the check it is part of.
const own = Math.random().toString(36).slice(2);

async function isOff($: EngineInterface): Promise<boolean> {
  return (await $.store.get(OFF).catch(() => undefined)) === true;
}

async function readRuns($: EngineInterface, key: string) {
  const runs = (await $.store.get(RUNS + key).catch(() => undefined)) as
    Runs | undefined;
  return Array.isArray(runs?.ms) ? runs : undefined;
}

async function keepRun($: EngineInterface, key: string, ms: number) {
  const now = await $.clock.now();
  const known = await readRuns($, key);
  const runs = withRun(known, ms, now);
  if (!runs) return;
  await $.store.set(RUNS + key, runs);
  if (!known) await pruneChats($, RUNS, RUNS + key, MAX_CHECKS);
}

async function allRuns($: EngineInterface): Promise<Record<string, Runs>> {
  const all: Record<string, Runs> = {};
  for (const key of await $.store.keys().catch(() => [])) {
    const name = key.startsWith(RUNS) ? key.slice(RUNS.length) : undefined;
    const runs = name && (await readRuns($, name));
    if (runs) all[name] = runs;
  }
  return all;
}

async function nested($: EngineInterface): Promise<boolean> {
  const mark = await $.env.get("KIT_CHECK_QUEUE").catch(() => undefined);
  return !!mark && mark !== own;
}

// Only a word to the user: one that fails must not lose the slot behind it.
function status($: EngineInterface, text: string | undefined) {
  try {
    $.ui.status(text);
  } catch {
    // no status line here
  }
}

type Lease = Slot & {
  unmark: () => Promise<void>;
  release: () => Promise<void>;
};

async function acquire(
  $: EngineInterface,
  key: string,
  maxWait: number,
): Promise<Lease> {
  const child = $.process.spawn({
    argv: [
      "node",
      `${$.plugin.root}/hooks/check-queue.cjs`,
      "hold",
      String(Math.round(maxWait)),
      String(MAX_HOLD_MS),
      key,
    ],
  });
  let line = "";
  const told = $.clock.after(1500, () =>
    status($, "kit queue: waiting for another heavy check on this machine"),
  );
  // The helper keeps its own time; one that hangs before it can must not hold up the check.
  let late: { cancel: () => void } | undefined;
  const over = new Promise<undefined>((resolve) => {
    late = $.clock.after(maxWait + 10_000, () => resolve(undefined));
  });
  try {
    while (!line.includes("\n")) {
      const got = await Promise.race([child.next(), over]);
      if (!got || got.done) break;
      if (got.value.stream === "stdout") line += got.value.text;
    }
  } catch {
    // no node here, or the call was interrupted: no slot
  }
  told?.cancel();
  late?.cancel();
  status($, undefined);
  const slot = readSlot(line);
  const held = slot.slot === "held";
  if (held) await $.env.set("KIT_CHECK_QUEUE", own).catch(() => undefined);
  let open = true;
  let marked = held;
  const unmark = async () => {
    if (!marked) return;
    try {
      await $.env.set("KIT_CHECK_QUEUE", undefined);
      marked = false;
    } catch {
      // still marked: release tries again
    }
  };
  return {
    ...slot,
    unmark,
    release: async () => {
      if (!open) return;
      open = false;
      // The mark first: once the child is gone, this chat's next check may set it again.
      await unmark();
      void child.return(undefined as never).catch(() => {}); // ends the child
    },
  };
}

// Waits until nothing writes a background command's output any more.
async function outputDone($: EngineInterface, file: string): Promise<boolean> {
  const ran = await $.process
    .run(["node", `${$.plugin.root}/hooks/check-queue.cjs`, "writers", file], {
      timeoutMs: 10 * 60_000,
    })
    .catch(() => undefined);
  return ran?.exitCode === 0;
}

async function backgroundDone($: EngineInterface, file: string) {
  const from = await $.clock.now();
  for (;;) {
    const at = await $.clock.now();
    if (await outputDone($, file)) return true;
    const now = await $.clock.now();
    // An answer within the ten minutes is "cannot tell"; else look again, up to the longest hold.
    if (now - at < 9 * 60_000 || now - from >= MAX_HOLD_MS) return false;
  }
}

// A word about a test suite that keeps taking long, once a week per project. A run in the
// background is timed later, so its own time counts from the next run on.
async function slowHint(
  $: EngineInterface,
  key: string,
): Promise<string | undefined> {
  const runs = await readRuns($, key);
  const project = slowSuite(key, runs);
  if (!runs || project === undefined) return undefined;
  const now = await $.clock.now();
  const told = (await $.store.get(HINT + project)) as
    { at?: number } | undefined;
  if (now - (told?.at ?? 0) < HINT_MS) return undefined;
  await pruneChats($, HINT, HINT + project, MAX_CHECKS);
  await $.store.set(HINT + project, { at: now });
  return slowNote(key, runs);
}

export type Turn = {
  note?: string;
  // The check ended (`background`: its call did, the command goes on). Never throws.
  done: (background?: { file?: string }) => Promise<void>;
  // The check did not run (refused, or the call broke off): nothing to time.
  drop: () => Promise<void>;
};

// This check's turn: waits for the slot when it is heavy. undefined: not one for the queue.
export async function checkTurn(
  $: EngineInterface,
  key: string | undefined,
  maxWait = MAX_WAIT_MS,
): Promise<Turn | undefined> {
  if (!key || (await isOff($)) || (await nested($))) return undefined;
  const lease = isHeavy(await readRuns($, key))
    ? await acquire($, key, Math.min(maxWait, MAX_WAIT_MS)).catch(
        () => undefined,
      )
    : undefined;
  const release = async () => lease?.release();
  const began = await $.clock.now().catch(() => undefined); // no clock: not timed, still run
  const time = async () => {
    if (began !== undefined)
      await keepRun($, key, (await $.clock.now()) - began);
  };
  return {
    note: lease && slotNote(lease),
    drop: release,
    done: async (background) => {
      if (!background) {
        await release();
        return time().catch(() => {});
      }
      // The call goes back now; the slot stays taken while the command runs. It has its
      // environment, so the mark goes: another chat started meanwhile is no part of it.
      await lease?.unmark();
      void (async () => {
        try {
          if (background.file && (await backgroundDone($, background.file)))
            await time();
        } finally {
          await release();
        }
      })().catch(() => {});
    },
  };
}

export function checkQueue(on: On) {
  on("tool.call", { tool: "Bash" }, async ($, e, next) => {
    const root = (await $.session.root().catch(() => undefined)) ?? "";
    const key = queueKey(e.command, root);
    const turn = await checkTurn($, key).catch(() => undefined);
    if (!turn) return next(e);
    let ran;
    try {
      ran = await next(e);
    } catch (err) {
      await turn.drop();
      throw err;
    }
    if (ran.deny !== undefined) {
      await turn.drop();
      return ran;
    }
    await turn.done(backgroundFile(ran.result, ran.text));
    // Not to a subagent: the user would not read it, and the week would be used up.
    const hint =
      key && !e.agentId
        ? await slowHint($, key).catch(() => undefined)
        : undefined;
    const notes = [turn.note, hint].filter((note) => !!note) as string[];
    return notes.length
      ? { ...ran, context: [...(ran.context ?? []), ...notes] }
      : ran;
  });

  on("command.run", { command: "checkqueue" }, async ($, e) => {
    const verb = e.args.trim().toLowerCase();
    if (verb === "off" || verb === "on")
      await $.store.set(OFF, verb === "off").catch(() => {});
    return { text: statusText(await isOff($), await allRuns($)) };
  });
}
