import type { CommandSpec, EngineInterface, On } from "claude-code";

import {
  commitBlock,
  commits,
  commitWants,
  GATE_MODES,
  type GateMode,
  isCommit,
  isDryRunCommit,
  modeOf,
  stamp,
} from "./commit-gate-policy";
import {
  type Message,
  type ScanPlan,
  scanPlan,
} from "./commit-gate-policy-plan";
import { onlyGit } from "./commit-gate-policy-only";
import {
  docsOnly,
  gateDocs,
  loosenedBlock,
  loosenedChecks,
  messageReason,
  unknownBlock,
} from "./commit-gate-policy-scan";
import { homeOf } from "./flow-dirs";
import { inOwnRepo } from "./flow-place";
import { load, settled, state, taskPrint } from "./flow-state";
import { log, readLog } from "./flow-store";
import { clean } from "./guard-policy";

// The commit gate (commit-gate-policy.ts says when): a `git commit` in the Bash tool is denied
// while the open medium or heavy task is unverified. On by default; /commitgate observe only
// logs what it would hold (flow's log, event `gate-observe`, so false holds can be reviewed
// before enforcing), /commitgate off neither. Kept in $.store per project root. A dry-run commit
// is answered with the commit's `Verified:` stamp (/commit asks for it). Any commit, task or
// not, is also held for a loosened check in what it takes in (commit-gate-policy-scan.ts). A
// commit of docs only (flow's rule: .md, .txt, docs/) waits for no task: it carries no code.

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

const NO_REPO = "\0no-repo";
// `--no-relative`: a user's diff.relative would narrow `:/` to the cwd again.
const DIFF = ["-M", "-U0", "--no-ext-diff", "--no-color", "--no-relative"];
const MAX_NEW = 200; // untracked files read one by one; more and the gate cannot tell

// One read-only git call: its output, or undefined when it failed. `--no-index` exits 1 on a
// difference, which is its answer, not a failure.
async function git(
  $: EngineInterface,
  cwd: string,
  args: string[],
): Promise<string | undefined> {
  const r = await $.process
    .run(["git", ...args], { cwd, timeoutMs: 10_000 })
    .catch(() => null);
  if (!r || r.isStdoutTruncated) return undefined;
  // Only git's own word that this is no repo counts as one (a timeout or other failure: unknown).
  if (args[0] === "rev-parse" && r.exitCode !== 0)
    return /not a git repository/i.test(r.stderr) ? NO_REPO : undefined;
  const ok =
    r.exitCode === 0 || (args.includes("--no-index") && r.exitCode === 1);
  return ok ? r.stdout : undefined;
}

// What the commits in the call take in, as a diff with no context lines, and their messages;
// undefined when git cannot tell (the gate then holds rather than pass on a guess). No repo at
// all (git's own word, not a failed lookup) → nothing to scan: the commit fails by itself.
async function readPlan(
  $: EngineInterface,
  root: string,
  plan: ScanPlan,
): Promise<
  { diff: string; messages: string[]; unread?: string } | undefined | "no-repo"
> {
  const cwd = !plan.dir
    ? root
    : /^(?:\/|[A-Za-z]:)/.test(plan.dir)
      ? plan.dir
      : `${root}/${plan.dir}`;
  const repo = await git($, cwd, ["rev-parse", "--git-dir"]);
  if (repo === NO_REPO) return "no-repo";
  if (repo === undefined) return undefined;
  const t = plan.tracked;
  const parts: (string | undefined)[] =
    t === "all"
      ? [await git($, cwd, ["diff", "HEAD", ...DIFF])]
      : t === "index"
        ? [await git($, cwd, ["diff", "--cached", ...DIFF])]
        : [
            // `git commit <paths>` leaves the rest of the index out, so another session's
            // staged work does not hold it.
            plan.only
              ? ""
              : await git($, cwd, [
                  "diff",
                  "--cached",
                  ...DIFF,
                  "--",
                  ":/",
                  ...t.map((p) => `:(exclude)${p}`),
                ]),
            await git($, cwd, ["diff", "HEAD", ...DIFF, "--", ...t]),
          ];
  if (plan.untracked !== "none") {
    const paths =
      plan.untracked === "all" ? ["--", ":/"] : ["--", ...plan.untracked];
    const list = await git($, cwd, [
      "ls-files",
      "-z",
      "--others",
      "--exclude-standard",
      ...paths,
    ]);
    const files = list?.split("\0").filter(Boolean);
    if (!files || files.length > MAX_NEW) return undefined;
    for (const f of files)
      parts.push(
        await git($, cwd, [
          "diff",
          "--no-index",
          ...DIFF,
          "--",
          "/dev/null",
          f,
        ]),
      );
  }
  if (parts.some((p) => p === undefined)) return undefined;
  const messages: string[] = [];
  let unread: string | undefined;
  for (const m of plan.messages as Message[]) {
    if ("text" in m) messages.push(m.text);
    else if ("file" in m) {
      const out = await git($, cwd, [
        "diff",
        "--no-index",
        "-U0",
        "--no-color",
        "--",
        "/dev/null",
        m.file,
      ]);
      if (out === undefined) unread ??= m.file;
      messages.push(
        (out ?? "")
          .split("\n")
          .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
          .map((l) => l.slice(1))
          .join("\n"),
      );
    } else {
      unread ??= m.unread;
      messages.push("");
    }
  }
  return { diff: parts.join("\n"), messages, unread };
}

// Why the call's commits wait for a loosened check (or for a scan the gate could not make), and
// the log line for observe mode; nothing when they may go. The user's "skip verify" waives it.
// `docs`: what they take in is docs only, so the open task's verification does not apply.
async function looseness(
  $: EngineInterface,
  dir: string | undefined,
  command: string,
  waived: boolean,
): Promise<{ block?: string; log?: string; docs?: true }> {
  const plan = scanPlan(command, await homeOf($, command));
  const read = !dir
    ? undefined
    : "unknown" in plan
      ? undefined
      : await readPlan($, dir, plan);
  if (read === "no-repo" || waived) return {};
  if (!read) {
    const why = "unknown" in plan ? plan.unknown : "git could not read it";
    return { block: unknownBlock(why), log: `loosened check unknown: ${why}` };
  }
  // Docs only, and nothing it cannot see: every path the call names is docs as written (a
  // name from an earlier `cd` may point elsewhere; a folder as `docs` is read as `docs/`), and
  // no amend (it keeps its code).
  const named =
    "unknown" in plan
      ? []
      : [plan.tracked, plan.untracked].flatMap((p) =>
          Array.isArray(p) ? p : [],
        );
  const docs =
    docsOnly(read.diff) &&
    named.every(
      (p) =>
        (gateDocs(p) || gateDocs(`${p.replace(/[\\/]+$/, "")}/`)) &&
        !p.split(/[\\/]/).includes(".."),
    ) &&
    !commits(command).some((c) => /--am(?:e|en|end)?(?![\w-])/.test(c.rest))
      ? ({ docs: true } as const)
      : {};
  const hits = loosenedChecks(read.diff);
  const reason = read.messages.length > 0 && read.messages.every(messageReason);
  const block = loosenedBlock(hits, reason, read.unread);
  return block
    ? {
        ...docs,
        block,
        log: `loosened check: ${hits.map((h) => h.what).join(", ")}`,
      }
    : docs;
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
        const same =
          state.last && onlyGit(command) && (await inOwnRepo($, command));
        const last = same ? state.last : undefined;
        return stamp(state.task, await taskPrint($), mode, last);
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
        waived: state.task ? state.task.stopAsked : !!state.waived,
      };
    });
    const loose = await looseness($, dir, command, judged.waived);
    const wants = loose.docs ? [] : judged.wants;
    const block = [loose.docs ? undefined : judged.block, loose.block]
      .filter(Boolean)
      .join("\n");
    if (!block) return next(e);
    if (mode === "observe") {
      await log($, {
        event: OBSERVED,
        task: judged.task?.id,
        track: judged.task?.track,
        text: dir ? key(dir) : "",
        reason: [...wants, ...(loose.log ? [loose.log] : [])].join("; "),
      }).catch(() => {});
      return next(e);
    }
    return { deny: block };
  });
  on("command.run", { command: "commitgate" }, commitGateCommandRun);
}
