#!/usr/bin/env node
/**
 * Tests for gpu-cost.js without a GPU or a browser: the experiment file, the order of the arms and
 * the verdicts on made-up samples. Run: node skills/perf/scripts/gpu-cost.test.cjs
 */

const assert = require("assert");
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const {
  readExperiment,
  withControl,
  orderOf,
  score,
  table,
  diffImages,
  oddOneOut,
} = require("./gpu-cost.js");

// --- experiment file
const url = "http://localhost:3000";
const exp = readExperiment({
  arms: { old: { url } },
  formats: ["phone", [800, 600, 1]],
});
assert.deepEqual(exp.phases, ["rest"]);
assert.deepEqual(exp.pages, { home: { path: "/" } });
assert.equal(exp.formats[1].name, "800x600x1");
for (const [broken, why] of [
  [[], /not an object/],
  [{}, /no arms/],
  [{ arms: { old: { url: "file:///etc/passwd" } } }, /no http/],
  [{ arms: { "old(again)": { url } } }, /own control/],
  [{ arms: { old: { url } }, pages: { home: { path: "nl" } } }, /no path/],
  [{ arms: { old: { url } }, formats: ["8k"] }, /unknown format/],
  [{ arms: { old: { url } }, phases: ["idle"] }, /phases are/],
  [{ arms: { old: { url } }, rounds: 0 }, /rounds/],
  [{ arms: { old: { url } }, formats: [] }, /formats/],
  [{ arms: { old: { url } }, formats: [["800", 600, 1]] }, /unknown format/],
  [
    { arms: { old: { url } }, formats: [[800, 600, 1, "false"]] },
    /unknown format/,
  ],
  [{ arms: { old: { url } }, formats: "5k" }, /formats/],
  [{ arms: { old: { url } }, formats: ["5k", "5k"] }, /twice/],
  [{ arms: { old: { url } }, phases: "rest" }, /phases/],
  [{ arms: { old: { url } }, moments: ["x"] }, /moments/],
  [{ arms: { old: { url } }, seconds: "5" }, /seconds/],
])
  assert.throws(() => readExperiment(broken), why);

// a touch format is not the same format without touch
assert.deepEqual(
  readExperiment({
    arms: { old: { url } },
    formats: [
      [800, 600, 1, true],
      [800, 600, 1, false],
    ],
  }).formats.map((f) => f.name),
  ["800x600x1-touch", "800x600x1"],
);

// --- order: the control is added, and six rounds of three arms are all six orders
const names = withControl(["old", "new"]);
assert.deepEqual(names, ["old", "old(again)", "new"]);
assert.equal(
  new Set([0, 1, 2, 3, 4, 5].map((r) => orderOf(names, r).join())).size,
  6,
);
for (let r = 0; r < 8; r++)
  assert.deepEqual([...orderOf(["a", "b", "c", "d"], r)].sort(), [
    "a",
    "b",
    "c",
    "d",
  ]);

// --- verdicts
const rows = (series, phase = "rest", extra = {}) =>
  Object.entries(series).flatMap(([arm, list]) =>
    list.map((v, i) => ({
      round: i + 1,
      page: "home",
      format: "5k",
      arm,
      cost: { [phase]: v },
      ...extra[arm],
    })),
  );
const verdict = (series, extra) =>
  score(rows(series, "rest", extra), names).find((l) => l.arm === "new");
const A = [100, 104, 98, 101, 99, 103];
const A2 = [102, 99, 101, 97, 103, 100];

const lighter = verdict({
  old: A,
  "old(again)": A2,
  new: [60, 62, 61, 59, 64, 60],
});
assert.equal(lighter.verdict, "lighter");
assert.equal(lighter.lower, 6);
assert.ok(lighter.change < -35 && lighter.change > -45);
assert.equal(
  verdict({ old: A, "old(again)": A2, new: [140, 141, 139, 150, 142, 138] })
    .verdict,
  "heavier",
);

// lower on average, but not below both runs of the first arm often enough
assert.equal(
  verdict({ old: A, "old(again)": A2, new: [90, 105, 90, 104, 90, 105] })
    .verdict,
  "no difference shown",
);
// always lower, but by less than the first arm differs from itself
assert.equal(
  verdict({
    old: [100, 140, 100, 140, 100, 140],
    "old(again)": [140, 100, 140, 100, 140, 100],
    new: [95, 95, 95, 95, 95, 95],
  }).verdict,
  "no difference shown",
);
// nothing to measure: no percentage, unless the arm adds work
const idle = [0, 0, 0, 0, 0, 0];
assert.equal(
  verdict({ old: idle, "old(again)": idle, new: idle }).verdict,
  "not measurable",
);
assert.equal(
  verdict({ old: idle, "old(again)": idle, new: idle }).change,
  undefined,
);
assert.equal(
  verdict({ old: idle, "old(again)": idle, new: [9, 9, 9, 8, 9, 9] }).verdict,
  "heavier",
);
// too little proof
assert.equal(
  verdict({
    old: A.slice(0, 3),
    "old(again)": A2.slice(0, 3),
    new: [60, 61, 60],
  }).verdict,
  "too few rounds",
);
assert.equal(
  verdict({ old: A, "old(again)": A2, new: [60, null, 61, 59, 64, 60] })
    .verdict,
  "too few rounds",
);
assert.equal(
  verdict({
    old: A,
    "old(again)": A2,
    new: [null, null, null, null, null, null],
  }).verdict,
  "no samples",
);
// lighter because the site lowered its own quality is no gain
assert.match(
  verdict(
    { old: A, "old(again)": A2, new: [60, 62, 61, 59, 64, 60] },
    {
      old: { probe: { rest: ["high"] } },
      "old(again)": { probe: { rest: ["high"] } },
      new: { probe: { rest: ["low"] } },
    },
  ).verdict,
  /^unfair: probe high and low/,
);
// one slow round of the first arm does not make the low step fair for the other rounds
const dropped = rows({
  old: A,
  "old(again)": A2,
  new: [60, 62, 61, 59, 64, 60],
});
for (const row of dropped)
  row.probe = {
    rest: [
      row.arm === "new" || (row.arm === "old" && row.round === 6)
        ? "low"
        : "high",
    ],
  };
assert.match(
  score(dropped, names).find((l) => l.arm === "new").verdict,
  /^unfair/,
);
// a step that came back after the phase still counts
const briefly = rows({
  old: A,
  "old(again)": A2,
  new: [60, 62, 61, 59, 64, 60],
});
for (const row of briefly)
  row.probe = { rest: row.arm === "new" ? ["high", "low"] : ["high"] };
assert.match(
  score(briefly, names).find((l) => l.arm === "new").verdict,
  /^unfair/,
);

// judged per phase: a drop on hover leaves the verdict at rest alone
const later = rows({
  old: A,
  "old(again)": A2,
  new: [60, 62, 61, 59, 64, 60],
}).map((r) => ({
  ...r,
  cost: { rest: r.cost.rest, hover: r.cost.rest },
  probe: {
    rest: ["high", "high"],
    hover: ["high", r.arm === "new" ? "low" : "high"],
  },
}));
assert.deepEqual(
  score(later, names)
    .filter((l) => l.arm === "new")
    .map((l) => l.verdict),
  ["lighter", "unfair: probe high and low"],
);

// as large as the noise is not larger than the noise, in both directions
const six = (v) => [v, v, v, v, v, v];
assert.equal(
  verdict({ old: six(99), "old(again)": six(101), new: six(98) }).verdict,
  "no difference shown",
);
assert.equal(
  verdict({ old: six(95), "old(again)": six(105), new: six(110) }).verdict,
  "no difference shown",
);

// half of the rounds lost: the other half is no proof, and a lost phase stays visible
const twelve = (v, lost) =>
  Array.from({ length: 12 }, (_, i) => (i < lost ? null : v + (i % 3)));
assert.equal(
  verdict({
    old: twelve(100, 6),
    "old(again)": twelve(101, 0),
    new: twelve(60, 0),
  }).verdict,
  "6 samples missing",
);
const lost = score(
  rows({ old: six(100), "old(again)": six(101), new: six(60) }).map((r) => ({
    ...r,
    cost: { rest: r.cost.rest, scroll: r.arm === "old(again)" ? null : 50 },
  })),
  names,
).filter((l) => l.phase === "scroll");
assert.deepEqual(
  lost.map((l) => l.verdict),
  ["no samples", "no samples"],
);

// added work above the floor does not hide behind lost samples or a first arm at zero
assert.equal(
  verdict({
    old: twelve(0, 12).map(() => 0),
    "old(again)": twelve(0, 12).map(() => 0),
    new: twelve(9, 6),
  }).verdict,
  "6 samples missing",
);
assert.equal(
  verdict({ old: idle, "old(again)": idle, new: [9, 9, 9, 9, 0, 0] }).verdict,
  "no difference shown",
);

// a gain at rest does not hide a loss elsewhere
const both = score(
  [
    ...rows({ old: A, "old(again)": A2, new: [60, 62, 61, 59, 64, 60] }),
    ...rows(
      { old: A, "old(again)": A2, new: [140, 141, 139, 150, 142, 138] },
      "scroll",
    ).map((r) => ({
      ...r,
      page: "detail",
    })),
  ],
  names,
);
assert.deepEqual(
  both.filter((l) => l.arm === "new").map((l) => l.verdict),
  ["lighter", "heavier"],
);
assert.match(
  table(both),
  /home +5k +rest +new +60\.5 +-\d+% +6\/6 +0\/6 +lighter/,
);

// --- screenshots: the take without a counterpart in the other arm
const d = (max, share) => ({ max, share, box: "-" });
const [near, far] = [d(0, 0), d(128, 1.6)];
// both arms know both states
assert.equal(
  oddOneOut([
    [near, far],
    [far, near],
  ]).max,
  0,
);
// the first arm has a state the other never shows
assert.deepEqual(
  oddOneOut([
    [near, near],
    [far, far],
  ]),
  { ...far, take: "first arm, take 2" },
);
// the other arm shows something the first never did
assert.deepEqual(
  oddOneOut([
    [near, far],
    [near, far],
  ]),
  { ...far, take: "take 2" },
);
// against itself a take is not its own counterpart
assert.equal(
  oddOneOut(
    [
      [null, near, far],
      [near, null, far],
      [far, far, null],
    ],
    true,
  ).max,
  128,
);

// --- exit codes
const run = (...args) => {
  try {
    execFileSync(
      process.execPath,
      [path.join(__dirname, "gpu-cost.js"), ...args],
      { stdio: "pipe" },
    );
    return 0;
  } catch (e) {
    return e.status;
  }
};
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gpu-cost-"));
const broken = path.join(dir, "broken.json");
fs.writeFileSync(broken, "{");
assert.equal(run(), 2);
assert.equal(run("measure"), 2);
assert.equal(run("measure", path.join(dir, "missing.json")), 2);
assert.equal(run("measure", broken), 2);
if (process.platform !== "darwin") assert.equal(run("check"), 3);
fs.rmSync(dir, { recursive: true });

// --- pixels: the function runs in a browser, so its two image calls are stood in for
const image = (pixels) => ({
  width: 2,
  height: 2,
  data: Uint8ClampedArray.from(pixels.flatMap((v) => [v, v, v, 255])),
});
const images = {
  A: image([10, 10, 10, 10]),
  B: image([10, 10, 10, 12]),
  C: image([10, 10, 10, 60]),
};
globalThis.createImageBitmap = async (blob) => images[await blob.text()];
globalThis.OffscreenCanvas = class {
  getContext() {
    let drawn;
    return { drawImage: (b) => (drawn = b), getImageData: () => drawn };
  }
};
(async () => {
  const diff = (x, y) => diffImages([btoa(x), btoa(y)]);
  assert.deepEqual(await diff("A", "A"), { max: 0, share: 0, box: "-" });
  assert.deepEqual(await diff("A", "B"), { max: 2, share: 0, box: "-" });
  assert.deepEqual(await diff("A", "C"), {
    max: 50,
    share: 25,
    box: "1,1,1,1",
  });
  console.log("gpu-cost: all tests passed");
})();
