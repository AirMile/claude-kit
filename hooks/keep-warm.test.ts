import type { On } from "claude-code";
import { expect, test } from "claude-code/testing";

// kit's own mod is loaded around the test; these hooks only answer what is beneath it.
function world(on: On) {
  const timers: number[] = [];
  on("clock.now", async () => ({ value: Date.parse("2026-10-16T12:00:00Z") }));
  on("clock.every", (_$, e) => {
    timers.push(e.ms);
    return new Promise<never>(() => {}); // never fires here
  });
  on("ui.invalidate", async () => ({ value: undefined }));
}
const run = (command: string, args = "") => ({ command, args }) as never;

test("/warm toggles between Auto and Warm, a name sets it", async ($, on) => {
  world(on);
  expect((await $.command.run(run("warm"))).text).toContain("Keep warm on");
  expect((await $.command.run(run("warm"))).text).toContain("Keep warm auto");
  expect((await $.command.run(run("warm", "on"))).text).toContain("Keep warm on");
  expect((await $.command.run(run("warm", "on"))).text).toContain("Keep warm on");
  expect((await $.command.run(run("warm", "off"))).text).toBe("Keep warm off.");
  expect((await $.command.run(run("warm", "auto"))).text).toContain("Keep warm auto");
  expect((await $.command.run(run("warm", "hot"))).text).toContain("Usage: /warm");
});

// A new chat (Warm on Auto): one turn, then 51 idle minutes and a tick of the mod's clock.
function autoWorld(on: On) {
  const w = { now: Date.parse("2026-10-16T12:00:00Z"), pings: 0, tick: () => {} };
  const store: Record<string, unknown> = {};
  on("clock.now", async () => ({ value: w.now }));
  on("clock.every", () => new Promise((r) => (w.tick = () => r({ value: undefined }))));
  on("clock.after", () => new Promise<never>(() => {}));
  on("session.id", async () => ({ value: "s1" }));
  on("session.root", async () => ({ value: "/p/app" }));
  on("store.get", async (_$, e) => ({ value: store[e.key] }));
  on("store.set", async (_$, e) => ((store[e.key] = e.value), { value: undefined }));
  on("ui.invalidate", async () => ({ value: undefined }));
  on("ui.toast", async () => ({ value: undefined }));
  on("turn.start", async (_$, e) => ({ turnId: e.turnId }));
  on("turn.complete", async () => ({ text: "" }));
  on("classic.Stop", async () => ({}));
  on("model.fork", async () => {
    w.pings += 1;
    return { value: { isAnswered: true, text: "ok" } } as never;
  });
  return w;
}

for (const [what, last, pings] of [
  ["a question to the user", "Zal ik het bouwen?", 1],
  ["a finished answer", "Klaar.", 0],
  ["a turn held open by a question card", undefined, 1],
] as const)
  test(`Auto after ${what}: ${pings} ping`, async ($, on) => {
    const w = autoWorld(on);
    await $.turn.start({ text: "x", turnId: "t1" } as never);
    if (last !== undefined) {
      await $.classic.Stop({
        stop_hook_active: false,
        last_assistant_message: last,
        background_tasks: [],
      } as never);
      await $.turn.complete({ answer: last, reason: "answer" } as never);
    }
    w.now += 1000;
    await $.command.run(run("warm", "auto"));
    w.tick(); // the first tick counts the idle time from here
    await new Promise((r) => setTimeout(r, 20));
    w.now += 51 * 60_000;
    w.tick();
    await new Promise((r) => setTimeout(r, 20));
    expect(w.pings).toBe(pings);
  });

test("an aborted turn leaves Auto nothing to wait for", async ($, on) => {
  const w = autoWorld(on);
  await $.turn.start({ text: "x", turnId: "t1" } as never);
  await $.turn.complete({ answer: "", reason: "aborted" } as never);
  w.tick();
  await new Promise((r) => setTimeout(r, 20));
  w.now += 51 * 60_000;
  w.tick();
  await new Promise((r) => setTimeout(r, 20));
  expect(w.pings).toBe(0);
});

test("/band draws the band again and says how to unfold it", async ($, on) => {
  world(on);
  expect((await $.command.run(run("band"))).text).toContain("ctrl+x ctrl+a");
});
