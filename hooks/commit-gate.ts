import type { CommandSpec, EngineInterface, On } from "claude-code";

import {
  commitBlock,
  commitScope,
  commitWants,
  GATE_MODES,
  type GateMode,
  isCommit,
  isDryRunCommit,
  modeOf,
  stamp,
} from "./commit-gate-policy";
import {
  loosenedBlock,
  loosenedChecks,
  messageReason,
} from "./commit-gate-policy-scan";
import { load, settled, state, taskPrint } from "./flow-state";
import { log, readLog } from "./flow-store";
import { clean } from "./guard-policy";

// The commit gate (commit-gate-policy.ts says when): a `git commit` in the Bash tool is denied
// while the open medium or heavy task is unverified. On by default; /commitgate observe only
// logs what it would hold (flow's log, event `gate-observe`, so false holds can be reviewed
// before enforcing), /commitgate off neither. Kept in $.store per project root. A dry-run commit
// is answered with the commit's `Verified:` stamp (/commit asks for it). Any commit, task or
// not, is also held for a loosened check in what it takes in (commit-gate-policy-scan.ts).

const KEY = "kit:commitgate";
const OBSERVED = "gate-observe";

export const commitGateCommand: CommandSpec = {
  name: "commitgate",
  description:
    "kit: hold git commit while the open task is unverified (on by default; observe only logs)",
  argumentHint: "[on | observe | off | status]",
  immediate: true,
};

const key = (dir: string) => clean(dir).replace(/\/$/, "").toLowerCase();

async function stored($: EngineInterface): Promise<Record<string, unknown>> {
  const s = await $.store.get(KEY).catch(() => undefined);
  return s && typeof s === "object"
    ? { ...(s as Record<string, unknown>) }
    : {};
}

async function modeFor($: EngineInterface, dir: string): Promise<GateMode> {
  return modeOf(await stored($), key(dir));
}

// The holds observe mode logged for this project, newest last.
async function observedLines(
  $: EngineInterface,
  dir: string,
): Promise<string[]> {
  const k = key(dir);
  const seen = (await readLog($)).filter(
    (e) => e.event === OBSERVED && (e.text === k || e.text.startsWith(`${k}/`)),
  );
  if (!seen.length) return ["no commit it would have held (kept 14 days)"];
  return [
    `would have held ${seen.length} commit${seen.length === 1 ? "" : "s"} (kept 14 days), last:`,
    ...seen
      .slice(-5)
      .map(
        (e) =>
          `  ${new Date(e.at).toISOString().slice(0, 16)} ${e.track}: ${e.reason ?? "-"}`,
      ),
  ];
}

export async function commitGateCommandRun(
  $: EngineInterface,
  e: { args: string },
) {
  const dir = await $.session.root().catch(() => undefined);
  if (!dir) return { text: "kit commit gate: no project folder here." };
  const verb = e.args.trim().toLowerCase() || "status";
  if ((GATE_MODES as readonly string[]).includes(verb)) {
    const all = await stored($);
    const k = key(dir);
    for (const r of Object.keys(all))
      if (k === r || k.startsWith(`${r}/`) || r.startsWith(`${k}/`))
        delete all[r];
    if (verb !== "on") all[k] = verb;
    await $.store.set(KEY, all).catch(() => {});
  }
  const mode = await modeFor($, dir);
  const lines = [`kit commit gate: ${mode} for this project`];
  if (mode === "observe" || verb === "status")
    lines.push(...(await observedLines($, dir)));
  return { text: lines.join("\n") };
}

// What the commit takes in, as a diff with no context lines (read-only git); "" when git cannot
// tell, so the scan finds nothing rather than holding on a guess. A cut-off diff is scanned as far as it goes.
async function stagedDiff(
  $: EngineInterface,
  root: string,
  command: string,
): Promise<string> {
  const scope = commitScope(command);
  const cwd = !scope.dir
    ? root
    : /^(?:\/|[A-Za-z]:)/.test(scope.dir)
      ? scope.dir
      : `${root}/${scope.dir}`;
  const r = await $.process
    .run(
      ["git", "diff", ...(scope.all ? ["HEAD"] : ["--cached"]), "-M", "-U0", "--no-ext-diff", "--no-color"],
      { cwd, timeoutMs: 10_000 },
    )
    .catch(() => null);
  return r && r.exitCode === 0 ? r.stdout : "";
}

export function commitGate(on: On) {
  // Bash only: flow sees its checks, and PowerShell's are not seen, so a held commit there could never clear.
  on("tool.call", { tool: "Bash" }, async ($, e, next) => {
    const command = (e as { command?: string }).command ?? "";
    const real = isCommit(command);
    if (!real && !isDryRunCommit(command)) return next(e);
    const dir = await $.session.root().catch(() => undefined);
    const mode = dir ? await modeFor($, dir) : "on";
    if (!real) {
      // A dry run: answer with the stamp for the message, from the evidence on record.
      const line = await settled(async () => {
        await load($);
        return stamp(state.task, await taskPrint($), mode);
      });
      const out = await next(e);
      if (out.deny !== undefined) return out;
      return {
        ...out,
        context: [
          ...(out.context ?? []),
          `kit commit stamp: end the commit message with the trailer line \`${line}\`.`,
        ],
      };
    }
    if (mode === "off") return next(e);
    // An edit's repo still being found decides whether the task goes by this print (flow.ts).
    const judged = await settled(async () => {
      await load($);
      const print = await taskPrint($);
      return {
        block: commitBlock(state.task, print),
        wants: commitWants(state.task, print),
        task: state.task,
      };
    });
    const hits = dir ? loosenedChecks(await stagedDiff($, dir, command)) : [];
    const loose = loosenedBlock(
      hits,
      !!judged.task?.stopAsked || messageReason(command),
    );
    const block = [judged.block, loose].filter(Boolean).join("\n");
    if (!block) return next(e);
    if (mode === "observe") {
      await log($, {
        event: OBSERVED,
        task: judged.task?.id,
        track: judged.task?.track,
        text: dir ? key(dir) : "",
        reason: [
          ...judged.wants,
          ...(loose ? [`loosened check: ${hits.map((h) => h.what).join(", ")}`] : []),
        ].join("; "),
      }).catch(() => {});
      return next(e);
    }
    return { deny: block };
  });
  on("command.run", { command: "commitgate" }, commitGateCommandRun);
}
