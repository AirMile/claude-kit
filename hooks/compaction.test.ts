import type {
  On,
  SessionCompactInput,
  SessionCompactResult,
  SessionMessage,
} from "claude-code";
import { expect, test } from "claude-code/testing";

import { isSpecNote } from "./kit-notes";
import { isReplyNote } from "./reply";

const SPEC =
  "Status: building\n\n## Acceptance criteria\n- [x] One\n- [ ] Two\n";
const HISTORY: SessionMessage[] = [
  {
    role: "user",
    text: "Fix login without changing billing",
    toolUses: [],
    handle: "u1",
  },
  {
    role: "assistant",
    text: "The retry failed; try a refresh",
    handle: "a1",
    toolUses: [
      {
        tool_use_id: "t1",
        tool: "Bash",
        input: { command: "npm test" },
        text: "FAIL",
        isError: true,
      },
    ],
  },
];
const NATIVE = {
  messages: [
    {
      role: "user" as const,
      text: "Native summary",
      toolUses: [],
      handle: "summary",
    },
  ],
  tokensBefore: 80000,
  tokensAfter: 12000,
  usage: {
    input_tokens: 20,
    output_tokens: 600,
    cache_read_input_tokens: 79000,
    cache_creation_input_tokens: 0,
  },
};

function world(
  on: On,
  opts: {
    branch?: string;
    spec?: string;
    status?: string;
    skip?: boolean;
    unavailable?: boolean;
    logFails?: boolean;
    keep?: SessionMessage[]; // what core keeps beside its summary
    storeFails?: boolean;
    statuses?: string[]; // the spec's Status per read, in order (then `status`)
    gone?: boolean; // a spec file that fails to read is not there at all
  } = {},
) {
  const seen: SessionCompactInput[] = [];
  const reads: string[] = [];
  const logs: unknown[] = [];
  const modelCalls: unknown[] = [];
  on("model.complete", async (_$, e) => {
    modelCalls.push(e);
    throw new Error("compaction must use the native summarizer");
  });
  on("model.fork", async (_$, e) => {
    modelCalls.push(e);
    throw new Error("compaction must not fork a second summarizer");
  });
  on("session.root", async () => ({ value: "/p/app" }));
  on("session.id", async () => ({ value: "s1" }));
  on("store.get", async () => {
    if (opts.storeFails) throw new Error("store unreadable");
    return { value: undefined };
  });
  const toasts: string[] = [];
  on("ui.toast", async (_$, e) => {
    toasts.push(String(e.text));
    return { value: undefined };
  });
  on("process.run", async () => {
    if (opts.unavailable) throw new Error("git unavailable");
    return {
      value: {
        exitCode: 0,
        stdout: opts.branch ?? "main",
        stderr: "",
        isStdoutTruncated: false,
        isStderrTruncated: false,
      },
    };
  });
  on("fs.read", async (_$, e) => {
    reads.push(e.path);
    if (!opts.spec || !e.path.endsWith(`/docs/specs/${opts.spec}.md`))
      throw new Error("missing");
    return {
      value: SPEC.replace("building", opts.statuses?.shift() ?? opts.status ?? "building"),
    };
  });
  on("fs.exists", async () => ({ value: !opts.gone }));
  let clock = 1000;
  on("clock.now", async () => ({ value: (clock += 250) }));
  on("ui.log", async (_$, e) => {
    if (opts.logFails) throw new Error("logging unavailable");
    logs.push(e);
    return { value: undefined };
  });
  on("session.compact", async (_$, e) => {
    seen.push(e);
    if (opts.skip) return { skip: "not enough messages" };
    return opts.keep?.length
      ? { ...NATIVE, messages: [...NATIVE.messages, ...opts.keep] }
      : NATIVE;
  });
  return { seen, reads, logs, modelCalls, toasts };
}

function input(
  trigger: SessionCompactInput["trigger"] = "manual",
  messages: readonly SessionMessage[] = HISTORY,
) {
  return {
    trigger,
    messages,
    instructions: "Keep the exact migration command",
  };
}

// The last reply's note is reply.test.ts's.
async function compactNoReply(
  $: { session: { compact: (i: never) => Promise<SessionCompactResult> } },
  i: unknown,
): Promise<SessionCompactResult> {
  const r = await $.session.compact(i as never);
  if (!r.messages?.some(isReplyNote)) return r;
  return { ...r, messages: r.messages.filter((m) => !isReplyNote(m)) };
}

function completed(result: SessionCompactResult) {
  if (!result.messages) throw new Error("expected a completed compaction");
  return result;
}

test("every main compaction trigger adds preservation priorities and keeps user instructions", async ($, on) => {
  const w = world(on);
  for (const trigger of ["manual", "auto", "plugin", "precompute"] as const) {
    await compactNoReply($, input(trigger));
    const e = w.seen[w.seen.length - 1]!;
    expect(e.trigger).toBe(trigger);
    expect(e.instructions).toContain("Keep the exact migration command");
    for (const word of [
      "corrections",
      "decisions",
      "failed",
      "tests",
      "next",
      "uncommitted",
      "was committed",
      "pushed",
      "branch",
      "subagents",
      "background commands",
      "unknown",
    ])
      expect(e.instructions).toContain(word);
    // Without an open spec there is no Handoff to measure from.
    expect(e.instructions).not.toContain("Handoff");
    expect(e.messages).toEqual(HISTORY);
  }
  expect(w.modelCalls).toEqual([]);
});

test("without a spec the native summary, handles and usage pass through unchanged", async ($, on) => {
  const w = world(on);
  const result = await compactNoReply($, input());
  expect(result).toEqual(NATIVE);
  expect(w.seen[0]!.messages).toEqual(HISTORY);
});

test("feature branches retain the spec recovery note after the native summary", async ($, on) => {
  const w = world(on, { branch: "feat/login", spec: "login" });
  const result = completed(await compactNoReply($, input()));
  expect(w.seen[0]!.instructions).toContain("docs/specs/login.md");
  expect(w.seen[0]!.instructions).toContain("since its last Handoff");
  expect(result.messages[0]).toEqual(NATIVE.messages[0]);
  expect(result.messages[1]!.text).toContain("Status: building");
  expect(result.messages[1]!.text).toContain("criteria 1/2");
  expect(result.messages[1]!.text).toContain("Handoff");
  expect(result.messages[1]!.text).toContain("run /task-readiness login");
  expect(result.usage).toEqual(NATIVE.usage);
  expect(result.tokensBefore).toBe(80000);
  expect(result.tokensAfter).toBe(12000);
});

test("the latest explicit task-readiness command overrides the branch, including expanded kit commands", async ($, on) => {
  const w = world(on, { branch: "fix/old", spec: "login" });
  for (const text of [
    "/kit:task-readiness login",
    "/task-readiness login",
    "<command-name>/kit:task-readiness</command-name>\n<command-args>login</command-args>",
  ]) {
    const messages = [
      ...HISTORY,
      { role: "user" as const, text, toolUses: [] },
    ];
    const result = completed(
      await compactNoReply($, input("manual", messages)),
    );
    expect(result.messages[1]!.text).toContain("docs/specs/login.md");
  }
  expect(w.reads.every((p) => p === "/p/app/docs/specs/login.md")).toBe(true);
});

test("a task-readiness command in assistant text or unsafe slug does not select a spec", async ($, on) => {
  world(on, { spec: "login" });
  for (const message of [
    { role: "assistant" as const, text: "/task-readiness login", toolUses: [] },
    { role: "user" as const, text: "/task-readiness ../login", toolUses: [] },
    {
      role: "user" as const,
      text: "For example, /task-readiness login",
      toolUses: [],
    },
  ]) {
    expect(
      await compactNoReply($, input("manual", [...HISTORY, message])),
    ).toEqual(NATIVE);
  }
});

test("a spec selected on main survives a second compaction after the command is summarized", async ($, on) => {
  world(on, { spec: "login" });
  const first = completed(
    await compactNoReply($, 
      input("manual", [
        ...HISTORY,
        { role: "user", text: "/task-readiness login", toolUses: [] },
      ]),
    ),
  );
  const second = completed(
    await compactNoReply($, input("auto", first.messages)),
  );
  expect(second.messages[1]!.text).toContain("docs/specs/login.md");
});

test("the newest task-readiness command wins and a missing spec never revives an older feature", async ($, on) => {
  const w = world(on, { branch: "feat/login", spec: "login" });
  for (const text of [
    "/task-readiness missing",
    "/task-readiness",
    "/task-readiness ../login",
  ]) {
    const result = await compactNoReply($, 
      input("manual", [
        { role: "user", text: "/task-readiness login", toolUses: [] },
        { role: "user", text, toolUses: [] },
      ]),
    );
    expect(result).toEqual(NATIVE);
  }
  expect(w.reads).toEqual(["/p/app/docs/specs/missing.md"]);
});

test("a finished spec adds no priority line and no recovery note", async ($, on) => {
  const w = world(on, { branch: "feat/login", spec: "login", status: "done" });
  expect(await compactNoReply($, input())).toEqual(NATIVE);
  expect(w.reads).toEqual(["/p/app/docs/specs/login.md"]);
  expect(w.seen[0]!.instructions).not.toContain("docs/specs/login.md");
});

test("an earlier recovery note stops repeating once its spec is done", async ($, on) => {
  const w = world(on, { spec: "login", status: "done" });
  for (const text of [
    "kit: building login · Status: manual · criteria 2/2.",
    "/task-readiness login",
  ]) {
    const result = await compactNoReply($, 
      input("auto", [...HISTORY, { role: "user", text, toolUses: [] }]),
    );
    expect(result).toEqual(NATIVE);
  }
  expect(w.reads.length).toBe(2);
});

test("a spec awaiting manual verification keeps its recovery note", async ($, on) => {
  world(on, { branch: "feat/login", spec: "login", status: "manual" });
  const result = completed(await compactNoReply($, input()));
  expect(result.messages[1]!.text).toContain("Status: manual");
});

test("precompute receives the same instructions but installs no recovery note or diagnostic", async ($, on) => {
  const w = world(on, { branch: "fix/login", spec: "login" });
  const result = await compactNoReply($, input("precompute"));
  expect(result).toEqual(NATIVE);
  expect(w.seen[0]!.instructions).toContain("docs/specs/login.md");
  expect(w.logs).toEqual([]);
});

test("subagent compaction passes through without instructions, spec reads or diagnostics", async ($, on) => {
  const w = world(on, { branch: "feat/login", spec: "login" });
  const e = { ...input(), agentId: "child" };
  expect(await compactNoReply($, e)).toEqual(NATIVE);
  expect(w.seen).toEqual([e]);
  expect(w.reads).toEqual([]);
  expect(w.logs).toEqual([]);
});

test("a native skip passes through without a recovery note or diagnostic", async ($, on) => {
  const w = world(on, { skip: true, branch: "feat/login", spec: "login" });
  expect(await compactNoReply($, input())).toEqual({
    skip: "not enough messages",
  });
  expect(w.logs).toEqual([]);
});

test("missing specs and unavailable git do not block native compaction", async ($, on) => {
  const w = world(on, { unavailable: true });
  expect(await compactNoReply($, input())).toEqual(NATIVE);
  expect(w.seen.length).toBe(1);
  expect(w.seen[0]!.instructions).toContain("corrections");
});

test("completed compactions log the native counts and usage", async ($, on) => {
  const w = world(on);
  await compactNoReply($, input());
  const logs = JSON.stringify(w.logs);
  for (const value of ["80000", "12000", "600", "79000", "250"])
    expect(logs).toContain(value);
});

test("a diagnostic failure cannot discard a completed native compaction", async ($, on) => {
  world(on, { logFails: true });
  expect(await compactNoReply($, input())).toEqual(NATIVE);
});

test("the last reply closes the context; a command quoted in it never selects a spec", async ($, on) => {
  const w = world(on, { spec: "login" });
  const quoted = {
    role: "assistant" as const,
    text: "Next: run /task-readiness login",
    toolUses: [],
  };
  const r = completed(await $.session.compact(input("manual", [...HISTORY, quoted])));
  const last = r.messages!.at(-1)!;
  expect(isReplyNote(last)).toBe(true);
  expect(last.text).toContain("Next: run /task-readiness login");
  // The next compaction sees only that note as the command's source.
  const again = completed(
    await $.session.compact(input("manual", [NATIVE.messages[0]!, last])),
  );
  expect(again.messages!.some((m) => m.text.startsWith("kit: building"))).toBe(false);
  expect(w.reads.length).toBe(0);
});

test("a spec note is replaced, not stacked, on every compaction", async ($, on) => {
  const keep: SessionMessage[] = [];
  world(on, { branch: "feat/login", spec: "login", keep });
  const isSpec = (m: SessionMessage) => m.text.startsWith("kit: building");
  const first = completed(await compactNoReply($, input()));
  keep.push(...first.messages!.filter(isSpec));
  expect(keep.length).toBe(1);
  // Core keeps that note beside its summary: still one after the next compaction.
  const next = completed(await compactNoReply($, input("manual", [...HISTORY, ...keep])));
  expect(next.messages!.filter(isSpec).length).toBe(1);
});

test("a note that cannot be read keeps its earlier copy, is named, and the rest still comes back", async ($, on) => {
  const pins = {
    role: "user" as const,
    text: "kit pins: text the user pinned in this chat, word for word, restored after compaction. x",
    toolUses: [],
  };
  const w = world(on, { storeFails: true, keep: [pins] });
  const r = completed(await $.session.compact(input()));
  expect(r.messages!.some((m) => m.text === pins.text)).toBe(true);
  expect(isReplyNote(r.messages!.at(-1)!)).toBe(true);
  const toast = w.toasts.find((t) => t.startsWith("kit: compacted"));
  expect(toast).toContain("80k → 12k");
  expect(toast).toContain("restored last reply");
  expect(toast).toContain("could not read recent messages, readiness, flow task, pins");
});

test("a spec note core kept stays when the spec can't be read now", async ($, on) => {
  const note = {
    role: "user" as const,
    text: "kit: building login · Status: building · criteria 1/2. Re-read docs/specs/login.md",
    toolUses: [],
  };
  const w = world(on, { keep: [note] }); // the spec file is there, but every read fails
  const r = completed(await compactNoReply($, input("manual", [...HISTORY, note])));
  expect(r.messages!.filter((m) => m.text === note.text).length).toBe(1);
  expect(w.toasts.join("\n")).toContain("spec");
});

test("a spec file that is gone drops the note core kept", async ($, on) => {
  const note = {
    role: "user" as const,
    text: "kit: building login · Status: building · criteria 1/2. Re-read docs/specs/login.md",
    toolUses: [],
  };
  world(on, { keep: [note], gone: true });
  const r = completed(await compactNoReply($, input("manual", [...HISTORY, note])));
  expect(r.messages!.some(isSpecNote)).toBe(false);
});

test("a spec finished between the reads drops the note core kept", async ($, on) => {
  const note = {
    role: "user" as const,
    text: "kit: building login · Status: building · criteria 1/2. Re-read docs/specs/login.md",
    toolUses: [],
  };
  world(on, { branch: "feat/login", spec: "login", statuses: ["building", "done"], keep: [note] });
  const r = completed(await compactNoReply($, input("manual", [...HISTORY, note])));
  expect(r.messages!.some(isSpecNote)).toBe(false);
});

test("a spec already finished before the summary drops the note core kept", async ($, on) => {
  const note = {
    role: "user" as const,
    text: "kit: building login · Status: building · criteria 1/2. Re-read docs/specs/login.md",
    toolUses: [],
  };
  world(on, { branch: "feat/login", spec: "login", status: "done", keep: [note] });
  const r = completed(await compactNoReply($, input("manual", [...HISTORY, note])));
  expect(r.messages!.some(isSpecNote)).toBe(false);
});
