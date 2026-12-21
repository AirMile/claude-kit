#!/usr/bin/env node
/**
 * Runs and judges the checks of a Godot 4 project. Copied into the project by kit's /verify-kit;
 * what differs per game is in check-godot.json next to this file, so a newer copy can replace it.
 *
 *   node check-godot.cjs import                import the project, build the class cache
 *   node check-godot.cjs test [args...]        the test runner; extra args go to it as they are
 *   node check-godot.cjs boot                  start each listed scene headless, wait for its marker
 *   node check-godot.cjs visual [scenario...]  draws each scenario, saves pictures
 *
 * Godot exits 0 after script errors, without a scene and with zero tests, so every run is judged
 * on its output: no error line, the text that proves it got there, and a time limit.
 * On macOS `visual` draws without a window (Godot 4.5+), so it never takes the screen or the
 * keyboard; SHOW=1 opens one. GODOT names another executable. Exit 0 ok, 1 a check failed, 2 wrong use or config.
 */

const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const CONFIG = "check-godot.json";
const OUT = ".playtest";
// Not anchored: Godot writes an error right after a line the game left open with printraw.
const ERROR =
  /(?<!\w)(?:(?:USER )?(?:SCRIPT |SHADER )?ERROR:|Debugger Break, Reason:|Error: Can't run project)/;
const BANNER = /^Godot Engine v.*$/gm;

/**
 * How `visual` gets real drawing: --headless draws nothing. --embedded is the mode of the editor's
 * game tab: it draws, but has no window and no Dock icon. It is not in `godot --help` and crashes
 * without a debugger, hence -d.
 */
function screenArgs(version, platform = process.platform, show = process.env.SHOW) {
  const [, major, minor] = /^(\d+)\.(\d+)/m.exec(version) ?? [];
  const hidden = platform === "darwin" && !show && (major > 4 || (major === "4" && minor >= 5));
  return hidden ? ["--embedded", "-d"] : ["--windowed"];
}

/** Width and height from the head of a PNG, null when it is not one. */
function pngSize(file) {
  const head = fs.readFileSync(file).subarray(0, 24);
  if (head.length < 24 || head.toString("latin1", 1, 4) !== "PNG") return null;
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

class ConfigError extends Error {}

const strip = (text) =>
  text.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "").replace(/\r/g, "");

/** The reasons a run failed, empty when it is fine. `proof` is a regex the output must match. */
function judge({ status, timedOut, startError, output }, { proof, proofName }) {
  if (startError) return [`could not start Godot: ${startError}`];
  const reasons = [];
  if (timedOut) reasons.push(`killed after ${timedOut} s (endless loop?)`);
  else if (status !== 0) reasons.push(`Godot exited ${status}`);
  const text = strip(output);
  const errors = text.split("\n").filter((line) => ERROR.test(line));
  if (errors.length)
    reasons.push(`${errors.length} error line(s), first: ${errors[0].trim()}`);
  if (proof && !proof.test(text.replace(BANNER, ""))) reasons.push(`missing: ${proofName}`);
  return reasons;
}

function need(ok, message) {
  if (!ok) throw new ConfigError(`${CONFIG}: ${message}`);
}

const isText = (value) => typeof value === "string" && value.trim() !== "";
const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

function known(object, keys, where) {
  for (const key of Object.keys(object))
    need(keys.includes(key), `unknown key "${key}" in ${where}`);
}

function seconds(value, fallback, where) {
  if (value === undefined) return fallback;
  need(Number.isFinite(value) && value > 0, `${where} is not a number above 0`);
  return value;
}

/** Checks the config and fills the defaults. A typo must not switch a check off. */
function readConfig(raw) {
  need(isObject(raw), "not an object");
  known(raw, ["test", "boot", "visual"], "the file");
  const config = {};
  if (raw.test !== undefined) {
    const t = raw.test;
    need(isObject(t), "test is not an object");
    known(t, ["args", "passed", "timeout"], "test");
    need(
      Array.isArray(t.args) && t.args.length && t.args.every(isText),
      "test.args is not a list of words",
    );
    need(isText(t.passed), "test.passed is missing");
    let passed;
    try {
      passed = new RegExp(t.passed, "m");
    } catch (error) {
      need(false, `test.passed: ${error.message}`);
    }
    need(
      !["", "0 passed, 0 failed", "Tests 0", "Passing Tests 0"].some((none) =>
        passed.test(none),
      ),
      "test.passed also matches a run without tests",
    );
    config.test = {
      args: t.args,
      passed,
      timeout: seconds(t.timeout, 300, "test.timeout"),
    };
  }
  if (raw.boot !== undefined) {
    need(
      Array.isArray(raw.boot) && raw.boot.length,
      "boot is not a list of scenes",
    );
    config.boot = raw.boot.map((b, i) => {
      need(isObject(b), `boot[${i}] is not an object`);
      known(b, ["ready", "scene", "frames", "timeout"], `boot[${i}]`);
      need(isText(b.ready), `boot[${i}].ready is missing`);
      need(
        b.scene === undefined || isText(b.scene),
        `boot[${i}].scene is not a path`,
      );
      const frames = b.frames === undefined ? 30 : b.frames;
      need(
        Number.isInteger(frames) && frames > 0,
        `boot[${i}].frames is not a whole number above 0`,
      );
      return {
        ready: b.ready,
        scene: b.scene,
        frames,
        timeout: seconds(b.timeout, 60, `boot[${i}].timeout`),
      };
    });
  }
  if (raw.visual !== undefined) {
    const v = raw.visual;
    need(isObject(v), "visual is not an object");
    known(v, ["script", "resolution", "timeout"], "visual");
    need(isText(v.script), "visual.script is missing");
    const resolution = v.resolution === undefined ? "1280x720" : v.resolution;
    need(
      /^[1-9]\d*x[1-9]\d*$/.test(resolution),
      "visual.resolution is not like 1280x720",
    );
    config.visual = {
      script: v.script,
      resolution,
      timeout: seconds(v.timeout, 60, "visual.timeout"),
    };
  }
  return config;
}

/** The folder with project.godot, from this file upwards. */
function findProject(from) {
  for (let dir = from; ; dir = path.dirname(dir)) {
    if (fs.existsSync(path.join(dir, "project.godot"))) return dir;
    if (dir === path.dirname(dir))
      throw new ConfigError(`no project.godot in or above ${from}`);
  }
}

/** Runs Godot with its output in a file: a killed run keeps what it printed. */
function run(project, args, limit, logFile, env = {}) {
  const temp = logFile ? null : fs.mkdtempSync(path.join(os.tmpdir(), "check-godot-"));
  const file = logFile || path.join(temp, "log");
  const fd = fs.openSync(file, "w");
  try {
    // No stdin: after a script error Godot's debugger would wait for a command.
    const result = spawnSync(
      process.env.GODOT || "godot",
      ["--path", project, ...args],
      {
        cwd: project,
        env: { ...process.env, ...env },
        stdio: ["ignore", fd, fd],
        timeout: Math.ceil(limit * 1000),
        killSignal: "SIGKILL",
      },
    );
    const timedOut = result.error?.code === "ETIMEDOUT" ? limit : 0;
    return {
      status: result.status ?? `on signal ${result.signal}`,
      timedOut,
      startError: result.error && !timedOut ? result.error.message : "",
      output: fs.readFileSync(file, "utf8"),
    };
  } finally {
    fs.closeSync(fd);
    if (temp) fs.rmSync(temp, { recursive: true, force: true });
  }
}

/** Judges a run and prints why it failed. Returns whether it is fine. */
function report(name, result, want = {}, show = false) {
  const reasons = judge(result, want);
  if ((show || reasons.length) && result.output)
    process.stdout.write(result.output.replace(/\n?$/, "\n"));
  for (const reason of reasons) console.log(`${name}: FAIL, ${reason}`);
  return reasons.length === 0;
}

const literal = (text) =>
  new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

function importProject(project) {
  return report("import", run(project, ["--headless", "--import"], 300));
}

function test(project, config, args) {
  const result = run(
    project,
    ["--headless", ...config.args, ...args],
    config.timeout,
  );
  return report(
    "test",
    result,
    { proof: config.passed, proofName: "a passed test" },
    true,
  );
}

function boot(project, scenes) {
  let ok = true;
  for (const { ready, scene, frames, timeout } of scenes) {
    const args = ["--headless", "--quit-after", String(frames)];
    if (scene) args.push(scene);
    const want = { proof: literal(ready), proofName: `'${ready}'` };
    const fine = report("boot", run(project, args, timeout), want);
    if (fine) console.log(`boot: '${ready}' seen`);
    ok = fine && ok;
  }
  return ok;
}

function visual(project, config, names, version) {
  const { script, resolution, timeout } = config;
  const list = run(
    project,
    ["--headless", "-s", script, "--", "--list"],
    timeout,
  );
  if (!report("visual", list)) return false;
  const all = strip(list.output)
    .split("\n")
    .filter((line) => /^[A-Za-z0-9_-]+$/.test(line));
  if (!all.length) {
    console.log("visual: FAIL, the script lists no scenarios");
    return false;
  }
  const unknown = names.filter((name) => !all.includes(name));
  if (unknown.length)
    throw new ConfigError(`no scenario ${unknown.join(", ")}; there is: ${all.join(", ")}`);
  const out = path.join(project, OUT);
  fs.mkdirSync(out, { recursive: true });
  // Keeps Godot from importing the pictures as assets of the game.
  fs.writeFileSync(path.join(out, ".gdignore"), "");
  let ok = true;
  const chosen = names.length ? names : all;
  for (const name of chosen) {
    const files = ["png", "txt"].map((ext) => path.join(out, `${name}.${ext}`));
    for (const file of files) fs.rmSync(file, { force: true });
    const args = [...screenArgs(version), "--resolution", resolution, "-s", script];
    const log = path.join(out, `${name}.log`);
    let fine = report(
      `visual ${name}`,
      run(project, [...args, "--", name], timeout, log, { CHECK_SIZE: resolution }),
    );
    for (const file of files)
      if (!fs.existsSync(file) || !fs.statSync(file).size) {
        console.log(`visual ${name}: FAIL, no ${path.basename(file)}`);
        fine = false;
      }
    const size = fine && pngSize(files[0]);
    // Without a size from the window Godot falls back to 64 pixels.
    if (fine && (!size || size.width <= 64 || size.height <= 64)) {
      const what = size ? `is only ${size.width}x${size.height}` : "is no PNG";
      console.log(`visual ${name}: FAIL, the picture ${what} (CHECK_SIZE not used by ${script}?)`);
      fine = false;
    }
    if (fine) console.log(`visual: ${OUT}/${name}.png`);
    ok = fine && ok;
  }
  if (ok)
    console.log(
      `visual: ${chosen.length} captured; look at each picture next to its .txt`,
    );
  return ok;
}

function main([command, ...args]) {
  const commands = ["import", "test", "boot", "visual"];
  if (!commands.includes(command))
    throw new ConfigError(`use one of: ${commands.join(", ")}`);
  if (args.length && (command === "import" || command === "boot"))
    throw new ConfigError(`${command} takes no arguments`);
  const project = findProject(__dirname);
  const version = run(project, ["--version"], 60);
  if (version.startError || !/^4\./m.test(strip(version.output))) {
    const what = version.startError || version.output.trim() || "no version";
    console.log(`${command}: FAIL, GODOT or \`godot\` is not Godot 4: ${what}`);
    return false;
  }
  if (command !== "import") {
    const file = path.join(__dirname, CONFIG);
    if (!fs.existsSync(file)) throw new ConfigError(`${file} is missing`);
    let raw;
    try {
      raw = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch (error) {
      throw new ConfigError(`${CONFIG}: ${error.message}`);
    }
    const config = readConfig(raw)[command];
    need(config, `has no "${command}"`);
    // Always import first: with an old class cache a runner can find zero tests.
    if (!importProject(project)) return false;
    const check = { test, boot, visual }[command];
    if (!check(project, config, args, strip(version.output))) return false;
  } else if (!importProject(project)) return false;
  console.log(`${command}: ok`);
  return true;
}

if (require.main === module) {
  try {
    process.exitCode = main(process.argv.slice(2)) ? 0 : 1;
  } catch (error) {
    if (!(error instanceof ConfigError)) throw error;
    console.error(`check-godot: ${error.message}`);
    process.exitCode = 2;
  }
}

module.exports = { judge, readConfig, screenArgs, findProject, ConfigError };
