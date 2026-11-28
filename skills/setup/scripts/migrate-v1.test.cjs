#!/usr/bin/env node
/**
 * Tests for the read-only v1 migration report.
 * Usage: node skills/setup/scripts/migrate-v1.test.cjs
 */

const assert = require("assert");
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");

const SCRIPT = path.join(__dirname, "migrate-v1.js");

function report(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-migrate-v1-"));
  try {
    fs.mkdirSync(path.join(root, ".project"));
    for (const [name, content] of Object.entries(files)) {
      const file = path.join(root, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(
        file,
        typeof content === "string" ? content : JSON.stringify(content),
      );
    }
    return execFileSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

const section = (out, title) =>
  out.split(/^## /m).find((part) => part.startsWith(title)) || "";

test("cancelled items are not open backlog", () => {
  const out = report({
    ".project/backlog.json": {
      features: [
        { name: "keep-me", status: "TODO", description: "Open." },
        { name: "busy", status: "DOING", description: "Busy." },
        { name: "dropped", status: "CANCELLED", description: "No." },
        { name: "built", status: "DONE", description: "Yes." },
        { name: "live", status: "TODO", shipped: true, description: "Yes." },
      ],
    },
  });
  const backlog = section(out, "Backlog");
  assert.match(backlog, /^- keep-me ·/m);
  assert.match(backlog, /^- busy · .*was in progress/m);
  assert.doesNotMatch(backlog, /^- (dropped|built|live) ·/m);
  assert.match(backlog, /Cancelled in v1 \(not migrated\): dropped$/m);
});

test("set conventions are printed as written, inside a fence", () => {
  // Rewriting any of this took a Markdown parser, so nothing in the file may change.
  const text = [
    "  ~~~~sh",
    "  ## not a heading",
    "<!-- not a comment -->",
    "  ~~~~",
    "<!-- conventions-status: set -->",
    "# Project Conventions",
    "## Naming",
    "- Scripts are `<verb>.py`; wrap as `<!-- open",
    "    <!-- close -->`.",
  ].join("\n\n");
  const out = report({ ".project/conventions.md": `${text}\n\n` });
  // One tilde longer than the longest run in the file, so the file cannot close it.
  assert.ok(out.includes(`\n~~~~~markdown\n${text}\n~~~~~\n`), out);
});

test("conventions marked none or missing say so", () => {
  const none = report({
    ".project/conventions.md":
      "<!-- conventions-status: none -->\n\nGlobal rules apply.\n",
  });
  assert.match(section(none, "Conventions"), /^none$/m);
  assert.doesNotMatch(none, /Global rules apply/);
  assert.match(section(report({}), "Conventions"), /^none$/m);
});

test("quoting the none marker does not hide set conventions", () => {
  const out = report({
    ".project/conventions.md":
      "<!-- conventions-status: set -->\n\n- Never write `conventions-status: none` by hand.\n",
  });
  assert.match(section(out, "Conventions"), /- Never write/);
});

test("many learnings are capped: pitfalls first, then newest", () => {
  const learning = (type, i) => ({
    type,
    date: `2026-01-01T${String(i).padStart(4, "0")}`,
    summary: `${type} number ${i} ${"x".repeat(300)}`,
    paths: [`src/area${i % 7}/file.ts`],
  });
  const learnings = [];
  for (let i = 0; i < 200; i++) learnings.push(learning("observation", i));
  for (let i = 0; i < 100; i++) learnings.push(learning("pitfall", i));
  const out = report({ ".project/project-context.json": { learnings } });
  const lines = out.split("\n").filter((line) => /^- \[\w+\] /.test(line));
  assert.strictEqual(lines.length, 60);
  assert.ok(lines.every((line) => line.startsWith("- [pitfall] ")));
  assert.match(out, /pitfall number 99 /);
  assert.doesNotMatch(out, /pitfall number 39 /);
  assert.match(out, /240 omitted/);
  assert.ok(out.length < 25000, `report is ${out.length} characters`);
});

test("learnings about the v1 tooling itself are left out", () => {
  const out = report({
    ".project/project-context.json": {
      learnings: [
        { type: "pitfall", summary: "Tooling.", paths: [".project/a/b.json"] },
        { type: "pitfall", summary: "Dotted.", paths: ["./.project/c.json"] },
        { type: "pitfall", summary: "Product.", paths: ["src/a.ts"] },
      ],
    },
  });
  assert.match(out, /Product\./);
  assert.doesNotMatch(out, /Tooling\./);
  assert.doesNotMatch(out, /Dotted\./);
  assert.match(out, /2 about v1 tooling/);
});

function run(files, links = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-migrate-v1-"));
  try {
    fs.mkdirSync(path.join(root, ".project"));
    for (const [name, content] of Object.entries(files)) {
      const file = path.join(root, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(
        file,
        typeof content === "string" ? content : JSON.stringify(content),
      );
    }
    for (const [name, target] of Object.entries(links)) {
      try {
        fs.symlinkSync(target, path.join(root, name));
      } catch (err) {
        // Windows without Developer Mode cannot create links: nothing to test there.
        if (err.code === "EPERM") return null;
        throw err;
      }
    }
    const { spawnSync } = require("child_process");
    return spawnSync(process.execPath, [SCRIPT, root], { encoding: "utf8" });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test("an open item keeps its whole description, phase, dependencies and risk", () => {
  const out = report({
    ".project/backlog.json": {
      features: [
        {
          name: "prefill",
          status: "TODO",
          phase: "P3",
          description:
            "Een CTA vult stap 1 in via ?type=… (bijv. vanaf een dienst). Geen persoonsgegevens in de URL.",
          dependencies: ["funnel", "cta"],
          risk: 1,
        },
        { name: "long", status: "TODO", description: "x".repeat(3000) },
        { name: "free", status: "TODO", description: "Free.", risk: 0 },
        {
          name: "one",
          status: "TODO",
          description: "One.",
          dependencies: "funnel",
        },
        null,
      ],
    },
  });
  const backlog = section(out, "Backlog");
  assert.match(
    backlog,
    /vanaf een dienst\)\. Geen persoonsgegevens in de URL\./,
  );
  assert.match(
    backlog,
    /^- prefill · .* \(phase P3 · after funnel, cta · risk 1\)$/m,
  );
  assert.match(
    backlog,
    /^- long · x{2000}… \(cut: \.project\/backlog\.json\)$/m,
  );
  assert.match(backlog, /^- free · Free\. \(risk 0\)$/m);
  assert.match(backlog, /^- one · One\. \(after funnel\)$/m);
});

test("a file that cannot be parsed stops the report", () => {
  for (const name of ["backlog.json", "project-context.json"]) {
    const res = run({ [`.project/${name}`]: "{ broken" });
    assert.strictEqual(res.status, 2, res.stdout);
    assert.match(
      res.stderr,
      new RegExp(`\\.project/${name.replace(".", "\\.")}`),
    );
    assert.strictEqual(res.stdout, "");
  }
});

test("every link to CLAUDE.md is named, so none is left dangling", (t) => {
  const res = run(
    { "CLAUDE.md": "# Rules\n", "README.md": "x" },
    {
      "AGENTS.md": "CLAUDE.md",
      "CODEX.md": "CLAUDE.md",
      ".cursorrules": "./CLAUDE.md",
      "OTHER.md": "README.md",
    },
  );
  if (!res) return t.skip("no symlinks here");
  assert.strictEqual(res.status, 0, res.stderr);
  const claude = section(res.stdout, "CLAUDE.md");
  assert.match(claude, /^AGENTS\.md is a symlink → CLAUDE\.md/m);
  assert.match(claude, /^also links to it: \.cursorrules, CODEX\.md /m);
  assert.doesNotMatch(claude, /OTHER\.md/);
  assert.doesNotMatch(
    section(report({ "CLAUDE.md": "# R\n" }), "CLAUDE.md"),
    /links to it/,
  );
});

test("what the report does not read in .project/ is named", () => {
  const out = report({
    ".project/backlog.json": {
      features: [],
      notes: "Decided.",
      schemaVersion: 1,
    },
    ".project/project.json": { stack: "next" },
    ".project/previews/a.html": "<p>",
    ".project/project-context.json": {
      learnings: [],
      context: { routing: "x" },
      architecture: {},
    },
  });
  assert.match(
    section(out, "Not in this report"),
    /^\.project\/: previews\/, project\.json · backlog\.json: notes · project-context\.json: architecture, context$/m,
  );
  assert.doesNotMatch(report({}), /Not in this report/);
});

test("another shape than v1 wrote, or a broken link, stops the report too", (t) => {
  const shapes = {
    "backlog.json": ["null", "[]", '{"features":{"a":1}}'],
    "project-context.json": ['"text"', '{"learnings":"none"}'],
  };
  for (const [name, bodies] of Object.entries(shapes))
    for (const body of bodies) {
      const res = run({ [`.project/${name}`]: body });
      assert.strictEqual(res.status, 2, `${name} ${body}: ${res.stdout}`);
      assert.strictEqual(res.stdout, "");
    }
  const ok = run({
    ".project/project-context.json": {
      learnings: [{ type: "pitfall", summary: "Kept.", paths: "src/a.ts" }, 7],
    },
  });
  assert.strictEqual(ok.status, 0, ok.stderr);
  assert.match(ok.stdout, /Kept\./);
  const gone = run({}, { ".project/backlog.json": "nowhere.json" });
  if (!gone) return t.skip("no symlinks here");
  assert.strictEqual(gone.status, 2, gone.stdout);
});
