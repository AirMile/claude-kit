#!/usr/bin/env node
/**
 * Tests for the agent environment check (report and session line).
 * Usage: node skills/setup/scripts/check-env.test.cjs
 */

const assert = require("assert");
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");
const { check, sessionLine, commandNeeds } = require("./check-env.cjs");

const SCRIPT = path.join(__dirname, "check-env.cjs");
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "kit-env-")));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

let count = 0;
const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  assert.strictEqual(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
};
const write = (root, files) => {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
};

/** A repo in its own home folder; `files` are committed, `loose` stay untracked. */
function world(files, { loose = {}, home: homeFiles = {}, commits = 1 } = {}) {
  const home = path.join(tmp, `h${count++}`);
  const root = path.join(home, "Projects", "app");
  fs.mkdirSync(root, { recursive: true });
  write(home, homeFiles);
  git(root, "init", "-q");
  git(root, "config", "user.email", "me@example.com");
  git(root, "config", "user.name", "me");
  write(root, { "keep.txt": "x\n", ...files });
  git(root, "add", "-A");
  for (let i = 0; i < commits; i++)
    git(root, "commit", "-q", "--allow-empty", "-m", `c${i}`);
  write(root, loose);
  return { home, root };
}
const all = ({ root, home }) =>
  check(root, { home }).map((f) => `${{ fix: "!", mild: "~", guess: "?" }[f.level]} ${f.where} ${f.message}`);
const lines = (n) => "- a rule\n".repeat(n);
const commands = (...list) =>
  `# app\n\n## Commands\n\n${list.map((c) => `- Run: ${c}`).join("\n")}\n\n## Git\n`;
const pkg = (...names) =>
  JSON.stringify({ scripts: Object.fromEntries(names.map((n) => [n, "x"])) });

test("a healthy project gives nothing, in the report and in the line", () => {
  const w = world({
    "AGENTS.md": commands("`npm test` (one file: `npm test -- a.ts`)", "`scripts/run.sh`"),
    "package.json": pkg("test"),
    "scripts/run.sh": "",
  });
  assert.deepStrictEqual(all(w), []);
  assert.strictEqual(sessionLine(w.root, w.home), null);
});

test("length: 100 and 40 lines are fine, one more is noted, half more is loud", () => {
  const at = (root, nested, commits = 10) =>
    all(world({ "AGENTS.md": lines(root), "src/AGENTS.md": lines(nested) }, { commits }));
  assert.deepStrictEqual(at(100, 40), []);
  assert.deepStrictEqual(at(101, 41), [
    "~ AGENTS.md 101 lines, budget 100",
    "~ src/AGENTS.md 41 lines, budget 40",
  ]);
  assert.deepStrictEqual(at(151, 61), [
    "! AGENTS.md 151 lines, budget 100",
    "! src/AGENTS.md 61 lines, budget 40",
  ]);
  // Someone else's repo: noted, not loud.
  assert.deepStrictEqual(at(151, 40, 1), ["~ AGENTS.md 151 lines, budget 100"]);
});

test("a listed script or file that is gone is found on each line that lists it", () => {
  const w = world({
    "AGENTS.md": commands(
      "`npm run build` · `npm run old`",
      "`npm run old`",
      "`npm --prefix web run gone`",
      "`cd web && npm run gone2`",
      "`tools/lost.sh fast`",
      "`X=1 node scripts/lost.cjs`",
      "`./test.sh`",
    ),
    "package.json": pkg("build"),
    "web/package.json": pkg("dev"),
  });
  assert.deepStrictEqual(all(w), [
    "! AGENTS.md:5 lists script `old`, not in package.json",
    "! AGENTS.md:6 lists script `old`, not in package.json",
    "! AGENTS.md:7 lists script `gone`, not in web/package.json",
    "! AGENTS.md:8 lists script `gone2`, not in web/package.json",
    "! AGENTS.md:9 lists `tools/lost.sh`, which is gone",
    "! AGENTS.md:10 lists `scripts/lost.cjs`, which is gone",
    "! AGENTS.md:11 lists `test.sh`, which is gone",
  ]);
});

test("fenced commands count, their comments and other sections don't", () => {
  const w = world({
    "AGENTS.md":
      "# a\n\n## Commands\n\n```bash\n# scripts/not-a-command.sh\nnpm run gone   # runs scripts/x.sh\n## not a heading\nnpm run gone2\n```\n\n## Pitfalls\n\n- `npm run other` was removed\n",
    "package.json": pkg("a"),
  });
  assert.deepStrictEqual(all(w), [
    "! AGENTS.md:7 lists script `gone`, not in package.json",
    "! AGENTS.md:9 lists script `gone2`, not in package.json",
  ]);
});

test("what it can't follow says nothing", () => {
  for (const command of [
    "npm run <name>",
    "npm run $X",
    "npm -w web run gone",
    "pnpm --filter web run gone",
    "pnpm gone",
    "bun test",
    "yarn run tsc --noEmit",
    "npm run env",
    "npm run restart",
    'ssh host "cd /srv/app && ./deploy.sh && systemctl restart app"',
    "docker compose exec web sh -c 'cd /app && npm run gone && ls'",
    "npm run --if-present lint",
    "bun run vite",
    "npx vitest run <path>",
    "python3 -m pytest",
    "cargo test",
    "cd $DIR && scripts/a.sh",
    "/opt/x/run.sh",
    "~/bin/run.sh",
    'A="b c" scripts/a.sh',
    "src/lib",
    "eventData/label",
    "feat/<slug>",
    "SHOW=1",
  ])
    assert.deepStrictEqual(commandNeeds(command), [], command);
});

test("a git-ignored target (a venv, build output) is no finding", () => {
  const w = world({
    ".gitignore": ".venv/\ndist/\n",
    "AGENTS.md": commands("`tools/.venv/bin/x.py`", "`node dist/a.js`", "see `dist/b.js`"),
  });
  assert.deepStrictEqual(all(w), []);
});

test("Claude files that shadow AGENTS.md: here, in a parent, not one that imports it", () => {
  const agents = { "AGENTS.md": "# a\n" };
  const says = "keeps Claude Code from reading AGENTS.md";
  for (const name of ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"])
    assert.deepStrictEqual(all(world({ ...agents, [name]: "x\n" })), [`! ${name} ${says}`]);
  const parent = world(agents, { home: { "Projects/CLAUDE.md": "x\n" } });
  assert.deepStrictEqual(all(parent), [
    `! ${path.join(parent.home, "Projects", "CLAUDE.md")} ${says}`,
  ]);
  assert.deepStrictEqual(all(world({ ...agents, "CLAUDE.md": "@AGENTS.md\n" })), []);
  assert.deepStrictEqual(
    all(world({ ...agents, ".claude/CLAUDE.md": "@../AGENTS.md\n" })),
    [],
  );
  assert.deepStrictEqual(
    all(world(agents, { home: { ".claude/CLAUDE.md": "my own rules\n" } })),
    [],
  );
});

test("a checkout around a worktree doesn't shadow an AGENTS.md that loads", () => {
  for (const link of [false, true]) {
    const w = world({ "AGENTS.md": "# a\n", ...(link ? {} : { "CLAUDE.md": "@AGENTS.md\n" }) });
    if (link) {
      if (process.platform === "win32") continue;
      fs.symlinkSync("AGENTS.md", path.join(w.root, "CLAUDE.md"));
      git(w.root, "add", "-A");
      git(w.root, "commit", "-q", "-m", "link");
    }
    const tree = path.join(w.root, ".claude", "worktrees", "w");
    git(w.root, "worktree", "add", "-q", "--detach", tree);
    assert.deepStrictEqual(all({ root: tree, home: w.home }), []);
    fs.rmSync(path.join(tree, "CLAUDE.md"));
    assert.strictEqual(all({ root: tree, home: w.home }).length, 1);
  }
});

test("the user's setting that loads both files: a CLAUDE.md blocks nothing", () => {
  const on = (id, value) => {
    const settings = { pluginConfigs: { [id]: { options: { instructionFiles: value } } } };
    return all(
      world(
        { "AGENTS.md": "# a\n", "CLAUDE.md": "x\n" },
        { home: { ".claude/settings.json": JSON.stringify(settings) } },
      ),
    ).length;
  };
  for (const id of ["agents-md@builtin", "cc-plugin-agents-md@builtin"]) {
    assert.strictEqual(on(id, "claude-md-and-agents-md"), 0);
    assert.strictEqual(on(id, "claude-md-or-agents-md"), 1);
  }
});

test("the user's own CLAUDE.md never counts, also for a repo under ~/.claude", () => {
  const w = world({}, { home: { ".claude/CLAUDE.md": "my rules\n" } });
  const root = path.join(w.home, ".claude", "plugins", "x");
  write(root, { "AGENTS.md": "# a\n" });
  git(root, "init", "-q");
  git(root, "add", "-A");
  assert.deepStrictEqual(all({ root, home: w.home }), []);
});

test("a broken-off fenced command is one command", () => {
  const text = "# a\n\n## Commands\n\n```bash\ndocker run img \\\n  ./run.sh\n./gone.sh\n```\n";
  assert.deepStrictEqual(all(world({ "AGENTS.md": text })), [
    "! AGENTS.md:8 lists `gone.sh`, which is gone",
  ]);
});

test("an import through another file counts; a loop ends", () => {
  const on = (rules) =>
    all(world({ "AGENTS.md": "# a\n", "CLAUDE.md": "@docs/r.md\n", "docs/r.md": rules }));
  assert.deepStrictEqual(on("@../AGENTS.md\n"), []);
  assert.strictEqual(on("@../CLAUDE.md\n").length, 1);
});

test("a home reached through a link is still home", { skip: process.platform === "win32" }, () => {
  const w = world({ "AGENTS.md": "# a\n" }, { home: { ".claude/CLAUDE.md": "my rules\n" } });
  const home = `${w.home}-link`;
  fs.symlinkSync(w.home, home);
  assert.deepStrictEqual(all({ root: w.root, home }), []);
});

test("a path in a submodule hides no other ignored path; a sparse file is not gone", () => {
  const w = world({
    ".gitignore": "dist/\n",
    "AGENTS.md": commands("`vendor/lib/run.sh`", "`node dist/a.js`", "`scripts/a.sh`", "`scripts/gone.sh`"),
    "scripts/a.sh": "",
  });
  const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: w.root, encoding: "utf8" }).stdout.trim();
  git(w.root, "update-index", "--add", "--cacheinfo", `160000,${head},vendor/lib`);
  git(w.root, "update-index", "--skip-worktree", "scripts/a.sh");
  fs.rmSync(path.join(w.root, "scripts/a.sh"));
  assert.deepStrictEqual(
    all(w).filter((l) => l.startsWith("!")),
    ["! AGENTS.md:8 lists `scripts/gone.sh`, which is gone"],
  );
});

test("`npm run start` without a script runs server.js", () => {
  const files = { "AGENTS.md": commands("`npm run start`"), "package.json": pkg("a") };
  assert.strictEqual(all(world(files)).length, 1);
  assert.deepStrictEqual(all(world({ ...files, "server.js": "" })), []);
});

test("an import counts anywhere in the prose, not in code", () => {
  const on = (claude) => all(world({ "AGENTS.md": "# a\n", "CLAUDE.md": claude }));
  for (const claude of [
    "Read @AGENTS.md for all rules.\n",
    "See @./AGENTS.md\r\n",
    "- @AGENTS.md\n",
    "The rules are in @AGENTS.md.\n",
    "**@AGENTS.md**\n",
    "[@AGENTS.md]\n",
    "@~/Projects/app/AGENTS.md\n",
  ])
    assert.deepStrictEqual(on(claude), [], claude);
  for (const claude of ["Not `@AGENTS.md`\n", "```\n@AGENTS.md\n```\n", "me@AGENTS.md\n", "@AGENTS.mdx\n"])
    assert.strictEqual(on(claude).length, 1, claude);
});

test("a target in another folder, named only in prose, is no finding", () => {
  const w = world({
    "AGENTS.md": commands("`npm test` (run in `web/`)", "`scripts/a.sh` (in `web/`)", "`npm run gone`"),
    "package.json": pkg("a"),
    "web/package.json": pkg("test"),
    "web/scripts/a.sh": "",
  });
  assert.deepStrictEqual(all(w), ["! AGENTS.md:7 lists script `gone`, not in package.json"]);
});

test("AGENTS.md outside git is found; staged is enough", () => {
  const w = world({}, { loose: { "AGENTS.md": "# a\n" } });
  assert.deepStrictEqual(all(w), [
    "! AGENTS.md not in git, so worktrees and clones lack it",
  ]);
  git(w.root, "add", "AGENTS.md");
  assert.deepStrictEqual(all(w), []);
});

test("no AGENTS.md: loud only in a repo with ten own commits, never with a CLAUDE.md", () => {
  assert.deepStrictEqual(all(world({}, { commits: 9 })), ["~ AGENTS.md missing"]);
  const own = world({}, { commits: 10 });
  assert.deepStrictEqual(all(own), ["! AGENTS.md missing"]);
  git(own.root, "config", "user.email", "e@example.com");
  assert.deepStrictEqual(all(own), ["~ AGENTS.md missing"]);
  assert.deepStrictEqual(all(world({ "CLAUDE.md": "x\n" }, { commits: 10 })), [
    "~ CLAUDE.md holds the instructions; there is no AGENTS.md",
  ]);
});

test("paths in prose are a guess: only real-looking ones, and never in the line", () => {
  const w = world({
    "AGENTS.md":
      "# a\n\n- `docs/old.md:12` and [b](docs/b.md#x), `src/lib/`\n- `origin/main` `web/...` `src/` `docs/specs/` `lib/x.ts` https://a.b/c.md `https://a.b/c.md`\n",
    "app/lib/x.ts": "",
  });
  assert.deepStrictEqual(all(w), [
    "? AGENTS.md:3 names `docs/old.md`, not found",
    "? AGENTS.md:3 names `src/lib`, not found",
    "? AGENTS.md:3 names `docs/b.md`, not found",
  ]);
  assert.strictEqual(sessionLine(w.root, w.home), null);
});

test("a nested AGENTS.md names paths from its own folder or the root", () => {
  const w = world({
    "AGENTS.md": "# a\n",
    "cms/AGENTS.md": "# c\n\n`lib/a.ts` `cms/lib/a.ts` `lib/b.ts`\n",
    "cms/lib/a.ts": "",
  });
  assert.deepStrictEqual(all(w), ["? cms/AGENTS.md:3 names `lib/b.ts`, not found"]);
});

test("a parent AGENTS.md that repeats the user's CLAUDE.md is noted", () => {
  const rules = Array.from({ length: 10 }, (_, i) => `- rule number ${i} says something\n`);
  const w = world(
    { "AGENTS.md": "# a\n" },
    {
      home: {
        ".claude/CLAUDE.md": rules.join(""),
        "AGENTS.md": rules.slice(0, 8).join("") + "- one of its own, for Codex\n",
      },
    },
  );
  assert.deepStrictEqual(all(w), [
    `? ${path.join(w.home, "AGENTS.md")} mostly repeats ~/.claude/CLAUDE.md, so both load`,
  ]);
  write(w.home, { "AGENTS.md": rules.map((r) => r.replace("rule", "other")).join("") });
  assert.deepStrictEqual(all(w), []);
});

function hook(w, input = {}, cwd = w.root) {
  const r = spawnSync("node", [SCRIPT, "--hook"], {
    input: JSON.stringify({ cwd, ...input }),
    encoding: "utf8",
    env: { ...process.env, HOME: w.home, USERPROFILE: w.home },
  });
  assert.strictEqual(r.status, 0, r.stderr);
  return r.stdout ? JSON.parse(r.stdout).hookSpecificOutput.additionalContext : "";
}

test("the hook: one line with three findings and the rest counted, from a subfolder too", () => {
  const w = world({
    "AGENTS.md": commands("`scripts/a.sh` `scripts/b.sh` `scripts/c.sh` `scripts/d.sh`"),
    "src/x.txt": "",
  });
  const line = hook(w, { source: "startup" }, path.join(w.root, "src"));
  assert.match(line, /scripts\/a\.sh.*scripts\/b\.sh.*scripts\/c\.sh.*; and 1 more\. .*`\/setup`/);
  assert.doesNotMatch(line, /d\.sh|\n/);
  assert.strictEqual(hook(w, { source: "resume" }), "");
  assert.strictEqual(hook(w, { source: "compact" }), "");
  git(w.root, "config", "kit.envCheck", "off");
  assert.strictEqual(hook(w), "");
});

test("without git the report still checks the root file and its commands", () => {
  const dir = path.join(tmp, "plain");
  write(dir, { "AGENTS.md": commands("`npm run gone`"), "package.json": pkg("a") });
  assert.deepStrictEqual(all({ root: dir, home: tmp }), [
    "! AGENTS.md:5 lists script `gone`, not in package.json",
  ]);
  const r = spawnSync("node", [SCRIPT, dir], { encoding: "utf8" });
  assert.match(r.stdout, /^note {2}no git here/);
});

test("the hook works in a linked worktree and is silent outside git", () => {
  const w = world({ "AGENTS.md": commands("`scripts/a.sh`") });
  const tree = path.join(w.home, "tree");
  git(w.root, "worktree", "add", "-q", "--detach", tree);
  assert.match(hook(w, {}, tree), /scripts\/a\.sh/);
  assert.strictEqual(hook(w, {}, w.home), "");
});

test("a folder the command names itself is taken at its word", () => {
  const w = world({
    "AGENTS.md": commands("`cd web && npm run build`", "`cd web && scripts/a.sh`"),
    "web/package.json": pkg("dev"),
    "api/package.json": pkg("build"),
    "api/web/scripts/a.sh": "",
  });
  assert.deepStrictEqual(all(w), [
    "! AGENTS.md:5 lists script `build`, not in web/package.json",
    "! AGENTS.md:6 lists `web/scripts/a.sh`, which is gone",
  ]);
});

test("a git that never answers makes the hook silent, not a false finding", { skip: process.platform === "win32" }, () => {
  const w = world({ "AGENTS.md": commands("`scripts/a.sh`") });
  const bin = path.join(w.home, "bin");
  const real = spawnSync("sh", ["-c", "command -v git"], { encoding: "utf8" }).stdout.trim();
  write(bin, { git: `#!/bin/sh\n[ "$1" = ls-files ] && exec sleep 30\nexec "${real}" "$@"\n` });
  fs.chmodSync(path.join(bin, "git"), 0o755);
  const PATH = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${PATH}`;
  try {
    const start = Date.now();
    assert.strictEqual(hook(w), "");
    assert.ok(Date.now() - start < 9500, "within the hook's timeout");
  } finally {
    process.env.PATH = PATH;
  }
});
