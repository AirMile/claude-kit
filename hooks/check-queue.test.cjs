// Regression test for check-queue.cjs, with real processes on a port of its own.
// Run: node hooks/check-queue.test.cjs
const assert = require("node:assert");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");

const SCRIPT = path.join(__dirname, "check-queue.cjs");
const FIRST = 20000 + (process.pid % 20000);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

const started = new Set();
function run(args, on = FIRST) {
  const child = spawn(process.execPath, [SCRIPT, ...args.map(String)], {
    env: { ...process.env, KIT_CHECK_QUEUE_PORT: String(on) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  started.add(child);
  let out = "";
  const exit = new Promise((r) => child.on("exit", (code) => r(code)));
  const said = new Promise((r) => {
    child.stdout.on("data", (d) => {
      out += d;
      if (out.includes("\n")) r(JSON.parse(out.split("\n")[0]));
    });
    child.on("exit", () => out.includes("\n") || r(undefined));
  });
  return { child, said, exit };
}
// Holders and waiters on one port.
const holds =
  (port) =>
  (wait, label = "", max = 60_000) =>
    run(["hold", wait, max, label], port);

const tests = {
  "a free slot is held at once": async (hold, port) => {
    const a = hold(5000);
    assert.equal((await a.said).slot, "held");
    a.child.kill("SIGKILL");
  },
  "the second waits until the first lets go": async (hold, port) => {
    const a = hold(5000, "one");
    await a.said;
    const b = hold(20_000);
    let got = false;
    b.said.then(() => (got = true));
    await sleep(1200);
    assert.equal(got, false, "held by both at once");
    a.child.kill("SIGKILL"); // as a crash: nothing is cleaned up
    const said = await b.said;
    assert.equal(said.slot, "held");
    assert.ok(said.waited >= 1000, `waited ${said.waited}`);
    b.child.kill("SIGKILL");
  },
  "a wait ends at its maximum and names the holder": async (hold, port) => {
    const a = hold(5000, "kopergetij: tools/test.sh");
    await a.said;
    const said = await hold(700).said;
    assert.equal(said.slot, "busy");
    assert.equal(said.by, "kopergetij: tools/test.sh");
    assert.ok(said.waited >= 650 && said.waited < 5000, `${said.waited}`);
    a.child.kill("SIGKILL");
  },
  "eight at once: never two holders, all get a turn": async (hold, port) => {
    let holding = 0;
    let most = 0;
    await Promise.all(
      Array.from({ length: 8 }, async (_, i) => {
        const h = hold(60_000, `n${i}`);
        assert.equal((await h.said).slot, "held");
        most = Math.max(most, ++holding);
        await sleep(60);
        holding--;
        h.child.kill("SIGKILL");
      }),
    );
    assert.equal(most, 1);
  },
  "who waited longest goes first": async (hold, port) => {
    const a = hold(5000);
    await a.said;
    const order = [];
    const wait = (name) => {
      const h = hold(30_000, name);
      return h.said.then(() => {
        order.push(name);
        h.child.kill("SIGKILL");
      });
    };
    const old = wait("old");
    await sleep(4000);
    const young = wait("young");
    await sleep(700);
    a.child.kill("SIGKILL");
    await Promise.all([old, young]);
    assert.deepEqual(order, ["old", "young"]);
  },
  "the slot is given back when the holder's parent dies": async (
    hold,
    port,
  ) => {
    const code = `const c=require("child_process").spawn(process.execPath,[${JSON.stringify(SCRIPT)},"hold","5000","60000"],{stdio:["ignore","pipe","ignore"]});c.stdout.once("data",()=>console.log(c.pid));setInterval(()=>{},1000)`;
    const chat = spawn(process.execPath, ["-e", code], {
      env: { ...process.env, KIT_CHECK_QUEUE_PORT: String(port) },
      stdio: ["ignore", "pipe", "inherit"],
    });
    started.add(chat);
    const pid = Number(await new Promise((r) => chat.stdout.once("data", r)));
    chat.kill("SIGKILL");
    const next = hold(10_000);
    assert.equal((await next.said).slot, "held");
    assert.equal(alive(pid), false);
    next.child.kill("SIGKILL");
  },
  "a hold ends at its maximum": async (hold, port) => {
    const a = hold(5000, "", 400);
    await a.said;
    assert.equal(await a.exit, 0);
  },
  "another program on the port: no waiting": async (hold, port) => {
    for (const [i, greet] of ["HTTP/1.1 400\r\n\r\n", ""].entries()) {
      const other = net.createServer((s) => {
        s.on("error", () => {});
        if (greet) s.write(greet);
      });
      await new Promise((r) => other.listen(port + i, "127.0.0.1", r));
      const said = await holds(port + i)(30_000).said;
      assert.equal(said.slot, "none");
      assert.ok(said.waited < 10_000, `${said.waited}`);
      other.close();
    }
  },
  "writers returns when the last writer is gone": async (hold, port) => {
    if (process.platform === "win32")
      return assert.equal(await run(["writers", SCRIPT]).exit, 3);
    const file = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), "kit-queue-")),
      "out",
    );
    const fd = fs.openSync(file, "w");
    const job = spawn("sleep", ["2"], { stdio: ["ignore", fd, fd] });
    fs.closeSync(fd);
    const reader = fs.openSync(file, "r"); // Claude Code reads it all along
    const at = Date.now();
    assert.equal(await run(["writers", file]).exit, 0);
    assert.ok(Date.now() - at >= 1000, "returned while the job still wrote");
    assert.notEqual(job.exitCode, null);
    fs.closeSync(reader);
    fs.rmSync(path.dirname(file), { recursive: true });
  },
};

(async () => {
  let failed = 0;
  // All at once: each has ports of its own, so none waits on another's.
  await Promise.all(
    Object.entries(tests).map(async ([name, test], i) => {
      const port = FIRST + 1 + i * 2;
      try {
        await test(holds(port), port);
        console.log(`ok   ${name}`);
      } catch (err) {
        failed++;
        console.log(`FAIL ${name}\n     ${err.message}`);
      }
    }),
  );
  for (const child of started) child.kill("SIGKILL");
  console.log(`${Object.keys(tests).length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
