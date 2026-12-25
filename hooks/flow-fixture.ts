import type { On, ToolCallResult } from "claude-code";
import type { TestBody } from "claude-code/testing";

// kit's own mod is loaded around the test; these hooks only answer what is beneath it.
// `git`: src/a.ts's blob in git's index and in the worktree; absent, no git and flow goes by
// tool calls. A commit makes the index the worktree's. Its prints are the session root's only;
// a folder under /p/app/.claude/worktrees/<name> is a repo of its own (rev-parse).
function result(
  value: unknown,
  failed: boolean,
): Exclude<ToolCallResult, { deny: string }> {
  return failed ? { result: value, isError: true } : { result: value };
}

export function world(
  on: On,
  store: Record<string, unknown> = {},
  // `hold`: the next git call `at` names (default: a rev-parse in a worktree) calls `entered`
  // and waits for `until`.
  git?: {
    index: string;
    work: string;
    fresh?: string;
    staged?: string; // what `git diff --cached` (the commit gate's scan) answers
    // any other git call the test answers itself (the commit gate's reads); undefined: default
    answer?: (
      argv: readonly string[],
      cwd: string,
    ) => { exitCode?: number; stdout: string; stderr?: string } | undefined;
    hold?: {
      entered: () => void;
      until: Promise<void>;
      at?: (sub: string | undefined, cwd: string) => boolean;
    };
  },
  out: (command: string) => string = () => "",
  tokens?: number, // the context reading; absent: none
  repo = { root: "/p/app", top: "/p/app" }, // the session root and its repo's top
) {
  let now = Date.parse("2026-10-27T12:00:00Z");
  // `slowStop`: another plugin's Stop hook that takes its time, once.
  // `run`, `bash`: a test's own answer to a command the mod runs, or to a Bash call; `now`
  // may throw for a clock that fails, `fires` picks the timers that go off.
  const other: {
    slowStop?: () => Promise<void>;
    run?: (argv: readonly string[]) => Promise<number> | undefined;
    bash?: () => ToolCallResult;
    now?: () => void;
    fires?: (ms: number) => boolean;
  } = {};
  on("session.id", async () => ({ value: "s1" }));
  on("clock.now", async () => {
    other.now?.();
    return { value: now };
  });
  // A timer of an hour or more (the plan-limit pause's reset) stays pending.
  on("clock.after", (_$, e) =>
    e.ms >= 60 * 60_000 || other.fires?.(e.ms) === false
      ? new Promise<never>(() => {})
      : Promise.resolve({ value: undefined }),
  );
  on("session.root", async () => ({ value: repo.root }));
  on("session.usage", async () => ({
    value: {
      startedAt: 0,
      context: { window: 200_000, percent: 10, tokens },
      rateLimits: [],
    },
  }));
  on("ui.log", async () => ({ value: undefined }));
  on("classic.Stop", async () => {
    const wait = other.slowStop;
    other.slowStop = undefined;
    await wait?.();
    return {};
  });
  on("ui.invalidate", async () => ({ value: undefined }));
  on("process.run", async (_$, e) => {
    const [cmd, sub, flag] = e.argv;
    const code = await other.run?.(e.argv);
    if (code !== undefined)
      return {
        value: {
          exitCode: code,
          stdout: "",
          stderr: "",
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      };
    if (!git || cmd !== "git")
      return {
        value: {
          exitCode: 1,
          stdout: "",
          stderr: git ? "" : "fatal: not a git repository",
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      };
    const edited = git.work !== git.index;
    // A worktree under the session root is a repo of its own; the rest is the root's.
    const cwd = e.init?.cwd ?? repo.root;
    const hold = git.hold;
    const at =
      hold?.at ??
      ((s: string | undefined, dir: string) =>
        s === "rev-parse" && dir.includes("/.claude/worktrees/"));
    if (hold && at(sub, cwd)) {
      git.hold = undefined;
      hold.entered();
      await hold.until;
    }
    const own = git.answer?.(e.argv, cwd);
    if (own)
      return {
        value: {
          exitCode: own.exitCode ?? 0,
          stdout: own.stdout,
          stderr: own.stderr ?? "",
          isStdoutTruncated: false,
          isStderrTruncated: false,
        },
      };
    const stdout =
      sub === "rev-parse"
        ? `${/\/\.claude\/worktrees\/[^/]+/.exec(cwd)?.[0] ? cwd.replace(/(\/\.claude\/worktrees\/[^/]+).*/, "$1") : repo.top}\n`
        : sub === "ls-files"
          ? flag === "-s"
            ? `100644 ${git.index} 0\tsrc/a.ts\n`
            : `${git.fresh ?? ""}\n`
          : sub === "diff"
            ? e.argv.includes("--cached") && git.staged !== undefined
              ? git.staged
              : edited
                ? "M\tsrc/a.ts\n"
                : ""
            : sub === "hash-object"
              ? `${git.work}\n`
              : "";
    return {
      value: {
        exitCode: 0,
        stdout,
        stderr: "",
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    };
  });
  on("store.get", async (_$, e) => ({ value: store[e.key] }));
  on("store.set", async (_$, e) => {
    store[e.key] = e.value;
    return { value: undefined };
  });
  on("store.delete", async (_$, e) => {
    delete store[e.key];
    return { value: undefined };
  });
  on("store.keys", async () => ({ value: Object.keys(store) }));
  on("tool.call", { tool: ["Edit", "Write"] }, async (_$, e) =>
    result(
      { type: "update" },
      (e as { file_path: string }).file_path.includes("broken"),
    ),
  );
  on("tool.call", { tool: "Bash" }, async (_$, e) =>
    other.bash
      ? other.bash()
      : {
          ...result({ stdout: "", stderr: "" }, /\bfail\b/.test(e.command)),
          text: out(e.command),
        },
  );
  return { store, other, later: (ms: number) => (now += ms) };
}

type T$ = Parameters<TestBody>[0];
export const write = ($: T$, path: string) =>
  $.tool.call({ tool: "Write", file_path: path, content: "x" } as never);
export const bash = ($: T$, command: string) =>
  $.tool.call({ tool: "Bash", command } as never);
export const stop = async ($: T$, last = "Done.") =>
  (await $.classic.Stop({
    stop_hook_active: false,
    last_assistant_message: last,
    background_tasks: [],
  } as never)) as { block?: string };
