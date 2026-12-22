import type { CommandSpec, EngineInterface, On } from "claude-code";

import { GATE_MODES, type GateMode, modeOf } from "./commit-gate-policy";
import { isSource } from "./flow-policy";
import { load, save, state } from "./flow-state";
import { log, readLog, scratchFile } from "./flow-store";
import { clean } from "./guard-policy";
import {
  onPlanPrompt,
  onPlanRan,
  type PlanBy,
  planBlock,
  planOutcome,
  planWanted,
  wantsPlan,
} from "./plan-gate-policy";

// The plan gate (plan-gate-policy.ts says when): while a heavy change request still wants its
// blind second plan, the writers wait: Edit, Write, NotebookEdit (this chat and its subagents), run_task
// and a writing delegate. Modes per project as the commit gate's: on (default), observe (logs
// `plan-observe` to flow's log once per request, holds nothing), off. Kept in $.store.

const KEY = "kit:plangate";
const OBSERVED = "plan-observe";

export const planGateCommand: CommandSpec = {
  name: "plangate",
  description:
    "kit: hold the first edit of a heavy change until a blind second plan ran (on by default; observe only logs)",
  argumentHint: "[on | observe | off | status]",
  immediate: true,
};

// Per session: the last plan that counts (its start) and the last source edit, across tasks.
// Keyed by the session flow loaded (call after load()): no await, so flowEdit's step from read
// to save stays in one piece.
const memo: {
  session?: string;
  planAt?: number;
  planBy?: PlanBy;
  editAt?: number;
} = {};
function mine() {
  const id = state.loadedFor ?? state.unreadFor ?? "";
  if (memo.session !== id) {
    memo.session = id;
    memo.planAt = memo.planBy = memo.editAt = undefined;
  }
  return memo;
}

const key = (dir: string) => clean(dir).replace(/\/$/, "").toLowerCase();

async function stored($: EngineInterface): Promise<Record<string, unknown>> {
  const s = await $.store.get(KEY).catch(() => undefined);
  return s && typeof s === "object"
    ? { ...(s as Record<string, unknown>) }
    : {};
}

async function modeHere($: EngineInterface): Promise<GateMode> {
  const dir = await $.session.root().catch(() => undefined);
  return dir ? modeOf(await stored($), key(dir)) : "on";
}

export async function planGateCommandRun(
  $: EngineInterface,
  e: { args: string },
) {
  const dir = await $.session.root().catch(() => undefined);
  if (!dir) return { text: "kit plan gate: no project folder here." };
  const verb = e.args.trim().toLowerCase() || "status";
  const k = key(dir);
  if ((GATE_MODES as readonly string[]).includes(verb)) {
    const all = await stored($);
    for (const r of Object.keys(all))
      if (k === r || k.startsWith(`${r}/`) || r.startsWith(`${k}/`))
        delete all[r];
    if (verb !== "on") all[k] = verb;
    await $.store.set(KEY, all).catch(() => {});
  }
  const lines = [
    `kit plan gate: ${modeOf(await stored($), k)} for this project`,
  ];
  const seen = (await readLog($)).filter(
    (l) => l.event === OBSERVED && (l.text === k || l.text.startsWith(`${k}/`)),
  );
  lines.push(
    seen.length
      ? `would have held ${seen.length} request${seen.length === 1 ? "" : "s"} for a second plan (kept 14 days)`
      : "no request it would have held (kept 14 days)",
  );
  return { text: lines.join("\n") };
}

// flow.ts, after a typed prompt set the task: a design request's want, or the user's waiver.
export async function planPrompt(
  $: EngineInterface,
  i: Parameters<typeof wantsPlan>[0] & { text: string; now: number },
) {
  const m = mine();
  const before = state.task?.plan;
  state.task = onPlanPrompt(state.task, {
    wants: wantsPlan(i),
    now: i.now,
    since: Math.max(m.editAt ?? 0, state.task?.lastEditAt ?? 0),
    planAt: m.planAt,
    planBy: m.planBy,
    text: i.text,
  });
  const plan = state.task?.plan;
  return plan &&
    plan !== before &&
    plan.want === i.now &&
    // observe measures what the chat does unasked, so it gets no note either
    (await modeHere($)) === "on"
    ? plan.done
      ? `kit plan gate: the second plan from earlier in this chat (${plan.done}) counts for this request.`
      : "kit plan gate: this request's first source edit waits for a blind second plan (mcp__kit__delegate role plan; the brief states goal, facts and constraints, never your own solution)."
    : undefined;
}

// Why a writer waits, or undefined. Observe mode logs the hold once per request instead.
export async function planHold(
  $: EngineInterface,
): Promise<string | undefined> {
  // The task first: with nothing to hold, a writer goes on without waiting for the root.
  await load($);
  if (!planBlock(state.task)) return undefined;
  const mode = await modeHere($);
  await load($); // the task again: another hook may have moved it meanwhile
  const block = mode === "off" ? undefined : planBlock(state.task);
  if (!block || mode === "on") return block;
  const task = state.task;
  if (task?.plan && !task.plan.observed) {
    // marked before any await, so writers at once log it once
    state.task = { ...task, plan: { ...task.plan, observed: true } };
    await save($);
    const dir = await $.session.root().catch(() => "");
    await log($, {
      event: OBSERVED,
      task: task.id,
      track: task.track,
      text: dir ? key(dir) : "",
      reason: "no second plan before the first edit",
    }).catch(() => {});
  }
  return undefined;
}

// Whether the open task's writers wait for a plan here (the gate on, not observe or off): only
// then is a Claude stand-in worth asking the user about (delegate.ts).
export async function planWaits($: EngineInterface): Promise<boolean> {
  await load($);
  return planWanted(state.task) && (await modeHere($)) === "on";
}

// delegate.ts: a role plan run that started at `at` answered with `text`.
export async function planRan(
  $: EngineInterface,
  at: number,
  text: string,
  pinned = false,
) {
  const by = planOutcome(text, pinned);
  if (by) await planDone($, at, by);
}

// A plan that counts and started at `at` ended (planRan, or a Claude planner: flow-agents.ts).
export async function planDone($: EngineInterface, at: number, by: PlanBy) {
  await load($);
  const m = mine();
  if (m.planAt === undefined || at > m.planAt) [m.planAt, m.planBy] = [at, by];
  const next = onPlanRan(state.task, at, by);
  if (next !== state.task) {
    state.task = next;
    await save($);
  }
}

// flow.ts: a source edit flow counted (scratch files left out), by this chat, a subagent or GPT.
export function planEdited(at: number) {
  mine().editAt = at;
}

export function planGate(on: On) {
  on(
    "tool.call",
    { tool: ["Edit", "Write", "NotebookEdit"] },
    async ($, e, next) => {
      const w = e as { file_path?: string; notebook_path?: string };
      const path = w.file_path ?? w.notebook_path ?? "";
      // git (the scratch test) only when there is something to hold.
      if (isSource(path.replace(/\\/g, "/"))) {
        await load($);
        const block =
          planBlock(state.task) && !(await scratchFile($, path))
            ? await planHold($)
            : undefined;
        if (block) return { deny: block };
      }
      const ran = await next(e);
      // flow counts Edit and Write; a notebook is code too, so its edit voids an older plan
      if (
        w.notebook_path !== undefined &&
        ran.deny === undefined &&
        !ran.isError &&
        isSource(path.replace(/\\/g, "/")) &&
        !(await scratchFile($, path))
      ) {
        await load($);
        planEdited(await $.clock.now());
      }
      return ran;
    },
  );
  on("command.run", { command: "plangate" }, planGateCommandRun);
}
