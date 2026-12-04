#!/usr/bin/env node
/**
 * Runs craft-check.js in a real browser on two inline pages: one that breaks every measured
 * default and one that keeps them. Skips (exit 0) when no Playwright with a browser is found
 * (local, or global via `npm root -g`). Run: node skills/design-page/scripts/craft-check.test.cjs
 */

const { execSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const assert = require("assert");

const script = fs.readFileSync(path.join(__dirname, "craft-check.js"), "utf8");

const findPlaywright = () => {
  const roots = [process.cwd(), __dirname];
  try {
    roots.push(
      execSync("npm root -g", {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim(),
    );
  } catch {}
  for (const root of roots) {
    for (const name of ["playwright", "playwright-core"]) {
      try {
        return require(require.resolve(name, { paths: [root] }));
      } catch {}
    }
  }
  return null;
};

const lorem =
  "Lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor. ".repeat(
    8,
  );
const page = (body, css = "") =>
  `<!doctype html><html><head><style>*{box-sizing:border-box}body{margin:0;font:16px/1.5 Arial,sans-serif}
  main{padding:0 40px}h1,h2,h3,p{margin:0}${css}</style></head><body>${body}</body></html>`;

const bad = page(
  `<header><a href="/">Home</a></header><main>
  <h1 style="font-size:24px">Small title</h1>
  <a href="/x" style="display:block;margin-top:2000px">Start</a>
  <p class="c">${lorem}</p>
  <p class="wide">${lorem}</p>
  <p style="margin-bottom:8px">Before the heading.</p>
  <h2 style="font-size:18px;margin-bottom:60px">Far from its text</h2>
  <p>Its text.</p>
  <h4>Skipped a level</h4>
  <div class="grid"><div><h3>A</h3><p>One</p></div><div><h3>B</h3><p>Two</p></div><div><h3>C</h3><p>Three</p></div></div>
  <div class="grid"><div><h3>D</h3><p>One</p></div><div><h3>E</h3><p>Two</p></div><div><h3>F</h3><p>Three</p></div></div>
  <div style="width:3000px;height:10px"></div></main>`,
  `.c{text-align:center;max-width:400px}.grid{display:grid;grid-template-columns:repeat(3,200px);gap:16px}
  .grid>div{height:120px}`,
);

const good = page(
  `<header><a href="/">Home</a></header><main>
  <h1 style="font-size:16px;display:flex;flex-direction:column"><span style="font-size:48px">A real title</span><span>in spans</span></h1>
  <p class="lead" style="text-align:center">Two short lines of centred text.</p>
  <a href="/x">Start</a>
  <p class="m" style="margin-bottom:64px">${lorem}</p>
  <h2 style="font-size:28px;margin-bottom:12px">Close to its text</h2>
  <p class="m">${lorem}</p>
  <h3 style="margin:48px 0 12px">Next level</h3>
  <div class="grid"><div><h3>A</h3><p>One</p></div><div><h3>B</h3><p>Two</p></div><div><h3>C</h3><p>Three</p></div></div>
  </main>`,
  `.m{max-width:65ch}.grid{display:grid;grid-template-columns:repeat(3,200px);gap:16px}.grid>div{height:120px}`,
);

// Review cases: a heading built from spans, columns of unequal height, screen-reader text,
// a paragraph whose text sits in a child, and a pinned action on a scrolled page.
const edge = page(
  `<header><a href="/">Home</a></header><main>
  <a href="/back" style="display:block">Back</a><h1 style="font-size:48px">Edge cases</h1>
  <ul><li><button style="display:block;width:100%;text-align:left">A row that is a button</button></li></ul>
  <a href="/x" style="position:fixed;top:8px;right:8px">Pinned</a>
  <p class="sr">${"Hidden text here. ".repeat(20)}</p><h2 class="sr" style="font-size:16px">Hidden heading</h2>
  <div style="display:flex;gap:40px;margin-bottom:8px">
    <p class="m" style="width:300px">${lorem}</p>
    <p class="m" style="width:300px">Short column.</p>
  </div>
  <h2 style="font-size:28px;margin-bottom:60px"><span>Built from</span> <span>spans</span></h2>
  <p class="c"><span>${lorem}</span></p>
  <div style="height:3000px"></div></main>`,
  `.m{max-width:65ch}.c{text-align:center;max-width:400px}
  .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0,0,0,0);text-align:center}`,
);

// Touch targets: two icon links side by side fail; a lone small link, a link in a sentence
// and a labelled checkbox pass; a low button is only listed.
const touch = page(
  `<main><h1 style="font-size:48px">Touch</h1>
  <p>Read the <a href="/t">terms</a> first.</p>
  <div><a href="/a" class="i">M</a><a href="/b" class="i">P</a></div>
  <a href="/c" class="i" style="margin:40px">A</a>
  <label><input type="checkbox"> Agree</label>
  <button style="display:block;height:32px;margin:40px 0">Low</button>
  <button style="display:block;height:48px">Send</button></main>`,
  `.i{display:inline-block;width:16px;height:16px;overflow:hidden;font-size:10px;line-height:16px}`,
);

(async () => {
  const pw = findPlaywright();
  let browser;
  try {
    browser = await pw.chromium.launch();
  } catch (e) {
    console.log(
      `no Playwright browser: skipped (${pw ? String(e.message).split("\n")[0] : "playwright not found"})`,
    );
    process.exit(0);
  }
  let failed = 0;
  const check = (name, fn) => {
    try {
      fn();
    } catch (e) {
      failed++;
      console.error(`FAIL ${name}: ${e.message}`);
    }
  };
  const run = async (html, width, scrollTo = 0) => {
    const p = await browser.newPage({ viewport: { width, height: 800 } });
    await p.setContent(html);
    await p.evaluate((y) => window.scrollTo(0, y), scrollTo);
    const out = await p.evaluate(script);
    await p.close();
    return out;
  };

  const b = await run(bad, 1280);
  check("bad: overflow", () => assert.strictEqual(b.horizontalOverflow, true));
  check("bad: centred block", () =>
    assert.strictEqual(b.centredOver3Lines.length, 1),
  );
  check("bad: wide line", () =>
    assert.ok(b.linesOver75ch.some((x) => x.ch > 100)),
  );
  check("bad: h1 ratio", () =>
    assert.ok(b.headingsTooSmall.some((x) => x.el.startsWith("h1"))),
  );
  check("bad: h2 ratio", () =>
    assert.ok(b.headingsTooSmall.some((x) => x.el.startsWith("h2"))),
  );
  check("bad: skipped level", () =>
    assert.deepStrictEqual(
      b.skippedLevels.map((x) => x.from + ">" + x.to),
      ["h2>h4"],
    ),
  );
  check("bad: rhythm", () =>
    assert.ok(
      b.headingsCloserToPrevious.some((x) => x.el.includes("Far from")),
    ),
  );
  check("bad: card grids", () =>
    assert.strictEqual(b.equalCardGrids.length, 2),
  );
  check("bad: no action in first viewport", () =>
    assert.deepStrictEqual(b.actionsInFirstViewport, []),
  );
  check("bad: one finding per broken rule", () =>
    assert.strictEqual(b.findings.length, 8, b.findings.join(" | ")),
  );

  const g = await run(good, 1280);
  check("good: no findings", () => assert.deepStrictEqual(g.findings, []));
  check("good: one card grid", () =>
    assert.strictEqual(g.equalCardGrids.length, 1),
  );
  check("good: action in first viewport", () =>
    assert.deepStrictEqual(g.actionsInFirstViewport, ["Start"]),
  );

  const phone = await run(bad, 390);
  check("390: wide-only rules are not findings", () =>
    assert.ok(
      !phone.findings.some((f) => /card|font-size/.test(f)),
      phone.findings.join(" | "),
    ),
  );
  check("390: centred block still found", () =>
    assert.strictEqual(phone.centredOver3Lines.length, 1),
  );

  const e = await run(edge, 1280, 2000);
  check("edge: span heading measured against the taller column", () =>
    assert.deepStrictEqual(
      e.headingsCloserToPrevious.map((x) => [x.el, x.above, x.below]),
      [['h2 "Built from spans"', 8, 60]],
    ),
  );
  check("edge: a button row is not a long line, an h1 has no gap rule", () => {
    assert.deepStrictEqual(e.linesOver75ch, []);
    assert.ok(!e.headingsCloserToPrevious.some((x) => x.el.startsWith("h1")));
  });
  check("edge: sr-only text is not measured", () => {
    assert.strictEqual(e.headingsTooSmall.length, 0);
    assert.ok(!/Hidden (heading|text)/.test(JSON.stringify(e)));
  });
  check("edge: text in a child still counts as a block", () =>
    assert.deepStrictEqual(
      e.centredOver3Lines.map((x) => x.el.slice(0, 8)),
      ['p "Lorem'],
    ),
  );
  check("edge: pinned action counts on a scrolled page", () =>
    assert.ok(e.actionsInFirstViewport.includes("Pinned")),
  );

  const t = await run(touch, 390);
  check("touch: adjacent small controls are found, exempt ones are not", () =>
    assert.deepStrictEqual(
      t.smallTargets.map((x) => [x.el, x.width, x.height]),
      [
        ['a "M"', 16, 16],
        ['a "P"', 16, 16],
      ],
    ),
  );
  check("touch: a low button is listed, not a finding", () =>
    assert.deepStrictEqual(
      t.buttonsUnder44.map((x) => [x.el, x.height]),
      [['button "Low"', 32]],
    ),
  );
  check("touch: one finding below 1024", () =>
    assert.deepStrictEqual(t.findings, [
      '2 × control under 24px with another control within reach: a "M"',
    ]),
  );
  const tw = await run(touch, 1280);
  check("touch: measured but no finding from 1024", () => {
    assert.strictEqual(tw.smallTargets.length, 2);
    assert.deepStrictEqual(tw.findings, []);
  });

  await browser.close();
  if (failed) process.exit(1);
  console.log("all 24 passed");
})();
