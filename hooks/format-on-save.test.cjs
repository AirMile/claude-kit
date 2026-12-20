#!/usr/bin/env node
/**
 * Regression tests for format-on-save (Claude Code hook and the Codex hook): a file is
 * formatted only where the project configures a formatter.
 * Run: node hooks/format-on-save.test.cjs
 * A fake `npx` first on PATH records its arguments, so no formatter really runs.
 */

const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "kit-format-"));
const bin = path.join(tmp, "bin");
const log = path.join(tmp, "npx.log");
fs.mkdirSync(bin);
fs.writeFileSync(
  path.join(bin, "npx"),
  '#!/bin/sh\necho "$@" >> "$KIT_NPX_LOG"\n',
  {
    mode: 0o755,
  },
);
fs.writeFileSync(path.join(bin, "npx.cmd"), '@echo %* >> "%KIT_NPX_LOG%"\r\n');

let count = 0;
function project(files) {
  const dir = path.join(tmp, `p${count++}`);
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), text);
  }
  return dir;
}

// Which formatter the hook started for this edit: "prettier", "biome" or "none".
function formatter(hook, files, data) {
  const cwd = project(files);
  fs.rmSync(log, { force: true });
  const env = {
    ...process.env,
    PATH: bin + path.delimiter + process.env.PATH,
    KIT_NPX_LOG: log,
  };
  delete env.CLAUDE_PROJECT_DIR;
  execFileSync("node", [path.join(__dirname, hook)], {
    input: JSON.stringify({ cwd, ...data(cwd) }),
    env,
  });
  if (!fs.existsSync(log)) return "none";
  return fs.readFileSync(log, "utf8").replace(/"/g, "").trim().split(" ")[0];
}

const claude = (files, file) =>
  formatter("format-on-save.cjs", files, (cwd) => ({
    tool_name: "Edit",
    tool_input: { file_path: path.join(cwd, file) },
  }));

const codex = (files, file) =>
  formatter("codex-hooks.cjs", files, () => ({
    hook_event_name: "PostToolUse",
    tool_name: "apply_patch",
    tool_input: {
      command: `*** Begin Patch\n*** Update File: ${file}\n@@\n*** End Patch`,
    },
  }));

const md = { "README.md": "# a\n" };
const ts = { "src/a.ts": "export const a = 1;\n" };

const cases = [
  ["Markdown, no config", () => claude(md, "README.md"), "none"],
  ["TypeScript, no config", () => claude(ts, "src/a.ts"), "none"],
  [
    "Markdown, .prettierrc",
    () => claude({ ...md, ".prettierrc": "{}" }, "README.md"),
    "prettier",
  ],
  [
    "nested file, prettier.config.mjs at the root",
    () =>
      claude(
        { ...ts, "prettier.config.mjs": "export default {};" },
        "src/a.ts",
      ),
    "prettier",
  ],
  [
    "package.json with a prettier key",
    () => claude({ ...md, "package.json": '{"prettier":{}}' }, "README.md"),
    "prettier",
  ],
  [
    "package.json without a prettier key",
    () => claude({ ...md, "package.json": '{"name":"x"}' }, "README.md"),
    "none",
  ],
  [
    "TypeScript, biome.json",
    () => claude({ ...ts, "biome.json": "{}" }, "src/a.ts"),
    "biome",
  ],
  [
    "Markdown, biome.json only",
    () => claude({ ...md, "biome.json": "{}" }, "README.md"),
    "none",
  ],
  [
    "Markdown, biome.json and .prettierrc",
    () =>
      claude({ ...md, "biome.json": "{}", ".prettierrc": "{}" }, "README.md"),
    "prettier",
  ],
  ["Codex: Markdown, no config", () => codex(md, "README.md"), "none"],
  [
    "Codex: Markdown, .prettierrc.json",
    () => codex({ ...md, ".prettierrc.json": "{}" }, "README.md"),
    "prettier",
  ],
  [
    "Codex: TypeScript, biome.json",
    () => codex({ ...ts, "biome.json": "{}" }, "src/a.ts"),
    "biome",
  ],
];

let failed = 0;
for (const [name, actual, want] of cases) {
  const got = actual();
  if (got !== want) {
    failed++;
    console.error(`FAIL  ${name}: got ${got}, want ${want}`);
  }
}
fs.rmSync(tmp, { recursive: true, force: true });

if (failed) {
  console.error(`\n${failed} of ${cases.length} failed`);
  process.exit(1);
}
console.log(`all ${cases.length} cases pass`);
