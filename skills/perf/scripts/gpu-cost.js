#!/usr/bin/env node
/**
 * What a page costs the graphics chip, in milliseconds of GPU work per second, and whether two
 * builds look the same. Usage:
 *   node gpu-cost.js check                     can this machine measure it?
 *   node gpu-cost.js measure <experiment.json> cost per arm, page, format and phase
 *   node gpu-cost.js compare <experiment.json> screenshots per arm, differences in pixels
 * Format of the experiment file: ../references/measurement.md. Results are written next to it.
 * Reads the GPU time of its own headless Chrome from `ioreg`, so a Mac with Apple Silicon only.
 * Exit: 0 done, 1 an arm is proven heavier than the first, 2 bad input, 3 cannot measure here.
 */

const { execFileSync, execSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const FORMATS = {
  phone: [390, 844, 3, true],
  tablet: [820, 1180, 2, true],
  laptop: [1440, 900, 2],
  fullhd: [1920, 1080, 1],
  ultrawide: [3440, 1440, 1],
  "5k": [2560, 1440, 2],
};
const PHASES = ["rest", "hover", "after", "scroll"];
const CONTROL = "(again)";
const MIN_ROUNDS = 6;
const FLOOR = 1; // GPU ms per second; below it a percentage says nothing

class Stop extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

// ---------- experiment ----------

function readExperiment(raw) {
  const bad = (m) => {
    throw new Stop(2, `experiment: ${m}`);
  };
  const isMap = (v) => v && typeof v === "object" && !Array.isArray(v);
  if (!isMap(raw)) bad("not an object");
  if (!isMap(raw.arms) || !Object.keys(raw.arms).length) bad("no arms");
  for (const [name, arm] of Object.entries(raw.arms)) {
    if (!/^https?:\/\//.test(arm?.url ?? ""))
      bad(`arm "${name}" has no http(s) url`);
    if (name.endsWith(CONTROL))
      bad(`arm "${name}": "${CONTROL}" is the script's own control`);
  }
  const pages = raw.pages ?? { home: { path: "/" } };
  if (!isMap(pages) || !Object.keys(pages).length) bad("no pages");
  for (const [name, p] of Object.entries(pages))
    if (!p?.path?.startsWith?.("/"))
      bad(`page "${name}" has no path starting with /`);
  const list = (key, fallback) => {
    const value = raw[key] ?? fallback;
    if (!Array.isArray(value) || !value.length) bad(`${key} is a list`);
    return value;
  };
  const number = (key, fallback, whole) => {
    const value = raw[key] ?? fallback;
    if (
      !(whole ? Number.isInteger(value) : Number.isFinite(value)) ||
      value <= 0
    )
      bad(`${key} is a ${whole ? "whole " : ""}number above 0`);
    return value;
  };
  const formats = list("formats", ["5k", "laptop"]).map((f) => {
    const size = Array.isArray(f) ? f : FORMATS[f];
    const valid =
      size?.length >= 3 &&
      size.slice(0, 3).every((n) => Number.isFinite(n) && n > 0) &&
      [undefined, true, false].includes(size[3]);
    if (!valid)
      bad(
        `unknown format ${JSON.stringify(f)} (${Object.keys(FORMATS).join(", ")} or [w, h, dpr, touch])`,
      );
    const name = Array.isArray(f)
      ? f.slice(0, 3).join("x") + (f[3] ? "-touch" : "")
      : f;
    return { name, size };
  });
  if (new Set(formats.map((f) => f.name)).size < formats.length)
    bad("formats holds the same one twice");
  const phases = list("phases", ["rest"]);
  if (phases.some((p) => !PHASES.includes(p)))
    bad(`phases are ${PHASES.join(", ")}`);
  const moments = list("moments", [1000, 20000]);
  if (moments.some((m) => !Number.isFinite(m))) bad("moments are milliseconds");
  return {
    arms: raw.arms,
    pages,
    formats,
    phases,
    moments,
    rounds: number("rounds", MIN_ROUNDS, true),
    takes: number("takes", 3, true),
    settle: number("settle", 2500),
    seconds: number("seconds", 5),
    probe: raw.probe,
  };
}

/** The first arm runs twice per round: the difference between the two is the noise. */
const withControl = (names) => [
  names[0],
  names[0] + CONTROL,
  ...names.slice(1),
];

/** Every second round is the mirror of the one before, so drift hits all arms alike. */
function orderOf(names, round) {
  const shift = Math.floor(round / 2) % names.length;
  const order = [...names.slice(shift), ...names.slice(0, shift)];
  return round % 2 ? order.reverse() : order;
}

// ---------- score ----------

const median = (list) => {
  const s = [...list].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * One line per page, format, phase and arm. An arm counts as lighter (or heavier) only when it
 * beats both runs of the first arm in 5 of 6 rounds and by more than those two differ. A lost
 * sample (null) counts as a round that proved nothing.
 */
function score(rows, names) {
  const [base, control, ...others] = names;
  const out = [];
  const groups = new Set(rows.map((r) => JSON.stringify([r.page, r.format])));
  for (const group of groups) {
    const [page, format] = JSON.parse(group);
    const mine = rows.filter((r) => r.page === page && r.format === format);
    const rounds = [...new Set(mine.map((r) => r.round))];
    const need = Math.ceil((rounds.length * 5) / 6);
    const row = (arm, round) =>
      mine.find((r) => r.arm === arm && r.round === round);
    const steps = (arms, round, phase) => [
      ...new Set(arms.flatMap((a) => row(a, round)?.probe?.[phase] ?? [])),
    ];
    for (const phase of PHASES) {
      if (!mine.some((r) => r.cost && phase in r.cost)) continue;
      const samples = (arms) =>
        rounds
          .map((round) => arms.map((arm) => row(arm, round)?.cost?.[phase]))
          .filter((values) => values.every(Number.isFinite));
      const pairs = samples([base, control]);
      const first = { page, format, phase, arm: base, rounds: rounds.length };
      out.push(first);
      if (pairs.length) {
        first.level = median(pairs.flat());
        first.noise =
          first.level < FLOOR
            ? null
            : median(
                pairs.map(([a, b]) => (200 * Math.abs(a - b)) / (a + b || 1)),
              );
      } else first.verdict = "no samples";
      for (const arm of others) {
        const line = { page, format, phase, arm, rounds: rounds.length };
        out.push(line);
        const trio = samples([base, control, arm]);
        if (!trio.length) {
          line.verdict = "no samples";
          continue;
        }
        line.level = median(trio.map((t) => t[2]));
        line.lower = trio.filter(([a, b, c]) => c < Math.min(a, b)).length;
        line.higher = trio.filter(([a, b, c]) => c > Math.max(a, b)).length;
        const idle = first.level < FLOOR;
        if (!idle)
          line.change = median(
            trio.map(([a, b, c]) => 100 * ((2 * c) / (a + b || 1) - 1)),
          );
        const beats = (change) => idle || change > first.noise + 1e-6;
        const mixed = rounds
          .map((round) => steps([base, control, arm], round, phase))
          .find((found) => found.length > 1);
        const missing = rounds.length - trio.length;
        if (mixed) line.verdict = `unfair: probe ${mixed.join(" and ")}`;
        else if (trio.length < MIN_ROUNDS) line.verdict = "too few rounds";
        else if (
          line.higher >= need &&
          line.level >= FLOOR &&
          beats(line.change)
        )
          line.verdict = "heavier";
        else if (idle && !missing && line.level < FLOOR)
          line.verdict = "not measurable";
        else if (!idle && line.lower >= need && beats(-line.change))
          line.verdict = "lighter";
        else if (missing) line.verdict = `${missing} samples missing`;
        else line.verdict = "no difference shown";
      }
    }
  }
  return out;
}

function table(lines) {
  const num = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) : "-");
  const head = [
    "page",
    "format",
    "phase",
    "arm",
    "ms/s",
    "change",
    "lower",
    "higher",
    "verdict",
  ];
  const body = lines.map((l) => [
    l.page,
    l.format,
    l.phase,
    l.arm,
    num(l.level),
    Number.isFinite(l.change)
      ? `${l.change > 0 ? "+" : ""}${num(l.change, 0)}%`
      : "-",
    l.lower === undefined ? "-" : `${l.lower}/${l.rounds}`,
    l.higher === undefined ? "-" : `${l.higher}/${l.rounds}`,
    l.verdict ??
      (l.noise === null
        ? "noise: not measurable"
        : `noise ${num(l.noise, 0)}%`),
  ]);
  const width = head.map((h, i) =>
    Math.max(h.length, ...body.map((r) => r[i].length)),
  );
  return [head, ...body]
    .map((r) =>
      r
        .map((c, i) => c.padEnd(width[i]))
        .join("  ")
        .trimEnd(),
    )
    .join("\n");
}

// ---------- browser ----------

function loadPlaywright() {
  const roots = [process.cwd()];
  try {
    roots.push(
      execSync("npm root -g", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim(),
    );
  } catch {}
  for (const root of roots)
    for (const name of ["playwright", "playwright-core", "@playwright/test"])
      try {
        return require(require.resolve(name, { paths: [root] }));
      } catch {}
  throw new Stop(
    3,
    "no Playwright in this project or installed globally (npm i -g playwright)",
  );
}

async function launch() {
  const { chromium } = loadPlaywright();
  const args =
    process.platform === "darwin"
      ? ["--enable-gpu", "--use-angle=metal"]
      : ["--enable-gpu"];
  try {
    return await chromium.launch({ channel: "chrome", headless: true, args });
  } catch (e) {
    throw new Stop(
      3,
      `Google Chrome does not start: ${e.message.split("\n")[0]}`,
    );
  }
}

/** GPU milliseconds used so far by the GPU process of the Chrome this script started. */
function gpuClock() {
  if (process.platform !== "darwin")
    throw new Stop(3, "GPU time is only readable on a Mac with Apple Silicon");
  const run = (cmd, args) =>
    execFileSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 26 });
  let pid;
  const findPid = () => {
    const rows = run("ps", ["-axo", "pid=,ppid=,command="])
      .split("\n")
      .map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/))
      .filter(Boolean);
    const mine = new Set([String(process.pid)]);
    for (let grew = true; grew;) {
      grew = false;
      for (const [, p, parent] of rows)
        if (mine.has(parent) && !mine.has(p)) {
          mine.add(p);
          grew = true;
        }
    }
    const hits = rows.filter(
      ([, p, , command]) =>
        mine.has(p) && command.includes("--type=gpu-process"),
    );
    if (hits.length !== 1)
      throw new Stop(3, `expected 1 GPU process, found ${hits.length}`);
    return hits[0][1];
  };
  return () => {
    pid ??= findPid();
    const mine = run("ioreg", ["-r", "-w", "0", "-c", "AGXDeviceUserClient"])
      .split("+-o ")
      .filter((block) => block.includes(`"pid ${pid},`));
    if (!mine.length)
      throw new Stop(
        3,
        "macOS reports no GPU time for Chrome (not Apple Silicon, or no GPU drawing)",
      );
    if (!mine.some((block) => block.includes('"accumulatedGPUTime"')))
      throw new Stop(
        3,
        "macOS lists Chrome's GPU process but not its GPU time",
      );
    let total = 0;
    for (const block of mine)
      for (const m of block.matchAll(/"accumulatedGPUTime"\s*=\s*(\d+)/g))
        total += Number(m[1]) / 1e6;
    return total;
  };
}

/** Runs in the page: what on screen can keep the GPU busy. Shows whether an arm really took hold. */
function effectsOnScreen() {
  const n = {
    "endless animations": 0,
    "backdrop-filter": 0,
    filter: 0,
    blend: 0,
    canvas: 0,
    video: 0,
  };
  n["endless animations"] = document
    .getAnimations()
    .filter(
      (a) =>
        a.playState === "running" &&
        a.effect?.getComputedTiming().iterations === Infinity,
    ).length;
  for (const el of document.querySelectorAll("body, body *")) {
    const r = el.getBoundingClientRect();
    if (
      !el.checkVisibility() ||
      r.bottom < 0 ||
      r.top > innerHeight ||
      r.right < 0 ||
      r.left > innerWidth
    )
      continue;
    if (el.tagName === "CANVAS") n.canvas++;
    if (el.tagName === "VIDEO" && !el.paused) n.video++;
    for (const pseudo of [undefined, "::before", "::after"]) {
      const s = getComputedStyle(el, pseudo);
      if (pseudo && (s.content === "none" || s.display === "none")) continue;
      if ((s.backdropFilter || "none") !== "none") n["backdrop-filter"]++;
      if (s.filter !== "none") n.filter++;
      if (s.mixBlendMode !== "normal") n.blend++;
    }
  }
  return Object.fromEntries(Object.entries(n).filter(([, v]) => v));
}

async function open(browser, exp, armName, page, { size }) {
  const arm =
    exp.arms[
      armName.endsWith(CONTROL) ? armName.slice(0, -CONTROL.length) : armName
    ];
  const [width, height, deviceScaleFactor, touch] = size;
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor,
    isMobile: !!touch,
    hasTouch: !!touch,
    bypassCSP: true,
  });
  const tab = await context.newPage();
  const errors = [];
  tab.on("pageerror", (e) => errors.push(e.message.split("\n")[0]));
  if (page.media) {
    const features = Object.entries(page.media).map(([name, value]) => ({
      name,
      value,
    }));
    await (
      await context.newCDPSession(tab)
    ).send("Emulation.setEmulatedMedia", { features });
  }
  if (arm.js) await tab.addInitScript(arm.js);
  const url = arm.url.replace(/\/$/, "") + page.path;
  const answer = await tab.goto(url, { waitUntil: "load" }).catch((e) => {
    throw new Stop(
      2,
      `${armName}: ${url} does not open: ${e.message.split("\n")[0]}`,
    );
  });
  if (!answer.ok())
    throw new Stop(2, `${armName}: ${url} answers ${answer.status()}`);
  for (const selector of [page.ready, page.at].filter(Boolean))
    await tab
      .waitForSelector(selector, { state: "attached", timeout: 15000 })
      .catch(() => {
        throw new Stop(2, `${armName}: ${selector} is not on ${url}`);
      });
  if (arm.css) await tab.addStyleTag({ content: arm.css });
  // twice: fonts and images that arrive late push the target away from the middle
  for (let turn = 0; turn < 2; turn++) {
    if (page.at)
      await tab.evaluate(
        (s) =>
          document
            .querySelector(s)
            .scrollIntoView({ behavior: "instant", block: "center" }),
        page.at,
      );
    await tab.waitForTimeout(exp.settle / 2);
  }
  return { context, tab, errors, width, height, touch };
}

async function measure(exp, file) {
  const names = withControl(Object.keys(exp.arms));
  const runs =
    exp.rounds *
    Object.keys(exp.pages).length *
    exp.formats.length *
    names.length;
  const clock = gpuClock();
  const browser = await launch();
  const out = file.replace(/(\.json)?$/, ".results.json");
  const rows = [];
  try {
    for (let round = 0; round < exp.rounds; round++)
      for (const [pageName, page] of Object.entries(exp.pages))
        for (const format of exp.formats)
          for (const arm of orderOf(names, round)) {
            const { context, tab, errors, width, height, touch } = await open(
              browser,
              exp,
              arm,
              page,
              format,
            );
            const cost = {};
            // at the start and the end of every phase: a site may lower its quality halfway
            const probe = {};
            const readProbe = async (phase) => {
              if (!exp.probe) return;
              const step =
                JSON.stringify(await tab.evaluate(exp.probe)) ?? "none";
              (probe[phase] ??= []).push(step);
            };
            const during = async (phase, act) => {
              await readProbe(phase);
              const gpu = clock();
              const t = performance.now();
              await act();
              const used = clock() - gpu;
              // a GPU client that closed in between takes its total along: no sample
              cost[phase] =
                used >= 0 ? (used / (performance.now() - t)) * 1000 : null;
              await readProbe(phase);
            };
            const still = () => tab.waitForTimeout(exp.seconds * 1000);
            const circle = async (steps) => {
              for (let i = 0; i < steps; i++) {
                const a = (i / steps) * Math.PI * 4;
                await tab.mouse.move(
                  width * (0.5 + Math.cos(a) * 0.3),
                  height * (0.5 + Math.sin(a) * 0.3),
                );
                await tab.waitForTimeout(12);
              }
            };
            const wants = (phase) => exp.phases.includes(phase);
            // before the phases: a site may switch effects off while it scrolls
            const effects = await tab.evaluate(effectsOnScreen);
            await tab.waitForTimeout(300);
            if (wants("rest")) await during("rest", still);
            if (!touch && (wants("hover") || wants("after"))) {
              await circle(60);
              if (wants("hover")) await during("hover", () => circle(250));
              if (wants("after")) {
                await tab.waitForTimeout(6000);
                await during("after", still);
              }
            }
            if (wants("scroll"))
              await during("scroll", async () => {
                for (let i = 0; i < 40; i++) {
                  const dy = i < 20 ? 120 : -120;
                  if (touch) await tab.evaluate((d) => scrollBy(0, d), dy);
                  else await tab.mouse.wheel(0, dy);
                  await tab.waitForTimeout(60);
                }
              });
            rows.push({
              round: round + 1,
              page: pageName,
              format: format.name,
              arm,
              cost,
              probe,
              effects,
              errors,
            });
            fs.writeFileSync(out, JSON.stringify({ names, rows }, null, 1));
            process.stderr.write(`\r${rows.length}/${runs} `);
            await context.close();
          }
  } finally {
    await browser.close();
    process.stderr.write("\n");
  }
  return report({ names, rows }, out);
}

function report({ names, rows }, out) {
  const lines = score(rows, names);
  console.log(table(lines));
  console.log("\non screen:");
  const seen = new Map();
  for (const r of rows) {
    if (r.arm.endsWith(CONTROL)) continue;
    const key = [r.page, r.format, r.arm].join("  ");
    const text = Object.entries(r.effects ?? {}).map(([k, v]) => `${k} ${v}`);
    if (!seen.has(key)) seen.set(key, new Set());
    seen.get(key).add(text.join(", ") || "nothing heavy");
  }
  // more than one text: not the same in every round
  for (const [key, texts] of seen)
    console.log(`${key}: ${[...texts].join(" | ")}`);
  const steps = rows.flatMap((r) => Object.values(r.probe ?? {}).flat());
  if (new Set(steps).size > 1) {
    console.log("\nprobe at the start > end of each phase, per round:");
    for (const r of rows)
      console.log(
        `${r.page}  ${r.format}  round ${r.round}  ${r.arm}: ${Object.entries(
          r.probe ?? {},
        )
          .map(([phase, steps]) => `${phase} ${steps.join(" > ")}`)
          .join(", ")}`,
      );
  }
  const errors = [
    ...new Set(
      rows.flatMap((r) =>
        (r.errors ?? []).map((e) => `${r.arm} ${r.page}: ${e}`),
      ),
    ),
  ];
  if (errors.length)
    console.log(`\npage errors:\n${errors.slice(0, 10).join("\n")}`);
  console.log(`\nsamples: ${out}`);
  return lines.some((l) => l.verdict === "heavier") ? 1 : 0;
}

/** Runs in an empty page: compares two PNGs, so no image library is needed. */
async function diffImages([a, b]) {
  const read = async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: "image/png" }),
    );
    const ctx = new OffscreenCanvas(bitmap.width, bitmap.height).getContext(
      "2d",
    );
    ctx.drawImage(bitmap, 0, 0);
    return ctx.getImageData(0, 0, bitmap.width, bitmap.height);
  };
  const [x, y] = [await read(a), await read(b)];
  if (x.width !== y.width || x.height !== y.height)
    return { max: 255, share: 100, box: "sizes differ" };
  let max = 0;
  let over = 0;
  const box = [Infinity, Infinity, -1, -1];
  for (let i = 0; i < x.data.length; i += 4) {
    let d = 0;
    for (let c = i; c < i + 3; c++)
      d = Math.max(d, Math.abs(x.data[c] - y.data[c]));
    if (d > max) max = d;
    if (d <= 4) continue;
    over++;
    const px = (i / 4) % x.width;
    const py = Math.floor(i / 4 / x.width);
    box[0] = Math.min(box[0], px);
    box[1] = Math.min(box[1], py);
    box[2] = Math.max(box[2], px);
    box[3] = Math.max(box[3], py);
  }
  return {
    max,
    share: (400 * over) / x.data.length,
    box: over ? box.join(",") : "-",
  };
}

const byDifference = (a, b) => a.share - b.share || a.max - b.max;

/**
 * diffs[i][j]: take i of the first arm against take j of the other. Returns the take that has the
 * worst best counterpart on the other side: a state only one of the two arms reaches.
 */
function oddOneOut(diffs, itself = false) {
  const closest = (list, take) => ({
    ...list.filter(Boolean).sort(byDifference)[0],
    take,
  });
  const found = diffs.map((list, i) =>
    closest(list, itself ? `take ${i + 1}` : `first arm, take ${i + 1}`),
  );
  if (!itself)
    for (const j of diffs[0].keys())
      found.push(
        closest(
          diffs.map((list) => list[j]),
          `take ${j + 1}`,
        ),
      );
  return found.sort(byDifference).pop();
}

/**
 * Every arm is photographed a few times, each on a fresh load: a page can settle in more than one
 * state. "closest" is the best matching pair, "odd one out" the take without a good counterpart.
 * The first arm is held against itself too.
 */
async function compare(exp, file) {
  const names = Object.keys(exp.arms);
  const dir = file.replace(/(\.json)?$/, ".shots");
  fs.mkdirSync(dir, { recursive: true });
  const browser = await launch();
  const rows = [
    [
      "page",
      "format",
      "moment",
      "arm",
      "closest: max/255",
      "pixels >4",
      "odd one out: max/255",
      "pixels >4",
      "which",
      "box x0,y0,x1,y1",
    ],
  ];
  const failures = new Set();
  try {
    const bench = await browser.newPage();
    for (const [pageName, page] of Object.entries(exp.pages))
      for (const format of exp.formats) {
        const shots = {};
        for (let take = 1; take <= exp.takes; take++)
          for (const arm of names) {
            const { context, tab, errors } = await open(
              browser,
              exp,
              arm,
              page,
              format,
            );
            for (const e of errors) failures.add(`${arm} ${pageName}: ${e}`);
            for (const moment of exp.moments) {
              // same moment in every endless animation; script-driven motion shows up as "odd one out"
              await tab.evaluate((t) => {
                for (const a of document.getAnimations()) {
                  if (a.timeline !== document.timeline) continue;
                  if (a.effect?.getComputedTiming().iterations !== Infinity)
                    continue;
                  a.pause();
                  a.currentTime = t;
                }
              }, moment);
              await tab.waitForTimeout(300);
              const name =
                `${pageName}-${format.name}-${moment}-${arm}-${take}`.replace(
                  /[^\w.-]+/g,
                  "_",
                );
              const shot = await tab.screenshot({
                path: path.join(dir, `${name}.png`),
              });
              ((shots[moment] ??= {})[arm] ??= []).push(
                shot.toString("base64"),
              );
            }
            await context.close();
          }
        for (const moment of exp.moments)
          for (const arm of names) {
            const [first, own] = [shots[moment][names[0]], shots[moment][arm]];
            const itself = arm === names[0];
            if (itself && own.length < 2) continue;
            const diffs = [];
            for (const [i, a] of first.entries()) {
              diffs.push([]);
              for (const [j, b] of own.entries())
                diffs[i].push(
                  itself && i === j
                    ? null
                    : a === b
                      ? { max: 0, share: 0, box: "-" }
                      : await bench.evaluate(diffImages, [a, b]),
                );
            }
            const closest = diffs.flat().filter(Boolean).sort(byDifference)[0];
            const odd = oddOneOut(diffs, itself);
            const cells = (d) => [`${d.max}`, `${d.share.toFixed(3)}%`];
            rows.push([
              pageName,
              format.name,
              `${moment}`,
              itself ? `${arm} (itself)` : arm,
              ...cells(closest),
              ...cells(odd),
              odd.max > 4 ? odd.take : "-",
              odd.box,
            ]);
          }
      }
  } finally {
    await browser.close();
  }
  const width = rows[0].map((_, i) =>
    Math.max(...rows.map((r) => r[i].length)),
  );
  console.log(
    rows
      .map((r) =>
        r
          .map((c, i) => c.padEnd(width[i]))
          .join("  ")
          .trimEnd(),
      )
      .join("\n"),
  );
  if (failures.size)
    console.log(`\npage errors:\n${[...failures].slice(0, 10).join("\n")}`);
  console.log(`\nscreenshots: ${dir}`);
  return 0;
}

async function check() {
  const clock = gpuClock();
  const browser = await launch();
  try {
    const tab = await browser.newPage();
    // a blur: moving or colouring a plain layer does not show up in the GPU time
    await tab.setContent(
      "<style>@keyframes a{to{filter:blur(40px)}}p{width:600px;height:400px;background:linear-gradient(red,blue);animation:a 1s infinite}</style><p>x",
    );
    await tab.waitForTimeout(500);
    const before = clock();
    await tab.waitForTimeout(1000);
    if (!(clock() > before))
      throw new Stop(3, "the GPU time of Chrome stands still while it draws");
  } finally {
    await browser.close();
  }
  console.log("ok: GPU time of Chrome is readable here");
  return 0;
}

async function main([command, file]) {
  if (command === "check") return check();
  if (!["measure", "compare"].includes(command) || !file)
    throw new Stop(
      2,
      "usage: gpu-cost.js check | measure <experiment.json> | compare <experiment.json>",
    );
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    throw new Stop(2, `${file}: ${e.message}`);
  }
  const exp = readExperiment(raw);
  return command === "measure" ? measure(exp, file) : compare(exp, file);
}

if (require.main === module)
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code;
    },
    (e) => {
      console.error(e instanceof Stop ? e.message : e);
      process.exitCode = e instanceof Stop ? e.code : 3;
    },
  );

module.exports = {
  readExperiment,
  withControl,
  orderOf,
  score,
  table,
  diffImages,
  oddOneOut,
  CONTROL,
};
