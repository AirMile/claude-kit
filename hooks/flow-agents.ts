import type { EngineInterface } from "claude-code";

import {
  parseReview,
  REVIEW_MARK,
  type Family,
  type ReviewRecord,
} from "./flow-evidence";
import {
  onReview,
  onVerifier,
  onNoReviewer,
  suiteGreen,
  verifierOutcome,
  type Task,
} from "./flow-policy";
import { state, load, save, taskPrint } from "./flow-state";
import { onPlanRan } from "./plan-gate-policy";
import { STAND_IN_MARK, standsIn } from "./stand-in-policy";

// taskId: the task open at the start; an answer for another task's work is dropped. No task
// then: it counts for the task the work starts (a verifier's first edit may create it).
export type ReviewStart = {
  print: string | undefined;
  at: number;
  taskId?: number;
};
// standIn: the user agreed to a Claude stand-in before it started (stand-in-policy.ts).
type Spawn = ReviewStart & {
  kind: "verifier" | "review" | "plan";
  standIn?: true;
  green?: boolean; // a verifier: the suite had passed on this code when it started
};
const otherTask = (task: Task, start: ReviewStart) =>
  start.taskId !== undefined && start.taskId !== task.id;
const spawned = new Map<string, Spawn>();

// Both kinds bind their answer to the code and clock at spawn, never at completion.
// A stand-in plan (STAND_IN_MARK) is recorded only when it stands in: agreed, blind, strong.
export async function flowSpawned(
  $: EngineInterface,
  agentId: string | undefined,
  type: string,
  prompt: string,
  how: { model?: string; fork?: boolean; resumed?: boolean } = {},
) {
  const kind =
    type === "kit:verifier"
      ? "verifier"
      : prompt.includes(REVIEW_MARK)
        ? "review"
        : prompt.includes(STAND_IN_MARK)
          ? "plan"
          : undefined;
  if (!agentId || !kind) return;
  await load($);
  const task = state.task; // the task at spawn, before any await
  const standIn =
    kind !== "verifier" && standsIn(task, kind, how) ? true : undefined;
  if (kind === "plan" && !standIn) return;
  const print = await taskPrint($);
  // Green before and after git ran: an edit meanwhile makes the suite stale, and a test that
  // passes meanwhile came too late.
  const green = [task, state.task].every((t) => !!t && suiteGreen(t, print));
  spawned.set(agentId, {
    kind,
    print,
    green: kind === "verifier" && green,
    at: await $.clock.now(),
    taskId: task?.id,
    ...(standIn ? { standIn } : {}),
  });
}

function agentAnswer(
  task: Task | undefined,
  agentId: string,
  answer: string,
  reason?: string,
): Task | undefined {
  const start = spawned.get(agentId);
  spawned.delete(agentId);
  if (!task || !start || otherTask(task, start)) return undefined;
  if (start.kind === "plan")
    // a whole answer counts (not one cut off by an error or abort), if it started after the
    // last source edit before the request
    return answer.trim() && (reason ?? "answer") === "answer"
      ? onPlanRan(task, start.at, "claude")
      : undefined;
  if (start.kind === "review")
    return onReview(task, reviewRecord(start, "claude", answer));
  const outcome = verifierOutcome(answer, start.green === true);
  return outcome && onVerifier(task, outcome === "pass", start.at, start.print);
}

function reviewRecord(
  start: ReviewStart,
  family: Family,
  answer: string,
  error?: string,
): ReviewRecord {
  const parsed = parseReview(answer);
  return {
    print: start.print,
    at: start.at,
    family,
    ...(error !== undefined && parsed.outcome !== "fail"
      ? ({ outcome: "error", depth: false, error } as const)
      : parsed),
    ...((start as Partial<Spawn>).standIn ? { standIn: true as const } : {}),
  };
}

// A subagent's answer uses the print and time captured by flow-agents.ts.
export async function flowAnswer(
  $: EngineInterface,
  agentId: string,
  answer: string,
  reason?: string,
) {
  await load($);
  const answered = agentAnswer(state.task, agentId, answer, reason);
  if (answered) {
    state.task = answered;
    await save($);
  }
}

export async function flowReviewStart(
  $: EngineInterface,
): Promise<ReviewStart | undefined> {
  await load($);
  if (!state.task) return undefined;
  const taskId = state.task.id; // read before the awaits below
  return {
    print: await taskPrint($),
    at: await $.clock.now(),
    taskId,
  };
}

export async function flowReviewEnd(
  $: EngineInterface,
  start: ReviewStart | undefined,
  family: Family,
  answer: string,
  error?: string,
) {
  await load($);
  if (!state.task || !start || otherTask(state.task, start)) return;
  state.task = onReview(state.task, reviewRecord(start, family, answer, error));
  await save($);
}

export async function flowNoReviewer($: EngineInterface, reason: string) {
  await load($);
  if (!state.task) return;
  state.task = onNoReviewer(state.task, reason, await taskPrint($));
  await save($);
}
