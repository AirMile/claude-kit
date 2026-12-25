import type { On, SessionCompactTrigger, SessionMessage } from "claude-code";
import { expect, test } from "claude-code/testing";

import { keepTail, steps, tailRoom, withTail, workingTail } from "./working-tail";

const user = (text: string, handle = text): SessionMessage => ({
  role: "user",
  text,
  toolUses: [],
  handle,
});
const says = (text: string, handle = text): SessionMessage => ({
  role: "assistant",
  text,
  toolUses: [],
  handle,
});
const call = (...ids: string[]): SessionMessage => ({
  role: "assistant",
  text: "",
  toolUses: ids.map((id) => ({ tool_use_id: id, tool: "Bash", input: { command: "ls" } })),
  handle: `call-${ids.join("+")}`,
});
const answer = (id: string, chars = 1_000, result?: unknown): SessionMessage => ({
  role: "user",
  text: "",
  toolUses: [],
  toolResults: [{ tool_use_id: id, text: "x".repeat(chars), isError: false, result }],
  handle: `answer-${id}`,
});
const step = (id: string, chars?: number) => [call(id), answer(id, chars)];
const SUMMARY = user("summary of what came before");
const BEFORE = [user("fix the login"), ...step("a"), ...step("b"), ...step("c")];
const handles = (rows: readonly SessionMessage[]) => rows.map((m) => m.handle);
const ROOM = 44_000; // characters: 20k tokens

test("the room is 20k tokens, a tenth of the context in a small window", () => {
  expect(tailRoom(367_000)).toBe(ROOM);
  expect(Math.round(tailRoom(60_000))).toBe(13_200);
});

test("the tail is every step that fits, never the prompt or summary before them", () => {
  expect(handles(workingTail(BEFORE, ROOM))).toEqual(handles(BEFORE.slice(1)));
  expect(handles(workingTail(BEFORE, 3_000))).toEqual(handles(BEFORE.slice(3)));
  expect(workingTail(BEFORE, 500)).toEqual([]);
  expect(workingTail([SUMMARY], ROOM)).toEqual([]);
});

test("a last step too large on its own leaves no tail", () => {
  expect(workingTail([...BEFORE, ...step("d", ROOM)], ROOM)).toEqual([]);
});

test("a user's message between the steps stays in its place", () => {
  const rows = [...BEFORE, says("done"), user("and the logout"), ...step("d")];
  expect(handles(workingTail(rows, ROOM))).toEqual(handles(rows.slice(1)));
});

test("thinking stays behind, and no result is there without its call at any size", () => {
  // Thinking, then two calls of one reply, each its own row as the engine hands them.
  const rows = [
    user("go"),
    ...step("a", 5_000),
    says("", "thinking"),
    call("b"),
    call("c"),
    answer("b"),
    answer("c"),
    says("", "more thinking"),
    ...step("d"),
    ...step("e"),
  ];
  const starts = new Set<string | undefined>();
  for (let room = 1_000; room < 12_000; room += 200) {
    const tail = workingTail(rows, room);
    if (!tail.length) continue;
    starts.add(tail[0]!.handle);
    expect(handles(tail).filter((h) => h?.includes("thinking"))).toEqual([]);
    const calls = tail.flatMap((m) => m.toolUses.map((u) => u.tool_use_id));
    const results = tail.flatMap((m) => (m.toolResults ?? []).map((r) => r.tool_use_id));
    expect([...results].sort()).toEqual([...calls].sort());
  }
  expect([...starts].sort()).toEqual(["call-a", "call-b", "call-d", "call-e"]);
});

test("no start where a slower call further back answers inside the tail", () => {
  const rows = [user("go"), call("a"), call("b"), answer("b"), call("c"), answer("a"), answer("c")];
  const all = handles(rows.slice(1));
  for (let room = 500; room < 6_000; room += 100) {
    const tail = handles(workingTail(rows, room));
    if (tail.length) expect(tail).toEqual(all); // call-c comes after a user row, yet never starts
  }
  expect(handles(workingTail(rows, ROOM))).toEqual(all);
});

test("images in a result count, though its text leaves them out", () => {
  const shot = { content: Array.from({ length: 4 }, () => ({ type: "image", data: "" })) };
  const rows = [user("look"), ...step("a"), call("b"), answer("b", 0, shot)];
  expect(handles(workingTail(rows, 16_000))).toEqual([]);
  expect(handles(workingTail(rows, 17_000))).toEqual(["call-b", "answer-b"]);
});

test("no tail while a call has no result, or for rows without the engine's handle", () => {
  expect(workingTail([...BEFORE, call("d")], ROOM)).toEqual([]);
  const bare = BEFORE.map(({ handle: _, ...m }) => m);
  expect(workingTail(bare, ROOM)).toEqual([]);
});

test("rows core kept itself stay once, in the order of the conversation", () => {
  const tail = BEFORE.slice(1);
  const note = user("core's own note", "n");
  // None kept: right after the summary, before what core or another mod added.
  expect(handles(withTail([SUMMARY, note], BEFORE, tail))).toEqual(
    handles([SUMMARY, ...tail, note]),
  );
  // The last step kept by core: the older ones go before it, what core added after it stays last.
  expect(handles(withTail([SUMMARY, ...BEFORE.slice(5), note], BEFORE, tail))).toEqual(
    handles([SUMMARY, ...tail, note]),
  );
  // Core's own last step came with its thinking: older steps before it would make that invalid.
  const thought = [...BEFORE.slice(0, 5), says("", "thinking"), ...BEFORE.slice(5)];
  expect(handles(withTail([SUMMARY, ...thought.slice(5)], thought, tail))).toEqual(
    handles([SUMMARY, ...tail]),
  );
  // More kept by core than the tail holds.
  expect(handles(withTail([SUMMARY, ...tail], BEFORE, BEFORE.slice(5)))).toEqual(
    handles([SUMMARY, ...tail]),
  );
});

test("only an automatic compaction keeps the steps; odd rows leave core's result as it is", () => {
  const core = [SUMMARY];
  for (const trigger of ["manual", "plugin", "precompute"] as SessionCompactTrigger[])
    expect(keepTail(trigger, BEFORE, core)).toEqual({ messages: core, steps: 0 });
  expect(keepTail("auto", BEFORE, core, 367_000).steps).toBe(3);
  expect(steps(keepTail("auto", BEFORE, core, 367_000).messages)).toBe(3);
  // Core kept all that fits: its result stands untouched, thinking included.
  const own = [SUMMARY, ...BEFORE.slice(1)];
  expect(keepTail("auto", BEFORE, own, 367_000)).toEqual({ messages: own, steps: 0 });
  // No size from core: a tenth of what the rows hold, so a short chat keeps nothing.
  expect(keepTail("auto", BEFORE, core)).toEqual({ messages: core, steps: 0 });
  const odd = [user("go"), { role: "assistant", handle: "x" } as never];
  expect(keepTail("auto", odd, core, 367_000)).toEqual({ messages: core, steps: 0 });
});

// The installed mod, over core's stub.
function world(on: On, core: SessionMessage[]) {
  const store: Record<string, unknown> = {};
  const toasts: string[] = [];
  on("session.root", async () => ({ value: "/p/app" }));
  on("session.id", async () => ({ value: "s1" }));
  on("store.get", async (_$, e) => ({ value: store[e.key] }));
  on("store.set", async (_$, e) => {
    store[e.key] = e.value;
    return { value: undefined };
  });
  on("ui.toast", async (_$, e) => {
    toasts.push(String(e.text));
    return { value: undefined };
  });
  on("ui.log", async () => ({ value: undefined }));
  on("clock.now", async () => ({ value: 1_000 }));
  on("fs.exists", async () => ({ value: false }));
  on("session.compact", async () => ({
    messages: core,
    tokensBefore: 367_000,
    tokensAfter: 29_000,
  }));
  return { store, toasts };
}

test("the mod keeps the steps between the summary and its own notes, and says so", async ($, on) => {
  const rows = [
    user("fix the login"),
    says("I will look at the form first"),
    ...step("a", 80_000),
    ...step("b"),
    ...step("c"),
  ];
  const w = world(on, [SUMMARY, ...rows.slice(-2)]);
  const run = (trigger: string) =>
    $.session.compact({ trigger, messages: rows } as never) as Promise<{
      messages: SessionMessage[];
    }>;
  const auto = (await run("auto")).messages;
  expect(handles(auto).slice(0, 5)).toEqual(handles([SUMMARY, ...rows.slice(-4)]));
  expect(auto[auto.length - 1]!.text).toContain("I will look at the form first"); // the reply's note
  expect(w.toasts[0]).toContain("restored last 2 steps");
  const row = (w.store["kit:context-ledger"] as Record<string, { notes: object }[]>)["/p/app"]![0];
  expect(row).toMatchObject({ notes: { restored: ["last 2 steps", "last reply"] } });
  const manual = (await run("manual")).messages;
  expect(handles(manual).filter((h) => h === "call-b")).toEqual([]);
});
