import type { Change, Task } from "./flow-policy";
import type { Level } from "./task-policy";

// The plan gate, pure: a heavy change request (or a council, D3) wants a blind second plan from
// another model family (mcp__kit__delegate role plan) before its first source edit. The want is
// tied to the prompt that asked for the change; growth by file count, a failing check or a short
// follow-up sets none. A plan counts when it started after the last source edit before that
// prompt, so a plan made a prompt earlier still counts and a late answer from before an edit
// does not. plan-gate.ts holds the writers (Edit, Write, run_task, a writing delegate).

// none: no other family was set up to take it; claude: a stand-in the user agreed to
export type PlanBy = "gpt" | "gemini" | "claude" | "none";
export type PlanWant = {
  want: number; // the prompt that asked for it
  since: number; // the last source edit known then: a plan must start after it
  done?: PlanBy; // a plan that counts
  waived?: true; // the user's "skip second opinion"
  observed?: true; // observe mode logged its hold once
};

// Only the user's words waive it; "skip verify" is about verifying, not about the plan.
const WAIVE =
  /\b(?:skip (?:the )?(?:second opinion|second plan|plan gate|blind plan)|no second (?:opinion|plan)|(?:geen|zonder) (?:second opinion|tweede (?:plan|mening))|sla (?:de )?(?:second opinion|plan ?gate|tweede (?:plan|mening)) over)\b/i;
export const waives = (text: string): boolean => WAIVE.test(text);

// A prompt that asked for a design: a heavy change by its own words, or a council. A request of
// its own on the open task counts too (an answer to the chat's question is kept as `continue`);
// a short reply ("ja") never does.
export function wantsPlan(i: {
  event: "none" | "start" | "continue" | "escalate" | "fold";
  change: Change | undefined; // the prompt's own label, not a resumed spec's forced one
  d: Level | undefined;
  thin: boolean;
}): boolean {
  const asked =
    ["start", "fold", "escalate"].includes(i.event) ||
    (i.event === "continue" && !i.thin);
  return asked && (i.change === "heavy" || i.d === 3);
}

// The task after a typed prompt: a new want when it asked for a design (met already by a plan
// that started after `since`), the waiver when the user gave it.
export function onPlanPrompt(
  task: Task | undefined,
  i: {
    wants: boolean;
    now: number;
    since: number;
    planAt: number | undefined; // when the session's last plan that counts started
    planBy: PlanBy | undefined;
    text: string;
  },
): Task | undefined {
  if (!task) return task;
  let plan = task.plan;
  if (i.wants) {
    const met = i.planAt !== undefined && i.planAt > i.since && i.planBy;
    plan = { want: i.now, since: i.since, ...(met ? { done: met } : {}) };
  }
  if (plan && !plan.done && waives(i.text)) plan = { ...plan, waived: true };
  return plan === task.plan ? task : { ...task, plan };
}

// A plan that started at `at` ended: it counts for the open want unless code changed before it.
export function onPlanRan(
  task: Task | undefined,
  at: number,
  by: PlanBy,
): Task | undefined {
  const plan = task?.plan;
  if (!task || !plan || plan.done || at <= plan.since) return task;
  return { ...task, plan: { ...plan, done: by } };
}

// What a delegate answer for role plan says about the plan: a whole answer from GPT or Gemini,
// no other family to ask (counts: the gate cannot ask for what nobody can give), or nothing (a
// run that failed or ended on an error, a Gemini attempt that failed, a bad brief, a writer
// busy: try again). `pinned`: the call named its provider, so another one may still take it.
export function planOutcome(text: string, pinned = false): PlanBy | undefined {
  const lines = text.split("\n");
  const at = lines.indexOf("--- final message ---");
  if (at > 0) {
    const head = lines.slice(0, at).find((l) => /\((?:plan),/.test(l)) ?? "";
    const answer = lines
      .slice(at + 1)
      .join("\n")
      .split("\n---")[0]
      ?.trim();
    if (!answer || answer === "(empty)" || / failed: | ended with: /.test(head))
      return undefined;
    return /^GPT /.test(head) ? "gpt" : "gemini";
  }
  if (pinned || lines.some((l) => /^Gemini could not /.test(l))) return undefined;
  const last = lines.filter(Boolean).at(-1) ?? "";
  if (/^Not delegated: /.test(last) && !/agy|Antigravity/.test(last))
    return "none";
  if (/^Route: Claude/.test(last)) return "none";
  return undefined;
}

// Whether the open task's writers wait for a plan.
export const planWanted = (task: Task | undefined): boolean =>
  !!task?.plan && !task.plan.done && !task.plan.waived;

export function planBlock(task: Task | undefined): string | undefined {
  if (!planWanted(task)) return undefined;
  return (
    "kit plan gate: this change request wants a blind second plan from another model family " +
    "before its first source edit. Call mcp__kit__delegate role plan with a brief that states " +
    "the goal, the facts and the constraints but not your own solution; weigh its answer, then " +
    "edit. No other family with room: kit asks the user whether a Claude model stands in. " +
    'The user can say "skip second opinion" or run /plangate off.'
  );
}
