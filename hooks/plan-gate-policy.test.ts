import { expect, test } from "claude-code/testing";

import { newTask, type Task } from "./flow-policy";
import {
  onPlanPrompt,
  onPlanRan,
  planBlock,
  planOutcome,
  planWanted,
  waives,
  wantsPlan,
} from "./plan-gate-policy";

const task = (): Task => newTask(1, "heavy");
const prompt = (
  t: Task | undefined,
  over: Partial<Parameters<typeof onPlanPrompt>[1]> = {},
) =>
  onPlanPrompt(t, {
    wants: true,
    now: 100,
    since: 50,
    planAt: undefined,
    planBy: undefined,
    text: "Add a billing endpoint",
    ...over,
  });

test("a heavy request or a council wants a plan; growth, follow-ups and medium work do not", () => {
  for (const event of ["start", "fold", "escalate"] as const)
    expect(wantsPlan({ event, change: "heavy", d: 2, thin: false })).toBe(true);
  const w = (over: Partial<Parameters<typeof wantsPlan>[0]>) =>
    wantsPlan({ event: "start", change: "heavy", d: 2, thin: false, ...over });
  expect(w({ change: "medium", d: 3 })).toBe(true);
  // a request of its own that answers the chat's question is kept as continue
  expect(w({ event: "continue" })).toBe(true);
  expect(w({ event: "continue", thin: true })).toBe(false);
  expect(w({ event: "none" })).toBe(false);
  expect(w({ change: "medium" })).toBe(false);
  expect(w({ change: undefined })).toBe(false);
});

test("a plan counts when it started after the last edit before the request, earlier or later", () => {
  const fresh = prompt(task());
  expect(planWanted(fresh)).toBe(true);
  expect(planBlock(fresh)).toContain("mcp__kit__delegate role plan");
  // a plan from an earlier prompt, after the last edit: met at once
  const carried = prompt(task(), { planAt: 60, planBy: "gpt" });
  expect(carried?.plan?.done).toBe("gpt");
  expect(planBlock(carried)).toBeUndefined();
  // a plan from before the last edit belongs to earlier work
  expect(
    prompt(task(), { planAt: 40, planBy: "gpt" })?.plan?.done,
  ).toBeUndefined();
  // a run that ends later counts by its start
  expect(onPlanRan(fresh, 70, "gemini")?.plan?.done).toBe("gemini");
  expect(onPlanRan(fresh, 50, "gemini")?.plan?.done).toBeUndefined();
  // a new design request on the task wants its own plan
  const done = onPlanRan(fresh, 70, "gpt");
  expect(
    planWanted(
      prompt(done, { now: 200, since: 150, planAt: 70, planBy: "gpt" }),
    ),
  ).toBe(true);
  // a follow-up that wants nothing keeps the want as it is
  expect(prompt(done, { wants: false, text: "ok" })).toBe(done);
  expect(prompt(undefined)).toBeUndefined();
});

test("only the user's words for the plan waive it; skip verify does not", () => {
  for (const t of [
    "skip second opinion",
    "geen second opinion",
    "zonder tweede plan",
    "no second plan",
    "sla de plan gate over",
  ])
    expect(waives(t)).toBe(true);
  for (const t of ["skip verify", "plan it out", "a second opinion helps"])
    expect(waives(t)).toBe(false);
  const fresh = prompt(task());
  const waived = prompt(fresh, {
    wants: false,
    text: "ja, skip second opinion",
  });
  expect(planWanted(waived)).toBe(false);
  expect(
    planWanted(prompt(task(), { text: "Add billing, geen second opinion" })),
  ).toBe(false);
});

test("a delegate answer counts when it carries a plan or no family could take it", () => {
  const ok = (head: string, answer = "Use a queue.") =>
    [
      head,
      "Changed: nothing (read-only run)",
      "--- final message ---",
      answer,
      "---",
      "Weigh it.",
    ].join("\n");
  expect(
    planOutcome(
      ok("GPT Sol 6.2 (plan, read-only, effort high) finished · 3 commands"),
    ),
  ).toBe("gpt");
  expect(
    planOutcome(
      ok(
        "GPT Sol 6.2 (plan, read-only, effort high) ended with: cut · 3 commands",
      ),
    ),
  ).toBeUndefined(); // an answer from a run that broke off is no whole plan
  expect(
    planOutcome(
      ok(
        "GPT Sol 6.2 (plan, read-only, effort high) finished · 3 commands",
        "(empty)",
      ),
    ),
  ).toBeUndefined();
  expect(
    planOutcome(
      `turn 3: Gemini takes this plan (/gemini off stops this).\n${ok("Gemini 4 Hydrogen (plan, plan, read-only, effort high) finished")}`,
    ),
  ).toBe("gemini");
  expect(
    planOutcome(
      "GPT Sol 6.2 (plan, read-only, effort high) failed: stream broke\nSay why to the user, then do it here or on Claude.",
    ),
  ).toBeUndefined();
  expect(planOutcome("Not delegated: GPT is off in the band: plan here.")).toBe(
    "none",
  );
  expect(
    planOutcome(
      "Gemini could not stand in: x\nNot delegated: ChatGPT's 5h window is full. Do it here.",
    ),
  ).toBeUndefined(); // Gemini was there and failed: try again, not "nobody"
  // a named provider, model or thread: another family may still take it
  expect(
    planOutcome("Not delegated: GPT is off in the band: plan here.", true),
  ).toBeUndefined();
  expect(
    planOutcome(
      "Not delegated: agy (the Antigravity CLI) was not found on the PATH",
    ),
  ).toBeUndefined();
  expect(planOutcome("Not run: the brief is empty.")).toBeUndefined();
  expect(
    planOutcome("Not started: another GPT run that writes is still going."),
  ).toBeUndefined();
});
