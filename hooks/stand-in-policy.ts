import { family } from "./model-policy";
import type { Task } from "./flow-policy";

// A Claude stand-in, pure: when GPT has no room for a heavy request's
// blind second plan or a V3 task's review, kit asks the user once per task and role whether a
// model of Claude's own family may give it (stand-in.ts asks, in the engine's own dialog). Only
// on their yes does a Claude subagent's plan count for the plan gate, or a Claude review at V3;
// a no stands for the rest of the task (wait for room, or the waiver). The yes binds work that
// starts after it: a stamp at spawn, never at the answer. On Claude Max a second plan is Claude's
// whenever GPT has less room (pace.ts): no question, the same mark and the same demands (freshEyes).

export type StandInRole = "plan" | "review";
export type Consent = { ok: boolean; at: number };
export type StandIns = Partial<Record<StandInRole, Consent>>;

// Carried word for word into a Claude plan's prompt: how flow-agents.ts knows the subagent.
export const STAND_IN_MARK =
  "kit stand-in: a blind second plan from Claude's own family; plan from the brief alone";

export const YES = "Yes, Claude stands in";
export const NO = "No: wait or waive";
// The dialog's answer: true for its yes label or a bare yes typed under "Other", false for its
// no label or a bare no; anything else (a yes with a "but", a question) is no answer.
const BARE_YES =
  /^(?:yes|yep|ja|ok|okay|oké|akkoord|prima|sure|is goed|doe maar)(?:,? (?:doe maar|graag|please|go ahead))?$/;
const BARE_NO = /^(?:no|nope|nee|niet)$/;
export function answerOf(answer: string): boolean | undefined {
  if (answer === YES) return true;
  if (answer === NO) return false;
  const bare = answer.trim().toLowerCase().replace(/[.!,\s]+$/, "");
  if (BARE_YES.test(bare)) return true;
  if (BARE_NO.test(bare)) return false;
  return undefined;
}

export const consentOf = (
  task: Task | undefined,
  role: StandInRole,
): Consent | undefined => task?.standIn?.[role];
export const agreed = (task: Task | undefined, role: StandInRole): boolean =>
  consentOf(task, role)?.ok === true;

export const onConsent = (
  task: Task,
  role: StandInRole,
  ok: boolean,
  at: number,
): Task => ({ ...task, standIn: { ...task.standIn, [role]: { ok, at } } });

// A stand-in runs on the strongest Claude models only: opus or fable, whatever the plan picks.
export const strongEnough = (model: string | undefined): boolean =>
  ["opus", "fable"].includes(family(model ?? "") ?? "");

type Spawn = { model?: string; fork?: boolean; resumed?: boolean };
// A fresh pair of eyes: no fork (it carries this chat's own plan, so it is not blind), not
// resumed (it started before, with what it knew then) and on a strong model.
export const freshEyes = (spawn: Spawn): boolean =>
  !spawn.fork && !spawn.resumed && strongEnough(spawn.model);

// The subagent counts as this role's stand-in: the user agreed before it started.
export const standsIn = (
  task: Task | undefined,
  role: StandInRole,
  spawn: Spawn,
): boolean => agreed(task, role) && freshEyes(spawn);

const WHAT: Record<StandInRole, string> = {
  plan: "the blind second plan",
  review: "the review of this V3 task",
};
const WAIVER: Record<StandInRole, string> = {
  plan: "skip second opinion",
  review: "skip verify",
};

export function question(role: StandInRole, model: string): string {
  return (
    `GPT has no room for ${WHAT[role]}. May a fresh Claude ${model} subagent ` +
    "stand in (same family as this chat, so a weaker second opinion)?"
  );
}

// What the chat does after the user's answer. `footer`: the review's verdict instructions.
export function goAhead(
  role: StandInRole,
  model: string,
  footer: string,
): string {
  return role === "plan"
    ? `Stand-in agreed by the user: run the same brief (goal, facts, constraints, never your own ` +
        `solution) with the Agent tool: subagent_type "Plan", model "${model}", not a fork, ` +
        `read-only, with this line word for word in its prompt: "${STAND_IN_MARK}". Its answer ` +
        "counts for the plan gate; weigh it, then edit."
    : `Stand-in agreed by the user: run the brief with the Agent tool: subagent_type ` +
        `"general-purpose", model "${model}", not a fork, read-only, with this line word for ` +
        `word in its prompt: "${footer}" Its verdict counts as this V3 task's review.`;
}

export function unanswered(role: StandInRole): string {
  return (
    `The stand-in question for ${WHAT[role]} got no plain yes or no: nothing counts yet and ` +
    "nothing is kept. Ask the user in chat and call mcp__kit__delegate again to show it again, " +
    `or wait for room, or the user says "${WAIVER[role]}". No user to ask (a headless run): ` +
    "stop and report it; do not call again."
  );
}

export function declined(role: StandInRole): string {
  return (
    `No Claude stand-in for ${WHAT[role]}: the user did not agree in this task. Wait for GPT ` +
    `to have room, or the user says "${WAIVER[role]}".`
  );
}
