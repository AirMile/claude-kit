#!/usr/bin/env node
/**
 * The machine-wide slot for one heavy check at a time (check-queue.ts starts this).
 *
 * The slot is a listening port on 127.0.0.1: the system lets one process have it and takes it
 * back when that process dies, so a crashed chat leaves nothing to clean up. No files.
 *
 *   hold <max wait ms> <max hold ms> [label]
 *     Prints one JSON line, then keeps the slot until it is killed, its parent is gone or the
 *     max hold is over:
 *       {"slot":"held","waited":<ms>,"by":"<label of who had it>"}
 *     or prints and exits without the slot:
 *       {"slot":"busy","waited":<ms>,"by":"<label>"}   the wait was over
 *       {"slot":"none","waited":<ms>}                  the port is no use here: do not wait
 *   writers <file>
 *     Returns once no process writes to <file> any more (a background command's output).
 *     Exit 0: done, 3: cannot tell on this system.
 */
const net = require("node:net");
const { spawnSync } = require("node:child_process");

const HOST = "127.0.0.1";
const PORT = Number(process.env.KIT_CHECK_QUEUE_PORT) || 47613;
const HELLO = "kit-check-queue ";
const PARENT_MS = 1000;
const GREET_MS = 3000;

const parent = process.ppid;
function parentGone() {
  // macOS and Linux hand an orphan to another parent; Windows keeps the old id.
  if (process.ppid !== parent) return true;
  try {
    process.kill(parent, 0);
    return false;
  } catch (err) {
    return err.code === "ESRCH";
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Takes the port: the server, or the error code. */
function take(label) {
  return new Promise((resolve) => {
    const server = net.createServer((socket) => {
      socket.on("error", () => {});
      socket.write(`${HELLO}${label}\n`);
    });
    server.once("error", (err) => resolve({ code: err.code }));
    server.listen({ host: HOST, port: PORT, exclusive: true }, () =>
      resolve({ server }),
    );
  });
}

/**
 * Stays connected to the holder until it lets go or `ms` is over.
 * "free": try again; "over": the wait is over; "foreign": another program has the port.
 */
function follow(ms, seen) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: HOST, port: PORT });
    let text = "";
    let known = false;
    const end = (how) => {
      clearTimeout(over);
      clearTimeout(greet);
      socket.destroy();
      resolve(how);
    };
    const over = setTimeout(() => end("over"), ms);
    const greet = setTimeout(() => known || end("foreign"), GREET_MS);
    socket.on("data", (part) => {
      if (known) return;
      text += part;
      const line = text.indexOf("\n");
      if (!HELLO.startsWith(text.slice(0, HELLO.length)) || text.length > 500)
        return end("foreign");
      if (line < 0) return;
      known = true;
      seen(text.slice(HELLO.length, line));
    });
    socket.on("error", () => end("free"));
    socket.on("close", () => end(known || !text ? "free" : "foreign"));
  });
}

async function hold(maxWait, maxHold, label) {
  const began = Date.now();
  const waited = () => Date.now() - began;
  const say = (o) => process.stdout.write(JSON.stringify(o) + "\n");
  process.stdout.on("error", () => process.exit(0)); // nobody reads: the chat is gone
  setInterval(() => parentGone() && process.exit(0), PARENT_MS);
  let by = "";
  let quick = 0; // connections that ended at once, in a row
  for (;;) {
    const got = await take(label);
    if (got.server) {
      setTimeout(() => process.exit(0), maxHold);
      return say({ slot: "held", waited: waited(), by });
    }
    if (got.code !== "EADDRINUSE") {
      say({ slot: "none", waited: waited() });
      return process.exit(0);
    }
    const left = maxWait - waited();
    const at = Date.now();
    const how = left > 0 ? await follow(left, (l) => (by = l)) : "over";
    // A port that is taken and never answers (or hangs up at once) is not ours to wait for.
    quick = Date.now() - at < 50 && how === "free" ? quick + 1 : 0;
    if (how === "over") {
      say({ slot: "busy", waited: waited(), by });
      return process.exit(0);
    }
    if (how === "foreign" || quick > 100) {
      say({ slot: "none", waited: waited() });
      return process.exit(0);
    }
    // Who waited longest tries first.
    await sleep(300 / (1 + waited() / 1000));
  }
}

/** Whether another process has `file` open for writing; undefined: cannot tell. */
function written(file) {
  if (process.platform === "win32") return undefined;
  const ran = spawnSync("lsof", ["-Fpa", "--", file], { encoding: "utf8" });
  if (ran.error || ran.stderr.includes("No such file")) return undefined;
  return /^a[wu]/m.test(ran.stdout);
}

async function writers(file) {
  setInterval(() => parentGone() && process.exit(0), PARENT_MS).unref();
  for (;;) {
    const busy = written(file);
    if (busy === undefined) process.exit(3);
    if (!busy) process.exit(0);
    await sleep(1000);
  }
}

const [mode, ...args] = process.argv.slice(2);
if (mode === "hold")
  hold(
    Number(args[0]),
    Number(args[1]),
    (args[2] || "").replace(/\s+/g, " ").slice(0, 200),
  );
else if (mode === "writers" && args[0]) writers(args[0]);
else {
  console.error(
    "usage: check-queue.cjs hold <wait ms> <hold ms> [label] | writers <file>",
  );
  process.exit(2);
}
