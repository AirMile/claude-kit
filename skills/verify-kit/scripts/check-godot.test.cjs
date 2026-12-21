#!/usr/bin/env node
/**
 * Tests for check-godot.cjs without Godot: a stand-in executable prints what Godot would. Covers
 * the judging, the config, and the script as a project runs it.
 * Run: node skills/verify-kit/scripts/check-godot.test.cjs
 */

const assert = require("assert");
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { judge, readConfig, screenArgs } = require("./check-godot.cjs");

// --- judging
const good = { status: 0, timedOut: 0, startError: "", output: "3 passed\n" };
const want = { proof: /^[1-9]\d* passed/m, proofName: "a passed test" };
assert.deepEqual(judge(good, want), []);
assert.deepEqual(
  judge({ ...good, output: "\x1b[32m3 passed\x1b[0m\r\n" }, want),
  [],
);
for (const [change, why] of [
  [{ status: 1 }, /exited 1/],
  [{ timedOut: 5 }, /killed after 5 s/],
  [{ startError: "ENOENT" }, /could not start/],
  [{ output: "0 passed\n" }, /missing: a passed test/],
  [{ output: "" }, /missing/],
  [{ output: "3 passed\nSCRIPT ERROR: Parse Error: x\n" }, /1 error line/],
  [{ output: "\x1b[1;31mERROR: no file\x1b[0m\n3 passed\n" }, /no file/],
  [{ output: "3 passed\nUSER ERROR: x\n" }, /error line/],
  [{ output: "3 passed\n...SCRIPT ERROR: Invalid access\n" }, /1 error line/],
  [{ output: "3 passed\nSHADER ERROR: x\n" }, /error line/],
])
  assert.match(judge({ ...good, ...change }, want).join(), why);
// the engine's own first line proves nothing
assert.match(
  judge({ ...good, output: "Godot Engine v4.7\n" }, { proof: /Godot/, proofName: "x" }).join(),
  /missing/,
);
// words about errors in a test name, and warnings, are not errors
assert.deepEqual(
  judge({ ...good, output: "* test_ERROR: shown\nWARNING: x\n3 passed\n" }, want),
  [],
);

// --- config
const runner = { args: ["-s", "x.gd"], passed: "^[1-9]\\d* passed" };
assert.deepEqual(readConfig({ boot: [{ ready: "up" }] }).boot, [
  { ready: "up", scene: undefined, frames: 30, timeout: 60 },
]);
assert.equal(readConfig({ test: runner }).test.timeout, 300);
for (const [broken, why] of [
  [[], /not an object/],
  [{ tests: runner }, /unknown key "tests"/],
  [{ test: { ...runner, args: "-s x" } }, /test.args/],
  [{ test: { args: ["-s"] } }, /test.passed is missing/],
  [{ test: { ...runner, passed: "(" } }, /test.passed/],
  [{ test: { ...runner, passed: ".*" } }, /without tests/],
  [{ test: { ...runner, passed: "\\d+ passed" } }, /without tests/],
  [{ test: { ...runner, passed: "Passing Tests" } }, /without tests/],
  [{ test: { ...runner, timeout: 0 } }, /test.timeout/],
  [{ boot: [] }, /boot is not a list/],
  [{ boot: [{}] }, /ready is missing/],
  [{ boot: [{ ready: "up", frames: 1.5 }] }, /frames/],
  [{ visual: {} }, /visual.script/],
  [{ visual: { script: "x", resolution: "big" } }, /resolution/],
])
  assert.throws(() => readConfig(broken), why);

// --- a window only where there is no other way
for (const [version, platform, show, first] of [
  ["4.7.2.stable", "darwin", "", "--embedded"],
  ["4.10.stable", "darwin", "", "--embedded"],
  ["4.4.1.stable", "darwin", "", "--windowed"],
  ["4.7.2.stable", "darwin", "1", "--windowed"],
  ["4.7.2.stable", "linux", "", "--windowed"],
])
  assert.equal(screenArgs(version, platform, show)[0], first, `${version} ${platform} ${show}`);

// --- as a project runs it
if (process.platform === "win32") {
  console.log("check-godot: judging and config ok; stand-in run skipped on Windows");
  process.exit(0);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-godot-test-"));
try {
  const scripts = path.join(dir, "my game", "scripts");
  const game = path.dirname(scripts);
  fs.mkdirSync(scripts, { recursive: true });
  fs.writeFileSync(path.join(game, "project.godot"), "");
  fs.copyFileSync(
    path.join(__dirname, "check-godot.cjs"),
    path.join(scripts, "check-godot.cjs"),
  );
  const config = (value) =>
    fs.writeFileSync(
      path.join(scripts, "check-godot.json"),
      JSON.stringify(value),
    );
  const fake = path.join(dir, "godot");
  fs.writeFileSync(
    fake,
    `#!${process.execPath}
const fs = require("fs");
const args = process.argv.slice(2);
const mode = process.env.FAKE || "";
fs.appendFileSync(${JSON.stringify(path.join(dir, "calls"))}, JSON.stringify(args) + "\\n");
if (args.includes("--version")) console.log(mode === "other" ? "" : "4.7.2.stable");
else if (args.includes("--import")) { if (mode === "import") console.log("ERROR: bad asset"); }
else if (mode === "hang") { console.log("busy"); for (;;) {} }
else if (args.includes("--list")) console.log("Godot Engine v4\\none\\ntwo\\ngameOver");
else if (args.includes("--resolution")) {
  const png = Buffer.alloc(24);
  png.write("\\x89PNG", "latin1");
  png.writeUInt32BE(mode === "nosize" ? 64 : 1280, 16);
  png.writeUInt32BE(mode === "nosize" ? 40 : 720, 20);
  const name = args.at(-1);
  if (mode !== "nopicture") fs.writeFileSync(".playtest/" + name + ".png", png);
  fs.writeFileSync(".playtest/" + name + ".txt", "x");
}
else if (args.includes("--quit-after")) console.log(mode === "noboot" ? "" : "game ready (v1)");
else console.log(mode === "notests" ? "0 passed" : "2 passed");
`,
    { mode: 0o755 },
  );
  const check = (args, mode = "", godot = fake) => {
    const r = spawnSync(
      process.execPath,
      [path.join(scripts, "check-godot.cjs"), ...args],
      { cwd: dir, encoding: "utf8", env: { ...process.env, GODOT: godot, FAKE: mode } },
    );
    return { code: r.status, text: r.stdout + r.stderr };
  };
  const expect = (result, code, text) => {
    assert.equal(result.code, code, result.text);
    assert.match(result.text, text);
  };

  expect(check(["boot"]), 2, /check-godot.json is missing/);
  config({
    test: { ...runner, timeout: 1 },
    boot: [{ ready: "game ready (v1)" }, { ready: "game ready (v1)", scene: "res://b.tscn" }],
    visual: { script: "res://scripts/check_visual.gd" },
  });
  expect(check(["import"]), 0, /import: ok/);
  expect(check(["test", "-gselect=a"]), 0, /2 passed[\s\S]*test: ok/);
  const calls = fs.readFileSync(path.join(dir, "calls"), "utf8");
  assert.match(calls, /-gselect=a/);
  assert.match(calls, /my game","--headless","--import/);
  expect(check(["boot"]), 0, /boot: ok/);
  expect(check(["visual"]), 0, /3 captured/);
  assert.ok(fs.existsSync(path.join(game, ".playtest", ".gdignore")));
  expect(check(["visual", "two"]), 0, /1 captured/);

  expect(check(["test"], "notests"), 1, /missing: a passed test/);
  expect(check(["test"], "hang"), 1, /busy[\s\S]*killed after 1 s/);
  expect(check(["test"], "import"), 1, /import: FAIL.*bad asset/);
  expect(check(["boot"], "noboot"), 1, /missing: 'game ready \(v1\)'/);
  // the picture of an earlier run must not count
  expect(check(["visual", "two"], "nopicture"), 1, /no two\.png/);
  expect(check(["visual", "two"], "nosize"), 1, /only 64x40/);
  expect(check(["boot"], "", path.join(dir, "none")), 1, /not Godot 4/);
  expect(check(["import"], "other"), 1, /not Godot 4: no version/);
  config({ test: { ...runner, timeout: 0.3333 } });
  expect(check(["test"], "hang"), 1, /killed after 0.3333 s/);
  config({ boot: [{ ready: "game ready (v1)" }], visual: { script: "res://v.gd" } });

  expect(check(["visual", "three"]), 2, /no scenario three/);
  expect(check(["boot", "x"]), 2, /takes no arguments/);
  expect(check([]), 2, /use one of/);
  config({ boot: [{ ready: "game ready (v1)" }] });
  expect(check(["test"]), 2, /has no "test"/);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
console.log("check-godot: ok");
