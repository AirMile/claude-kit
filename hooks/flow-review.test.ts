import { expect, test, type TestBody } from "claude-code/testing";

import { FOOTER } from "./delegate-run";
import {
  newTask,
  onNoReviewer,
  onReview,
  type Task,
  CHANGE_LABELS,
} from "./flow-policy";
import { missing } from "./flow-evidence";
import { VERIFY_LABELS } from "./task-policy";
import { LABELS } from "./model-policy";
import { world, write, bash, stop } from "./flow-fixture";
import { labelAnswer } from "./label-fixture";

const stored = (over: Partial<Task> = {}) => ({
  mode: "off",
  flowTasks: {
    s1: {
      ...newTask(1, "light"),
      levels: { d: 1, e: 0, v: 2, r: 0 },
      gateV: 2,
      ...over,
    },
  },
});
const ask = ($: Parameters<TestBody>[0], text: string) =>
  $.prompt.submit({ text, origin: { kind: "composer" } });

test("a red V1 check raises only the note, including after another prompt; growth raises the gate even at the note cap", async ($, on) => {
  const w = world(on, stored({ gateV: 1, levels: { d: 1, e: 0, v: 1, r: 0 } }));
  on("model.classify", async () => ({ value: LABELS.routine }));
  on("model.complete", async (_$, e) =>
    labelAnswer(e.prompt, {
      change: CHANGE_LABELS.light,
      verify: VERIFY_LABELS.behaviour,
    }),
  );
  on("prompt.submit", async (_$, e) => ({ text: e.text }));
  await write($, "src/a.ts");
  await bash($, "npm test fail");
  const current = () => (w.store.flowTasks as { s1: Task }).s1;
  expect(current().levels).toEqual({ d: 1, e: 1, v: 1, r: 0 }); // a failure raises E only
  expect(current().gateV).toBe(1);
  await ask($, "Also adjust the retry delay in this function");
  expect(current().gateV).toBe(1);
  for (const f of ["b", "c", "d"]) await write($, `src/${f}.ts`);
  // The folded request counts its own files; the fifth file grows the track.
  await write($, "src/e.ts");
  expect(current().gateV).toBe(2);
  w.later(10);
  await bash($, "npm test");
  expect((await stop($)).block).toContain("no review yet");
});

for (const gpt of [false, true]) {
  test(`below V3 Claude's marked subagent review counts, whoever wrote (GPT: ${gpt})`, async ($, on) => {
    const w = world(on, stored({ gptWrote: gpt }));
    on("agent.spawn", async () => ({ model: "sonnet", agentId: "reviewer" }));
    on("turn.complete", async () => ({ text: "" }));
    await write($, "src/a.ts");
    w.later(10);
    await $.agent.spawn({
      subagentType: "general-purpose",
      prompt: FOOTER.review,
      provider: { plugin: "engine" },
    } as never);
    await $.turn.complete({
      agentId: "reviewer",
      answer: "**verdict:** pass\nfailure-paths: retry",
      reason: "answer",
    } as never);
    await bash($, "npm test");
    expect((w.store.flowTasks as { s1: Task }).s1.review).toMatchObject({
      family: "claude",
      outcome: "pass",
      depth: true,
    });
    expect("kind" in (w.store.flowTasks as { s1: Task }).s1.review!).toBe(
      false,
    );
    expect((await stop($)).block).toBe(undefined);
  });
}

test("a verifier spawned for another task does not answer for this one", async ($, on) => {
  const git = { index: "a", work: "a" };
  const w = world(
    on,
    stored({
      track: "light",
      id: 1,
      gateV: 0,
      levels: { d: 1, e: 0, v: 1, r: 0 },
      basePrint: "base",
    }),
    git,
  );
  on("agent.spawn", async () => ({ model: "sonnet", agentId: "old" }));
  on("turn.complete", async () => ({ text: "" }));
  await write($, "/p/app/src/a.ts");
  git.work = "b";
  await $.agent.spawn({
    subagentType: "kit:verifier",
    prompt: "Verify",
    provider: { plugin: "kit" },
  } as never);
  await bash($, "npm test");
  expect((await stop($)).block).toBe(undefined); // task 1 closes
  expect((w.store.flowTasks as { s1?: Task }).s1).toBe(undefined);
  git.work = "c";
  await write($, "/p/app/src/a.ts"); // task 2 begins
  await $.turn.complete({
    agentId: "old",
    answer: "suite: fail",
    reason: "answer",
  } as never);
  expect((w.store.flowTasks as { s1: Task }).s1.verifier).toBe(undefined);
});

test("a verifier spawned with no task open answers for the task its work starts", async ($, on) => {
  const w = world(on, { mode: "off", flowTasks: {} });
  on("agent.spawn", async () => ({ model: "sonnet", agentId: "v" }));
  on("turn.complete", async () => ({ text: "" }));
  await $.agent.spawn({
    subagentType: "kit:verifier",
    prompt: "Verify",
    provider: { plugin: "kit" },
  } as never);
  await $.tool.call({
    tool: "Write",
    file_path: "/p/app/src/probe.ts",
    content: "x",
    agentId: "v",
  } as never);
  await $.turn.complete({
    agentId: "v",
    answer: "suite: fail",
    reason: "answer",
  } as never);
  expect((w.store.flowTasks as { s1: Task }).s1.verifier).toBe("fail");
});

test("a reviewer that runs after a no-reviewer excuse cancels it, so its FAIL holds", () => {
  const base = {
    ...newTask(1, "medium", "p0"),
    gateV: 2 as const,
    files: ["src/a.ts"],
    lastEditAt: 5,
  };
  const refused = onNoReviewer(base, "GPT has no room", "p1");
  const failed = onReview(refused, {
    outcome: "fail",
    family: "gpt",
    depth: false,
    print: "p1",
    at: 6,
  });
  expect(failed.noReviewer).toBe(undefined);
  // a late review of older code (p0) leaves the current round's excuse in place
  const late = onReview(refused, {
    outcome: "pass",
    family: "gpt",
    depth: false,
    print: "p0",
    at: 6,
  });
  expect(late.noReviewer).toEqual({ round: "p1", reason: "GPT has no room" });
  expect(missing(failed, "p1").join(" ")).toContain("P0/P1");
});

test("a verifier binds to its spawn print and an untracked answer is ignored", async ($, on) => {
  const git = { index: "a", work: "a" };
  const w = world(
    on,
    stored({ track: "heavy", spec: true, gptWrote: true }),
    git,
  );
  on("agent.spawn", async () => ({ model: "sonnet", agentId: "verifier" }));
  on("turn.complete", async () => ({ text: "" }));
  await write($, "src/a.ts");
  git.work = "b";
  await $.agent.spawn({
    subagentType: "kit:verifier",
    prompt: "Verify",
    provider: { plugin: "kit" },
  } as never);
  git.work = "c";
  await write($, "src/a.ts");
  await $.turn.complete({
    agentId: "unknown",
    answer: "suite: pass",
    reason: "answer",
  } as never);
  expect((w.store.flowTasks as { s1: Task }).s1.verifier).toBe(undefined);
  await $.turn.complete({
    agentId: "verifier",
    answer: "suite: pass",
    reason: "answer",
  } as never);
  await bash($, "npm test");
  expect((await stop($)).block).toContain(
    "this heavy task has no current verification yet",
  );
});

test("skip ends as waived on the next request", async ($, on) => {
  const w = world(on, stored());
  on("model.classify", async () => ({ value: LABELS.routine }));
  on("model.complete", async (_$, e) =>
    labelAnswer(e.prompt, { change: CHANGE_LABELS.light }),
  );
  on("prompt.submit", async (_$, e) => ({ text: e.text }));
  await write($, "src/a.ts");
  await ask($, "skip verify");
  await ask($, "Now change how the retry timeout is computed in src/a.ts");
  expect(
    (w.store.flowLog as { outcome?: string }[]).some(
      (e) => e.outcome === "waived",
    ),
  ).toBe(true);
});

test("stored reviews reload with their evidence", async ($, on) => {
  const w = world(
    on,
    stored({
      lastEditAt: 1,
      lastCheckAt: 3,
      claudeWrote: true,
      review: { outcome: "pass", family: "gpt", depth: false, at: 2 },
    }),
  );
  expect((await stop($)).block).toBe(undefined);
  expect((w.store.flowLog as { outcome?: string }[]).at(-1)?.outcome).toBe(
    "verified",
  );
});

for (const gateV of [1, 2, 3] as const) {
  test(`recovery names a review at V2, another family at V3 (${gateV})`, async ($, on) => {
    world(on, stored({ gateV, lastEditAt: 1 }));
    on("session.compact", async () => ({
      messages: [{ role: "user", text: "Summary", toolUses: [] }],
      tokensBefore: 10,
      tokensAfter: 1,
    }));
    await stop($); // loads the open task without closing it
    const result = await $.session.compact({
      trigger: "manual",
      messages: [{ role: "user", text: "Continue", toolUses: [] }],
    });
    const text = JSON.stringify(result);
    expect(text.includes("and a review")).toBe(gateV === 2);
    expect(text.includes("and an other-family review")).toBe(gateV === 3);
  });
}

test("a failing check promises no review: a passing one then closes V1", async ($, on) => {
  const w = world(on, stored({ gateV: 1, levels: { d: 1, e: 0, v: 1, r: 0 } }));
  await write($, "src/a.ts");
  const failed = (await bash($, "npm test fail")) as { context?: string[] };
  expect(String(failed.context)).toContain("V1.");
  expect(String(failed.context)).not.toContain("review");
  expect((w.store.flowTasks as { s1: Task }).s1.levels?.v).toBe(1);
  w.later(10);
  await bash($, "npm test");
  expect((await stop($)).block).toBe(undefined);
  expect((w.store.flowLog as { outcome?: string }[]).at(-1)?.outcome).toBe(
    "verified",
  );
});

test("edit growth raises gateV even when note levels are capped", async ($, on) => {
  const w = world(on, stored({ gateV: 1, levels: { d: 1, e: 0, v: 3, r: 0 } }));
  for (const f of ["a", "b", "c", "d"]) await write($, `src/${f}.ts`);
  const task = (w.store.flowTasks as { s1: Task }).s1;
  expect(task.levels?.v).toBe(3);
  expect(task.gateV).toBe(2);
});

test("a shared-code prompt stores V2 as the gate and a thin reply keeps it", async ($, on) => {
  const w = world(on, { mode: "off" });
  on("model.classify", async () => ({ value: LABELS.routine }));
  on("model.complete", async (_$, e) =>
    labelAnswer(e.prompt, {
      change: CHANGE_LABELS.light,
      verify: VERIFY_LABELS.shared,
    }),
  );
  on("prompt.submit", async (_$, e) => ({ text: e.text }));
  await ask($, "Change the shared retry contract in src/a.ts");
  expect((w.store.flowTasks as { s1: Task }).s1.gateV).toBe(2);
  await ask($, "ja");
  expect((w.store.flowTasks as { s1: Task }).s1.gateV).toBe(2);
});

test("flow command shows the open task after a hold", async ($, on) => {
  world(on, stored());
  await write($, "src/a.ts");
  expect((await stop($)).block).toContain("no review yet");
  const out = await $.command.run({ command: "flow", args: "" } as never);
  expect(out.text).toContain(
    "open: light task, src/a.ts: still needs a passing check on this code (no command this task was recognised as a check",
  );
  expect(out.text).toContain(
    '; a review: no review yet. "skip verify" waives it.',
  );
});

test("clear logs reset for an open task", async ($, on) => {
  const w = world(on, stored());
  on("session.end", async () => ({ sessionId: "s1" }));
  await write($, "src/a.ts");
  await $.session.end({ reason: "clear" } as never);
  expect(
    (w.store.flowLog as { event?: string; outcome?: string }[]).at(-1),
  ).toMatchObject({ event: "end", outcome: "reset" });
});

for (const [name, over, wants] of [
  ["a test pass and no excuse: no verifier", {}, false],
  [
    "an excuse lapsed by a passing review: no verifier",
    {
      noReviewer: { round: "p1", reason: "GPT has no room" },
      review: { outcome: "pass", family: "gpt", depth: false, at: 3 },
    },
    false,
  ],
  [
    "a test pass and a no-reviewer excuse: verifier",
    { noReviewer: { round: "p1", reason: "GPT has no room" } },
    true,
  ],
] as const)
  test(`heavy recovery tiers: ${name}`, async ($, on) => {
    world(
      on,
      stored({ track: "heavy", lastEditAt: 1, passedAt: { test: 2 }, ...over }),
    );
    on("session.compact", async () => ({
      messages: [{ role: "user", text: "Summary", toolUses: [] }],
      tokensBefore: 10,
      tokensAfter: 1,
    }));
    await stop($);
    const result = await $.session.compact({
      trigger: "manual",
      messages: [{ role: "user", text: "Continue", toolUses: [] }],
    });
    const text = JSON.stringify(result);
    expect(text).toContain("and a review");
    expect(text.includes("kit:verifier on its criteria")).toBe(wants);
  });

test("heavy recovery requires the verifier without a spec", async ($, on) => {
  world(on, stored({ track: "heavy", lastEditAt: 1 }));
  on("session.compact", async () => ({
    messages: [{ role: "user", text: "Summary", toolUses: [] }],
    tokensBefore: 10,
    tokensAfter: 1,
  }));
  await stop($);
  const result = await $.session.compact({
    trigger: "manual",
    messages: [{ role: "user", text: "Continue", toolUses: [] }],
  });
  expect(JSON.stringify(result)).toContain("kit:verifier on its criteria");
});

const SCOPED = "suite: not run (scoped re-check; 4 passed, 0 failed)";
const PASSED = "criteria:\n- [pass] it works — test";
for (const [name, before, during, answer, outcome] of [
  ["after a suite pass counts", true, false, `${SCOPED}\n${PASSED}`, "pass"],
  // no evidence, but no reported failure either
  ["without a suite pass proves nothing", false, false, `${SCOPED}\n${PASSED}`, undefined],
  ["never leans on a test run of its own", false, true, `${SCOPED}\n${PASSED}`, undefined],
  ["with a failed criterion fails", true, false, `${SCOPED}\n- [fail] it works — no`, "fail"],
  ["that judged nothing fails", true, false, `${SCOPED}\ncriteria:`, "fail"],
  ["with failed tests fails", true, false, `suite: not run (3 passed, 1 failed)\n${PASSED}`, "fail"],
  ["naming a file called error counts", true, false, `suite: not run (node --test tests/error.test.js, 1 passed, 0 failed)\n${PASSED}`, "pass"],
  ["quoting a command with error in it counts", true, false, `suite: not run (node --test "tests/http error cases.test.js", 1 passed)\n${PASSED}`, "pass"],
  ["quoting a path in single quotes counts", true, false, `suite: not run ('tests/http error cases.test.js', 1 passed)\n${PASSED}`, "pass"],
  ["quoting the runner's failure fails", true, false, `suite: not run (runner reported \`1 failed\`)\n${PASSED}`, "fail"],
  ["quoting a failure with its file fails", true, false, `suite: not run ("1 failed in a.test.js")\n${PASSED}`, "fail"],
  ["with failures in a ratio fails", true, false, `suite: not run (3 passed, 1 failed/4 total)\n${PASSED}`, "fail"],
  ["with a non-zero exit fails", true, false, `suite: not run (runner returned a non-zero exit status)\n${PASSED}`, "fail"],
  ["whose runner broke fails", true, false, `suite: not run (test runner exited 1)\n${PASSED}`, "fail"],
] as const)
  test(`a verifier's scoped re-check ${name}`, async ($, on) => {
    const w = world(on, stored({ track: "heavy", gateV: 3 }));
    on("agent.spawn", async () => ({ model: "sonnet", agentId: "v" }));
    on("turn.complete", async () => ({ text: "" }));
    await write($, "src/a.ts");
    w.later(10);
    if (before) await bash($, "npm test");
    await $.agent.spawn({
      subagentType: "kit:verifier",
      prompt: "Verify",
      provider: { plugin: "kit" },
    } as never);
    if (during) await bash($, "node --test tests/a.test.js");
    await $.turn.complete({ agentId: "v", answer, reason: "answer" } as never);
    expect((w.store.flowTasks as { s1: Task }).s1.verifier).toBe(outcome);
  });

test("a test that passes while the verifier starts is no green suite for it", async ($, on) => {
  let entered = () => {};
  let release = () => {};
  const inGit = new Promise<void>((done) => (entered = done));
  const until = new Promise<void>((done) => (release = done));
  const git: NonNullable<Parameters<typeof world>[2]> = { index: "a", work: "b" };
  const w = world(on, stored({ track: "heavy", gateV: 3 }), git);
  on("agent.spawn", async () => ({ model: "sonnet", agentId: "v" }));
  on("turn.complete", async () => ({ text: "" }));
  await write($, "src/a.ts");
  w.later(10);
  git.hold = { entered: () => entered(), until, at: (sub) => sub === "ls-files" };
  const spawn = $.agent.spawn({
    subagentType: "kit:verifier",
    prompt: "Verify",
    provider: { plugin: "kit" },
  } as never);
  await inGit;
  await bash($, "node --test tests/a.test.js");
  release();
  await spawn;
  await $.turn.complete({
    agentId: "v",
    answer: `${SCOPED}\n${PASSED}`,
    reason: "answer",
  } as never);
  expect((w.store.flowTasks as { s1: Task }).s1.verifier).toBe(undefined);
});

test("the review mark is recognised whatever its capitals and line breaks", async ($, on) => {
  const w = world(on, stored());
  on("agent.spawn", async () => ({ model: "sonnet", agentId: "reviewer" }));
  on("turn.complete", async () => ({ text: "" }));
  await write($, "src/a.ts");
  w.later(10);
  await $.agent.spawn({
    subagentType: "general-purpose",
    prompt:
      "Review the diff. Start the answer with a\n  line `verdict: pass` or `verdict: fail`.",
    provider: { plugin: "engine" },
  } as never);
  await $.turn.complete({
    agentId: "reviewer",
    answer: "verdict: pass",
    reason: "answer",
  } as never);
  expect((w.store.flowTasks as { s1: Task }).s1.review).toMatchObject({
    outcome: "pass",
    family: "claude",
  });
});

test("a review asked for without the mark is still not recognised", async ($, on) => {
  const w = world(on, stored());
  on("agent.spawn", async () => ({ model: "sonnet", agentId: "reviewer" }));
  on("turn.complete", async () => ({ text: "" }));
  await write($, "src/a.ts");
  await $.agent.spawn({
    subagentType: "general-purpose",
    prompt: "Review the diff and give a verdict: pass or fail.",
    provider: { plugin: "engine" },
  } as never);
  await $.turn.complete({
    agentId: "reviewer",
    answer: "verdict: pass",
    reason: "answer",
  } as never);
  expect((w.store.flowTasks as { s1: Task }).s1.review).toBeUndefined();
});
