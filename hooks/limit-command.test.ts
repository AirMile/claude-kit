import { expect, test } from "claude-code/testing";
import { measure, resume, typed, world } from "./limit-queue-fixture";

for (const arg of ["", "status", "auto", "off", "on", "pause", "resume", "bad"])
  test(`/limit ${arg} answers in text`, async ($, on) => {
    const w = world(on);
    const r = await $.command.run({ command: "limit", args: arg } as never);
    expect(typeof r.text).toBe("string");
    if (["auto", "off", "on", "pause"].includes(arg))
      expect(w.store.limitHold).toEqual({
        s1: { limit: arg === "pause" ? "on" : arg, warm: "auto" },
      });
    if (arg === "auto") expect(r.text ?? "").toContain("what you type goes through");
    if (arg === "on" || arg === "pause") expect(r.text ?? "").toContain("near the 5-hour limit");
    if (arg === "resume") expect(r.text ?? "").toContain("nothing to resume");
    if (arg === "bad") expect(r.text ?? "").toContain("/limit [status|auto|on|off|resume]");
    if (!arg || arg === "status") expect(r.text ?? "").toContain("Limit");
  });

test("/limit resume answers without waiting for a stuck replay", async ($, on) => {
  const w = world(on);
  w.state.hangPrompt = true;
  await $.session.measure(measure());
  await $.prompt.submit(typed());
  const r = await $.command.run(resume);
  expect(r.text ?? "").toContain("resuming");
  expect((await $.command.run({ command: "limit", args: "off" } as never)).text ?? "").toContain("Off");
  expect(w.store.limitHold).toEqual({ s1: { limit: "off", warm: "auto" } });
});

test("refusing /limit registration cannot skip session start", async ($, on) => {
  const w = world(on);
  const registered: string[] = [];
  let spec: unknown;
  on("session.start", async (_$, e) => ({ cwd: e.cwd }));
  on("tool.register", async () => ({ value: undefined }));
  on("command.register", async (_$, e) => {
    registered.push(e.name);
    if (e.name === "limit") { spec = e; throw new Error("registration refused"); }
    return { value: undefined };
  });
  await $.session.start({ cwd: "/p/app", surface: null, isInteractive: false });
  expect(spec).toEqual({ name: "limit", description: "Control kit's plan-limit pause",
    argumentHint: "[status|auto|on|off|resume]", immediate: true });
  expect(registered.includes("kitcompact")).toBe(true);
  expect(w.toasts.some((t) => t.includes("/limit") && t.includes("could not register"))).toBe(true);
});

test("/limit status names the Warm setting", async ($, on) => {
  world(on);
  const status = async () =>
    (await $.command.run({ command: "limit", args: "status" } as never)).text ?? "";
  await $.command.run({ command: "warm", args: "auto" } as never);
  expect(await status()).toContain("warm button: Auto");
  await $.command.run({ command: "warm", args: "off" } as never);
  expect(await status()).toContain("warm button: Off");
});
