import type { EngineInterface } from "claude-code";

import { FOOTER } from "./delegate-run";
import { gptBusy, type Role, standInModel } from "./delegate-policy";
import { load, save, state } from "./flow-state";
import { getPlan } from "./plan";
import {
  answerOf,
  consentOf,
  declined,
  goAhead,
  NO,
  onConsent,
  question,
  type StandInRole,
  unanswered,
  YES,
} from "./stand-in-policy";

// A review or plan no other family took, per delegate call: "transient" when GPT's limits or a
// failed Gemini kept it (room comes back: a Claude stand-in is worth asking about), "standing"
// when the user set up no other family (GPT off or Codex missing, Gemini off or absent).
export type NoFamily = "standing" | "transient";
const noFamily = new Map<string, NoFamily>();
export function noteNoFamily(
  id: string,
  role: Role,
  missed: string,
  gptOut: string | false | undefined,
) {
  if (role !== "plan" && role !== "review") return;
  noFamily.set(
    id,
    missed || (gptOut && gptBusy(gptOut)) ? "transient" : "standing",
  );
}
export function takeNoFamily(id: string): NoFamily | undefined {
  const none = noFamily.get(id);
  noFamily.delete(id);
  return none;
}

// One dialog per task and role at a time: parallel delegate calls share it, and its answer is
// kept before it closes, so a call that comes after finds the answer, not a second dialog.
const open = new Map<string, Promise<string>>();

// mcp__kit__delegate found no other family for a plan the gate waits on or a V3 review
// (delegate.ts): ask the user in the engine's own dialog, once per task and role, and say what
// the chat does next. The answer comes from the user, never from the chat: that is the point.
// A dismissed dialog (or a run with no one to ask), or an answer that is no plain yes or no, is
// no answer: nothing counts, nothing is kept, and the next delegate call asks again.
export async function standInAsk(
  $: EngineInterface,
  role: StandInRole,
): Promise<string> {
  await load($);
  const model = standInModel(await getPlan($));
  const task = state.task; // after the await: an answer kept meanwhile is seen
  if (!task) return "";
  const before = consentOf(task, role);
  if (before) return after(role, model, before.ok);
  const k = `${task.id}:${role}`;
  let asking = open.get(k);
  if (!asking) {
    asking = askAndKeep($, role, model, task.id).finally(() => open.delete(k));
    open.set(k, asking);
  }
  return asking;
}

const after = (role: StandInRole, model: string, ok: boolean) =>
  ok ? goAhead(role, model, FOOTER.review) : declined(role);

async function askAndKeep(
  $: EngineInterface,
  role: StandInRole,
  model: string,
  id: number,
): Promise<string> {
  let ok: boolean | undefined;
  try {
    const answer = await $.ui.ask(question(role, model), {
      options: [YES, NO],
      header: "Stand-in",
    });
    ok = answerOf(answer);
  } catch {
    ok = undefined;
  }
  if (ok === undefined) return unanswered(role);
  const at = await $.clock.now();
  await load($); // the task again: the dialog may have stood open a while
  if (state.task?.id !== id) return "";
  state.task = onConsent(state.task, role, ok, at); // no await between read and write
  await save($);
  return after(role, model, ok);
}
