import type { EngineInterface } from "claude-code";

// Claude's weekly Fable limit for the band: the engine hands a mod only the 5h and the all-models
// week, so it comes from a child `claude -p "/usage"`, which the CLI answers itself, without a
// model run or tokens. `--safe-mode` keeps kit out of that child. Read at most every 10 minutes.
// An answer that did take a model turn ends the reading for this session, so it never spends
// quota twice.

const FRESH_MS = 10 * 60_000;

type Answer = { num_turns?: number; result?: string };

function parse(stdout: string): Answer | undefined {
  try {
    const o = JSON.parse(stdout.slice(stdout.indexOf("{"))) as Answer;
    return typeof o.result === "string" ? o : undefined;
  } catch {
    return undefined;
  }
}

// Percent used from the line `Current week (Fable): 82% used · resets …`; a plan without that
// limit has no such line.
export function parseFableUsage(stdout: string): number | undefined {
  const hit = /^Current week \(Fable[^)]*\): ([\d.]+)% used/m.exec(
    parse(stdout)?.result ?? "",
  );
  return hit ? Number(hit[1]) : undefined;
}

let pct: number | undefined;
let readAt: number | undefined;
let stopped = false;
let reading: Promise<boolean> | undefined;

export const fableCached = (): number | undefined => pct;

async function read($: EngineInterface): Promise<boolean> {
  const now = await $.clock.now();
  if (stopped || (readAt !== undefined && now - readAt < FRESH_MS))
    return false;
  readAt = now;
  // The running CLI's own binary, else the one on the PATH. A Windows install with only the npm
  // shim (claude.cmd) and no such variable does not start without a shell: no figure there.
  const bin = await $.env.get("CLAUDE_CODE_EXECPATH").catch(() => undefined);
  const ran = await $.process
    .run(
      [
        bin || "claude",
        "-p",
        "/usage",
        "--safe-mode",
        "--no-session-persistence",
        "--output-format",
        "json",
      ],
      { stdin: "", timeoutMs: 30_000 },
    )
    .catch(() => undefined);
  const ok = ran?.exitCode === 0;
  stopped = (parse(ran?.stdout ?? "")?.num_turns ?? 0) > 0;
  pct = ok && !stopped ? parseFableUsage(ran.stdout) : undefined;
  return true;
}

// Reads when the last reading is old; true when it read, so the band can draw it.
export function readFable($: EngineInterface): Promise<boolean> {
  reading ??= read($)
    .catch(() => false)
    .finally(() => {
      reading = undefined;
    });
  return reading;
}
