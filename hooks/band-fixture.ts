import type { On } from "claude-code";
import type { TestBody } from "claude-code/testing";

// The world beneath the band for its meters: Claude's and ChatGPT's limits, and the CLI
// answering `/usage`. kit's own mod is loaded around the test.
const NOW = Date.parse("2026-10-27T12:00:00Z");

// What `claude -p "/usage" --output-format json` prints.
export const usageAnswer = (result: string, num_turns = 0) =>
  JSON.stringify({ type: "result", num_turns, result });
export const FABLE_USAGE = usageAnswer(
  [
    "You are currently using your subscription to power your Claude Code usage",
    "",
    "Current session: 20% used · resets Dec 20 at 6pm (Europe/Amsterdam)",
    "Current week (all models): 52% used · resets Dec 22 at 1pm (Europe/Amsterdam)",
    "Current week (Fable): 82% used · resets Dec 22 at 1pm (Europe/Amsterdam)",
  ].join("\n"),
);

export function bandWorld(
  on: On,
  opts: {
    usage?: string;
    surface?: "terminal" | "desktop";
    store?: Record<string, unknown>;
    held?: boolean; // a pressed button's timer waits for `rest()`
  } = {},
) {
  const store: Record<string, unknown> = { plan: "max", ...opts.store };
  const asked: (readonly string[])[] = []; // every `claude -p /usage` run
  const clock = { now: NOW };
  const answer = { stdout: opts.usage ?? FABLE_USAGE, exitCode: 0 }; // what `/usage` gives
  const out = (stdout: string, exitCode = 0) => ({
    value: {
      exitCode,
      isStdoutTruncated: false,
      isStderrTruncated: false,
      stdout,
      stderr: "",
    },
  });
  on("session.root", async () => ({ value: "/p/app" }));
  on("session.id", async () => ({ value: "s1" }));
  on("session.model", async () => ({ value: "claude-sonnet-5-6" }));
  on("session.turns", async () => ({ value: 0 }));
  on("session.usage", async () => ({
    value: {
      startedAt: 0,
      context: { window: 200_000, percent: 10 },
      rateLimits: [
        { kind: "five_hour", percentUsed: 6, resetsAt: "2026-10-27T16:25:00Z" },
        { kind: "seven_day", percentUsed: 35, resetsAt: "2026-11-01T01:00:00Z" },
      ],
    },
  }));
  on("clock.now", async () => ({ value: clock.now }));
  const waits: (() => void)[] = [];
  on("clock.after", (_$, e) =>
    opts.held && e.ms === 1000
      ? new Promise((r) => waits.push(() => r({ value: undefined })))
      : Promise.resolve({ value: undefined }),
  );
  const rest = () => {
    for (const go of waits.splice(0)) go();
  };
  on("clock.every", () => new Promise<never>(() => {}));
  on("store.get", async (_$, e) => ({ value: store[e.key] }));
  on("store.set", async (_$, e) => {
    store[e.key] = e.value;
    return { value: undefined };
  });
  on("session.surfaces", async () => ({ value: [opts.surface ?? "desktop"] }));
  const toasts: string[] = [];
  on("ui.toast", async (_$, e) => {
    toasts.push(String(e.text));
    return { value: undefined };
  });
  on("session.end", async () => ({ sessionId: "s1" }));
  on("ui.log", async () => ({ value: undefined }));
  on("fs.exists", async () => ({ value: true }));
  on("session.measure", async (_$, e) => ({ changed: e.changed }));
  on("process.run", async (_$, e) => {
    if (String(e.argv[1]).endsWith("codex-status.js"))
      return out(
        `${JSON.stringify({
          argv: ["/bin/codex"],
          models: [],
          limits: {
            five_hour: { pct: 10, resetsAt: "2026-10-27T14:00:00Z" },
            seven_day: { pct: 22, resetsAt: "2026-10-30T12:00:00Z" },
          },
        })}\n`,
      );
    if (e.argv.includes("/usage")) {
      asked.push(e.argv);
      return out(answer.stdout, answer.exitCode);
    }
    return out("");
  });
  return { asked, answer, clock, rest, store, toasts };
}

export const measure = ($: Parameters<TestBody>[0]) =>
  $.session.measure({
    context: { window: 200_000, percent: 10, tokens: 20_000 },
    rateLimits: [
      { kind: "five_hour", percentUsed: 6, resetsAt: "2026-10-27T16:25:00Z" },
      { kind: "seven_day", percentUsed: 35, resetsAt: "2026-11-01T01:00:00Z" },
    ],
    changed: ["rateLimits"],
  } as never);

export const mountBand = (
  $: Parameters<TestBody>[0],
  surface: "terminal" | "desktop",
) =>
  $.ui.mount({
    plugin: "kit",
    surface,
    component: "AbovePrompt",
    props: { hasSurvey: false } as never,
  });
