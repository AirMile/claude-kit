import type { EngineInterface, On, ToolSpec } from "claude-code";

import {
  type Author,
  changedLines,
  type Family,
  FAMILIES,
  type Role,
  ROLES,
  type Route,
} from "./delegate-policy";
import {
  flowGateLevel,
  flowNoReviewer,
  flowReviewEnd,
  flowReviewStart,
} from "./flow";
import { gptOn } from "./codex-run";
import { parseReview } from "./flow-evidence";
import { planOutcome } from "./plan-gate-policy";
import { planHold, planRan, planWaits } from "./plan-gate";
import { noteNoFamily, standInAsk, takeNoFamily } from "./stand-in";
import { STAND_IN_MARK } from "./stand-in-policy";
import { gptCommandRun } from "./gpt-command";
import {
  acquireWriter,
  FOOTER,
  releaseWriter,
  routeDelegation,
  runDelegated,
} from "./delegate-run";

export { gptCommand } from "./gpt-command";

// mcp__kit__delegate: this chat hands a self-contained piece of work to GPT (a V3 review, a
// model the user names, other reviews and plans while it has the room, on Claude Pro the rest too) or to a Claude subagent
// (delegate-policy.ts picks). A GPT route runs here through the Codex CLI and returns
// only Codex's final message and the files that changed: its whole run (every command and its
// output) stays in Codex's own session file. A Claude route returns how to run it with the Agent
// tool (a mod could start it and read its answer from turn.complete; not done yet). The Codex
// side (its catalog, the ChatGPT meters, a run) is codex-run.ts.

const TOOL = "mcp__kit__delegate";
export const WHY = "Why this model: "; // the line read-watch.ts logs the reason from
const MAX_ANSWER = 6000;
const WRITES: readonly Role[] = ["build", "build+"];

export const delegateTool: ToolSpec = {
  name: "delegate",
  description:
    "kit: hand a self-contained piece of work to another model family or a Claude subagent. Roles: " +
    "review (the uncommitted changes; author: who wrote them), plan (a blind second plan: never " +
    "include your own), search (find code), research (read and weigh) and build. On Claude Max GPT " +
    "(Codex) takes the review of a V3 task; other reviews and plans go to GPT or a fresh Claude, " +
    "whichever plan has more room; the rest stays on Claude (for build: make the change here); on Pro GPT takes them all while ChatGPT's limits have room. The brief stands alone: goal, " +
    "constraints, files, checks to run. family: a GPT model the user asked for by name (sol, " +
    "terra, luna, astra), which then runs any role. GPT has no room for a V3 review, or on Pro " +
    "for a plan the gate waits on: kit asks the user whether a Claude model stands in, and says what to run on " +
    "their yes. " +
    "A brief states the decision you need, facts already known, files in scope and when to stop. " +
    "thread: continue an earlier GPT run with a follow-up brief. A run returns its final " +
    "message and changed files; review its diff and run the checks yourself. A Claude route " +
    "says how to run it with the Agent tool.",
  inputSchema: {
    type: "object",
    properties: {
      role: { type: "string", enum: [...ROLES] },
      brief: { type: "string" },
      author: { type: "string", enum: ["claude", "gpt"] },
      family: { type: "string", enum: [...FAMILIES] },
      thread: { type: "string" },
    },
    required: ["role", "brief"],
  },
};

type Input = {
  role: Role;
  brief: string;
  author?: Author;
  family?: Family;
  thread?: string;
};

function readInput(e: unknown): Input | string {
  const i = e as Record<string, unknown>;
  const role = i.role as Role;
  if (!ROLES.includes(role))
    return `Not run: role must be one of ${ROLES.join(", ")}.`;
  if (typeof i.brief !== "string" || !i.brief.trim())
    return "Not run: the brief is empty.";
  // An older chat may still ask for another provider: refuse it, never send its brief to GPT.
  if (i.provider !== undefined && i.provider !== "gpt")
    return `Not run: provider ${String(i.provider)} is not supported; kit delegates to GPT or Claude.`;
  if (i.family && !FAMILIES.includes(i.family as Family))
    return `Not run: family must be one of ${FAMILIES.join(", ")}.`;
  return {
    role,
    brief: i.brief,
    author: i.author === "gpt" || i.author === "claude" ? i.author : undefined,
    family: i.family ? (i.family as Family) : undefined,
    thread: typeof i.thread === "string" && i.thread ? i.thread : undefined,
  };
}

// A review GPT could not give (failed, no verdict): the Claude review flow counts, and how.
const CLAUDE_REVIEW =
  " A Claude review counts below V3, or when GPT wrote the code: the Agent tool, " +
  `read-only, with this line word for word in its prompt: "${FOOTER.review}" At V3 on ` +
  'Claude\'s code: GPT again, a Claude stand-in the user agrees to (kit asks when GPT has no ' +
  'room), or the user says "skip verify".';

function claudeAnswer(
  r: Extract<Route, { provider: "claude" }>,
  why: string,
  role: Role,
): string {
  const ro = r.writes ? "" : ", read-only: it edits nothing";
  const plan = role === "plan"; // its mark is how flow-agents.ts knows the answer as a plan
  const blind = plan
    ? ` Not a fork, not resumed, and never your own solution in the brief: it plans blind.${r.model === "fable" ? ' Fable cannot run → model "opus"; no other model counts.' : ""}`
    : role === "review"
      ? " Not a fork: that does not count."
      : "";
  const footer = plan ? `${STAND_IN_MARK}. ${FOOTER.plan}` : FOOTER[role];
  return (
    `Route: Claude (${why}). Run the brief with the Agent tool: subagent_type ` +
    `"${r.subagentType}", model "${r.model}", effort "${r.effort}"${ro}.${blind} Then check its ` +
    `result here before you rely on it. Add to the subagent prompt${plan ? ", word for word" : ""}: "${footer}"`
  );
}

async function delegate(
  $: EngineInterface,
  input: Input,
  toolUseId: string,
): Promise<string> {
  const picked = await routeDelegation($, input);
  if (picked.provider === "none") {
    noteNoFamily(toolUseId, input.role, picked.gptOut);
    if (input.role === "review") await flowNoReviewer($, picked.reason);
    return `Not delegated: ${picked.reason}.`;
  }
  if (picked.provider === "claude")
    return claudeAnswer(picked.r, picked.why, input.role);
  if (picked.provider === "unavailable") {
    noteNoFamily(toolUseId, input.role, undefined);
    if (input.role === "review") await flowNoReviewer($, picked.reason);
    return `Not delegated: ${picked.reason}. Do it here.`;
  }
  const { r, argv } = picked;
  const writes = r.sandbox === "workspace-write";
  if (writes && !acquireWriter())
    return "Not started: another GPT run that writes is still going. Wait for it, or make this a read-only role.";
  try {
    const brief = `${input.brief.trim()}\n\n${FOOTER[input.role]}`;
    const start =
      input.role === "review" ? await flowReviewStart($) : undefined;
    const {
      run,
      files,
      head: info,
    } = await runDelegated($, r, argv, brief, toolUseId, input.thread);
    if (input.role === "review")
      await flowReviewEnd($, start, "gpt", run.answer, run.error);
    const head = `GPT ${info.name} (${input.role}, ${info.sandbox}, effort ${info.effort})`;
    const chosen = r.why ? `${WHY}${r.why}` : "";
    // A plan the pace gave to GPT (r.why: Max only) that does not count: the Claude plan that does.
    const claudePlan = async () => {
      if (input.role !== "plan" || !r.why) return "";
      const other = await routeDelegation($, { ...input, noGpt: true });
      return other.provider === "claude"
        ? `Say why to the user. ${claudeAnswer(other.r, "GPT gave no whole plan", input.role)}`
        : "";
    };
    if (run.error && !run.answer) {
      return [
        `${head} failed: ${run.error}`,
        chosen,
        (await claudePlan()) ||
          `Say why to the user, then do it here or on Claude.${input.role === "review" ? CLAUDE_REVIEW : ""}`,
      ]
        .filter(Boolean)
        .join("\n");
    }
    const answer = run.answer.trim();
    const text = [
      `${head}${run.error ? ` ended with: ${run.error}` : " finished"} · ${run.commands} commands` +
        (run.thread ? ` · thread ${run.thread}` : ""),
      chosen,
      changedLines(writes, files),
      "--- final message ---",
      answer.length > MAX_ANSWER
        ? `${answer.slice(0, MAX_ANSWER)}\n[incomplete: cut at ${MAX_ANSWER} characters${run.thread ? `, ask for the rest with thread "${run.thread}"` : ""}]`
        : answer || "(empty)",
      "---",
      writes
        ? "Review its diff and run the checks yourself before calling it done."
        : "Weigh it against your own judgment before you rely on it.",
      input.role === "review" && parseReview(answer).outcome === "no verdict"
        ? `No verdict line, so it does not count as a review.${CLAUDE_REVIEW}`
        : "",
      run.thread
        ? `A follow-up for this run: delegate with thread "${run.thread}".`
        : "",
    ]
      .filter(Boolean)
      .join("\n");
    const instead =
      input.role === "plan" && !planOutcome(text) ? await claudePlan() : "";
    return instead ? `${text}\nThis plan does not count. ${instead}` : text;
  } finally {
    if (writes) releaseWriter();
  }
}

export function delegation(on: On) {
  // A deferred tool reads as absent to skills that check whether it exists.
  on("tool.describe", { tool: TOOL }, async ($, e, next) => ({
    ...(await next(e)),
    isDeferred: false,
  }));

  // Reading runs without a prompt, and so does writing while GPT is on (the user's standing
  // request); any other change asks first, as any tool does.
  on("tool.check", { tool: TOOL }, async ($, e, next) => {
    const role = (e.input as { role?: Role } | undefined)?.role;
    const writes = role !== undefined && WRITES.includes(role);
    if (!writes || (await gptOn($))) return { decision: "allow" as const };
    return next(e);
  });

  on("tool.call", { tool: TOOL }, async ($, e) => {
    const input = readInput(e);
    if (typeof input === "string") return { result: input };
    if (WRITES.includes(input.role)) {
      const held = await planHold($);
      if (held) return { result: `Not started: ${held}` };
    }
    const id = e.tool_use_id;
    // a model or thread the call named: an unpinned call may still be taken, so its "not
    // delegated" does not count as nobody, and no stand-in is asked about
    const pinned = !!input.family || !!input.thread;
    if (input.role !== "plan") {
      const result = await delegate($, input, id);
      const none = takeNoFamily(id);
      // A V3 review of Claude's own code with no other family: the user may let a Claude
      // reviewer stand in. GPT's code already takes a Claude review.
      if (
        none &&
        !pinned &&
        input.role === "review" &&
        input.author !== "gpt" &&
        (await flowGateLevel($)) >= 3
      )
        return { result: `${result}\n${await standInAsk($, "review")}` };
      return { result };
    }
    const at = await $.clock.now();
    const result = await delegate($, input, id);
    const none = takeNoFamily(id);
    // Nobody set up to plan counts as asked; nobody with room now does not: the user may let a
    // Claude model stand in (stand-in.ts), else the gate waits for room or the waiver.
    if (none !== "transient") await planRan($, at, result, pinned);
    else if (!pinned && (await planWaits($)))
      return { result: `${result}\n${await standInAsk($, "plan")}` };
    return { result };
  });

  on("command.run", { command: "gpt" }, gptCommandRun);
}
