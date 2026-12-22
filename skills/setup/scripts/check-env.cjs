#!/usr/bin/env node
/**
 * Finds drift in what a project tells its agents: AGENTS.md (root and nested), the commands it
 * lists, the Claude files that shadow it. Reads files and git state only, runs no project
 * command and writes nothing.
 *
 * Usage: node check-env.cjs [dir]   the full report, one finding per line
 *        node check-env.cjs --hook  SessionStart: hook JSON on stdin; one line with only the
 *                                   sure findings, silent when there are none
 * `git config kit.envCheck off` in a repo silences the hook there.
 */

const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const ROOT_MAX = 100;
const NESTED_MAX = 40;
// The session line speaks up only well over the budget; the report from the first line over it.
const LOUD = 1.5;
// Fewer own commits than this: a clone or a scratch repo, not a project to set up.
const OWN_COMMITS = 10;
const CLAUDE_FILES = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"];

// The hook has 10 seconds in all; past this moment it gives up.
let deadline = Infinity;

/** Throws when git gives no answer (too slow): that must never read as a finding. */
function git(cwd, args, input) {
  const r = spawnSync("git", args, {
    cwd,
    input,
    encoding: "utf8",
    timeout: Math.max(1, Math.min(30_000, deadline - Date.now())),
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
  });
  if (r.error?.code === "ETIMEDOUT" || r.signal)
    throw new Error(`git ${args[0]} gave no answer`);
  return { ok: r.status === 0, status: r.status, out: r.stdout || "" };
}

function read(file) {
  try {
    return fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  } catch {
    return null;
  }
}

function real(file) {
  try {
    return fs.realpathSync.native(file);
  } catch {
    return null;
  }
}

const lineCount = (text) =>
  text === "" ? 0 : text.replace(/\r?\n$/, "").split("\n").length;

/** Every line with its number, whether it is fenced, and the `##` section it is in. */
function parsed(text) {
  let fenced = false;
  let section = "";
  return text.split(/\r?\n/).map((line, i) => {
    const fence = /^\s*(```|~~~)/.test(line);
    if (fence) fenced = !fenced;
    const heading = !fenced && line.match(/^##\s+(.+?)\s*$/);
    if (heading) section = heading[1].toLowerCase();
    return { line, n: i + 1, code: fenced && !fence, fence, section };
  });
}

/** `code` spans as { text, n }; a span may wrap over a line within its paragraph. */
function spans(lines) {
  const found = [];
  let block = [];
  const flush = () => {
    const text = block.map((l) => l.line).join("\n");
    for (const m of text.matchAll(/(?<!`)`([^`]+)`(?!`)/g)) {
      const before = text.slice(0, m.index).split("\n").length - 1;
      found.push({
        text: m[1].replace(/\s*\n\s*/g, " ").trim(),
        n: block[before].n,
      });
    }
    block = [];
  };
  for (const l of lines) {
    if (l.code || l.fence || !l.line.trim()) flush();
    else block.push(l);
  }
  flush();
  return found;
}

const DYNAMIC = /[<>*?$~{}[\]()|"'\\]|\.\.\.|…/;
const SCRIPT = /\.(?:sh|bash|js|cjs|mjs|ts|mts|py|rb|pl|ps1|bat|cmd)$/;
const INTERPRETER = /^(?:node|bash|sh|zsh|python3?|ruby|perl|tsx|bun|deno)$/;

/** What one simple command needs: { script, dir } (package.json) or { file, dir }; else null. */
function needs(words, dir) {
  const [cmd, ...rest] = words;
  if (!cmd) return null;
  if (/^(?:npm|pnpm|yarn|bun)$/.test(cmd)) {
    const args = [];
    for (let i = 0; i < rest.length; i++) {
      if (rest[i] === "--") break;
      const at = rest[i].match(/^(?:--prefix|--cwd|--dir|-C)(?:=(.+))?$/);
      if (at) {
        const to = at[1] || rest[++i];
        if (!to || DYNAMIC.test(to)) return null;
        dir = path.join(dir, to);
      }
      // A workspace flag points at a package this script would have to guess.
      // `--if-present` allows for a script that isn't there.
      else if (/^(?:-w|-F|--workspaces?|--filter|-r|--recursive|--if-present)/.test(rest[i]))
        return null;
      else if (!rest[i].startsWith("-")) args.push(rest[i]);
    }
    // `yarn run tsc`, `bun run vite`: these also run an installed program, so a name proves nothing.
    if (args[0] === "run" && /^(?:yarn|bun)$/.test(cmd)) return null;
    const named = args[0] === "run" || args[0] === "run-script";
    const script = named
      ? args[1]
      : args[0] === "test" && cmd !== "bun"
        ? "test"
        : null;
    // npm has its own `env` and `restart`; `bun run file.ts` runs a file.
    if (!script || /^(?:env|restart)$/.test(script) || DYNAMIC.test(script) || /[./]/.test(script)) return null;
    return { script, dir };
  }
  const viaInterpreter = INTERPRETER.test(cmd);
  const file = viaInterpreter ? rest[0] : cmd;
  if (!file || file.startsWith("-") || DYNAMIC.test(file)) return null;
  if (path.isAbsolute(file) || /^[A-Za-z]:/.test(file)) return null;
  const known = viaInterpreter
    ? SCRIPT.test(file)
    : file.startsWith("./") ||
      (file.includes("/") &&
        (SCRIPT.test(file) || /^(?:scripts|tools|bin)\//.test(file)));
  return known ? { file, dir } : null;
}

/** The needs of a whole command line; stops at what it can't follow. */
function commandNeeds(command) {
  const out = [];
  let dir = ".";
  // `ssh host "cd /srv && ./deploy.sh"`: what is quoted runs elsewhere.
  const outer = command.replace(/"[^"]*"|'[^']*'/g, (q) => (/[&;|]/.test(q) ? '"…"' : q));
  for (const part of outer.split(/&&|\|\||[;|]/)) {
    const words = part.trim().split(/\s+/);
    while (/^[A-Za-z_]\w*=/.test(words[0] || "")) {
      // A quoted value with a space in it: the words no longer line up.
      if ((words[0].match(/["']/g) || []).length % 2) return out;
      words.shift();
    }
    if (words[0] === "cd") {
      if (!words[1] || DYNAMIC.test(words[1]) || path.isAbsolute(words[1]))
        return out;
      dir = path.join(dir, words[1]);
      continue;
    }
    const need = needs(words, dir);
    if (need) out.push(need);
  }
  return out;
}

function listedCommands(text) {
  const lines = parsed(text).filter((l) => l.section === "commands");
  return [
    ...spans(lines),
    ...lines
      // The rest of a command broken off with `\` is no command of its own.
      .filter((l, i, code) => l.code && !/\\\s*$/.test(code[i - 1]?.line || ""))
      .map((l) => ({ text: l.line.replace(/(?:^|\s)#.*$/, "").trim(), n: l.n })),
  ].filter((c) => c.text);
}

/** Paths git ignores (build output, a venv): absent in a fresh checkout, so never a finding. */
function ignored(root, paths) {
  if (!paths.length) return new Set();
  const r = git(
    root,
    ["check-ignore", "-z", "--stdin"],
    paths.map((p) => p + "\0").join(""),
  );
  // One path git refuses (inside a submodule) ends the whole answer: ask one by one, and take
  // the refused path as one we can't judge.
  if (r.status !== 0 && r.status !== 1 && toplevel(root))
    return paths.length === 1
      ? new Set(paths)
      : new Set(paths.flatMap((p) => [...ignored(root, [p])]));
  return new Set(r.out.split("\0").filter(Boolean));
}

const slash = (p) => p.split(path.sep).join("/");
const inside = (rel) => rel && !rel.startsWith("..") && !path.isAbsolute(rel);

function commandFindings(root, text) {
  const missing = [];
  const files = [];
  // The folder may stand in prose ("in `web/`"): a target that exists elsewhere is no finding,
  // unless the command names its folder itself.
  let list;
  const tracked = () =>
    (list ??= git(root, ["ls-files", "-z"]).out.split("\0").filter(Boolean));
  const elsewhere = (script) =>
    tracked().some((f) => {
      if (!/(?:^|\/)package\.json$/.test(f)) return false;
      try {
        return Object.hasOwn(
          JSON.parse(read(path.join(root, f))).scripts || {},
          script,
        );
      } catch {
        return false;
      }
    });
  for (const { text: command, n } of listedCommands(text)) {
    for (const need of commandNeeds(command)) {
      if (need.script) {
        const file = path.join(root, need.dir, "package.json");
        let pkg;
        try {
          pkg = JSON.parse(read(file));
        } catch {
          continue;
        }
        if (!pkg || typeof pkg !== "object") continue;
        // npm runs `node server.js` for a `start` that isn't listed.
        if (need.script === "start" && fs.existsSync(path.join(root, need.dir, "server.js")))
          continue;
        if (
          !Object.hasOwn(pkg.scripts || {}, need.script) &&
          !(need.dir === "." && elsewhere(need.script))
        )
          missing.push({
            n,
            message: `lists script \`${need.script}\`, not in ${slash(path.relative(root, file))}`,
          });
        continue;
      }
      const rel = slash(path.normalize(path.join(need.dir, need.file)));
      if (
        inside(rel) &&
        !fs.existsSync(path.join(root, rel)) &&
        // Tracked but not on disk: a sparse checkout.
        !tracked().some((f) => f === rel || (need.dir === "." && f.endsWith(`/${rel}`)))
      )
        files.push({ n, rel });
    }
  }
  const skip = ignored(
    root,
    files.map((f) => f.rel),
  );
  for (const f of files)
    if (!skip.has(f.rel))
      missing.push({ n: f.n, message: `lists \`${f.rel}\`, which is gone` });
  const seen = new Set();
  return missing
    .sort((a, b) => a.n - b.n)
    .filter((m) => !seen.has(`${m.n} ${m.message}`) && seen.add(`${m.n} ${m.message}`));
}

/** Paths in code spans and links that lead nowhere. A guess: prose may name a path on purpose. */
function pathFindings(root, rel, text, tracked) {
  const base = path.dirname(rel);
  const lines = parsed(text);
  const named = [
    ...spans(lines),
    ...lines
      .filter((l) => !l.code)
      .flatMap((l) =>
        [...l.line.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => ({
          text: m[1],
          n: l.n,
        })),
      ),
  ];
  const found = new Map();
  for (const { text: raw, n } of named) {
    const p = raw.replace(/#.*$/, "").replace(/:\d[\d,:-]*$/, "");
    if (!p.includes("/") || /\s|^[/@-]|:/.test(p) || DYNAMIC.test(p)) continue;
    // `origin/main`, `components/ui`: only an extension or a closing slash says path.
    if (!/\.\w{1,8}$|\/$/.test(p) || /^docs\/specs\/$/.test(p)) continue;
    const bare = p.replace(/^\.\//, "").replace(/\/$/, "");
    // A lone folder name (`src/`) is a figure of speech more often than a place.
    if (!bare.includes("/") || found.has(bare)) continue;
    if ([root, path.join(root, base)].some((d) => fs.existsSync(path.join(d, p))))
      continue;
    // Named from inside its module: `lib/x.ts` for `app/src/lib/x.ts`.
    if (tracked.some((f) => `/${f}/`.includes(`/${bare}/`))) continue;
    found.set(bare, n);
  }
  const candidates = [...found.keys()].filter((p) => inside(path.normalize(p)));
  const skip = ignored(root, [
    ...candidates,
    ...candidates.map((p) => `${p}/`),
  ]);
  return candidates
    .filter((p) => !skip.has(p) && !skip.has(`${p}/`))
    .map((p) => ({ n: found.get(p), message: `names \`${p}\`, not found` }));
}

/** Files an instruction file pulls in: `@path` anywhere in its prose, not in code. */
function importsOf(text, dir, home) {
  const prose = parsed(text)
    .filter((l) => !l.code && !l.fence)
    .map((l) => l.line.replace(/`[^`]*`/g, ""))
    .join("\n");
  return [...prose.matchAll(/(?:^|[\s([*_"'])@([^\s)\]*"']+)/gm)].map((m) => {
    const p = m[1].replace(/[.,;:!?]+$/, "");
    return p.startsWith("~/") ? path.join(home, p.slice(2)) : path.resolve(dir, p);
  });
}

/** Whether an instruction file brings in `target`, itself or through its imports (four hops). */
function loads(file, target, home) {
  const seen = new Set();
  let files = [file];
  for (let hop = 0; hop <= 4; hop++) {
    const next = [];
    for (const f of files) {
      const at = real(f);
      if (at === target) return true;
      if (!at || seen.has(at)) continue;
      seen.add(at);
      const text = /\.\w+$/.test(f) ? read(f) : null;
      if (text !== null) next.push(...importsOf(text, path.dirname(f), home));
    }
    files = next;
  }
  return false;
}

/** The user's `Project instructions` setting: by default a CLAUDE.md keeps AGENTS.md out. */
function readsEither(home) {
  try {
    const { pluginConfigs } = JSON.parse(read(path.join(home, ".claude", "settings.json")));
    const value = ["cc-plugin-agents-md@builtin", "agents-md@builtin"]
      .map((id) => pluginConfigs?.[id]?.options?.instructionFiles)
      .find(Boolean);
    return !value || value === "claude-md-or-agents-md";
  } catch {
    return true;
  }
}

/**
 * Claude files here or in a parent that keep Claude Code from reading AGENTS.md. None when one of
 * them brings it in: then it loads, whatever the others hold (a worktree inside its checkout).
 */
function shadows(root, home) {
  const agents = real(path.join(root, "AGENTS.md"));
  const own = real(path.join(home, ".claude", "CLAUDE.md"));
  const found = new Set();
  for (let dir = root; ; dir = path.dirname(dir)) {
    for (const name of CLAUDE_FILES) {
      const file = path.join(dir, name);
      if (read(file) === null || real(file) === own) continue;
      if (agents && loads(file, agents, home)) return [];
      found.add(file);
    }
    if (dir === path.dirname(dir)) return [...found];
  }
}

/** AGENTS.md files in parents that mostly repeat the user's own CLAUDE.md. */
function duplicates(root, home) {
  const own = read(path.join(home, ".claude", "CLAUDE.md"));
  if (!own) return [];
  const rules = (t) => t.split(/\r?\n/).filter((l) => l.trim().length > 20);
  const known = new Set(rules(own));
  const found = [];
  for (let dir = path.dirname(root); ; dir = path.dirname(dir)) {
    const file = path.join(dir, "AGENTS.md");
    const text = read(file);
    if (text !== null && real(file) !== real(path.join(home, ".claude", "CLAUDE.md"))) {
      const lines = rules(text);
      const same = lines.filter((l) => known.has(l)).length;
      if (lines.length >= 5 && same / lines.length >= 0.7) found.push(file);
    }
    if (dir === path.dirname(dir)) return found;
  }
}

function toplevel(dir) {
  const r = git(dir, ["rev-parse", "--show-toplevel"]);
  return r.ok ? path.resolve(r.out.replace(/\r?\n$/, "")) : null;
}

function ownCommits(root) {
  const email = git(root, ["config", "user.email"]).out.trim();
  if (!email) return 0;
  const r = git(root, [
    "rev-list",
    "--count",
    `--max-count=${OWN_COMMITS}`,
    "--fixed-strings",
    `--author=<${email}>`,
    "HEAD",
  ]);
  return r.ok ? Number(r.out) : 0;
}

/**
 * Findings, most important first: { where, message, level }: `fix` (sure, may go in the session
 * line), `mild` (sure, can wait) or `guess` (read the line first). `full: false` leaves out the guesses and what costs a full file list.
 */
function check(dir, { home = os.homedir(), full = true } = {}) {
  const repo = toplevel(dir);
  if (!repo && !full) return null;
  // No git (yet, or not working): the report still covers what the files alone show.
  const root = repo || real(dir) || path.resolve(dir);
  const found = [];
  const add = (where, message, level) => found.push({ where, message, level });
  const text = read(path.join(root, "AGENTS.md"));
  const blocking = shadows(root, home);
  const show = (file) =>
    inside(path.relative(root, file)) ? slash(path.relative(root, file)) : file;

  if (text === null) {
    if (blocking.length)
      add(show(blocking[0]), "holds the instructions; there is no AGENTS.md", "mild");
    else
      add("AGENTS.md", "missing", ownCommits(root) >= OWN_COMMITS ? "fix" : "mild");
  } else {
    for (const file of readsEither(home) ? blocking : [])
      add(show(file), "keeps Claude Code from reading AGENTS.md", "fix");
    if (repo && !git(root, ["ls-files", "--error-unmatch", "--", "AGENTS.md"]).ok)
      add("AGENTS.md", "not in git, so worktrees and clones lack it", "fix");
    for (const { n, message } of commandFindings(root, text))
      add(`AGENTS.md:${n}`, message, "fix");
  }

  const files = git(root, [
    "ls-files",
    "-z",
    "--",
    ...(full ? [] : ["AGENTS.md", "*/AGENTS.md"]),
  ])
    .out.split("\0")
    .filter(Boolean);
  const nested = files.filter((f) => f.endsWith("/AGENTS.md"));
  const texts = [
    ["AGENTS.md", text, ROOT_MAX],
    ...nested.map((f) => [f, read(path.join(root, f)), NESTED_MAX]),
  ].filter(([, t]) => t !== null);
  for (const [file, t, max] of texts) {
    const count = lineCount(t);
    if (count <= max) continue;
    const loud = count > max * LOUD && ownCommits(root) >= OWN_COMMITS;
    add(file, `${count} lines, budget ${max}`, loud ? "fix" : "mild");
  }
  if (full) {
    for (const [file, t] of texts)
      for (const { n, message } of pathFindings(root, file, t, files))
        add(`${file}:${n}`, message, "guess");
    for (const file of duplicates(root, home))
      add(file, "mostly repeats ~/.claude/CLAUDE.md, so both load", "guess");
  }
  return found;
}

function sessionLine(cwd, home) {
  const off = git(cwd, ["config", "kit.envCheck"]).out.trim();
  if (/^(?:off|false|no|0)$/i.test(off)) return null;
  const sure = (check(cwd, { home, full: false }) || []).filter((f) => f.level === "fix");
  if (!sure.length) return null;
  const shown = sure.slice(0, 3).map((f) => `${f.where} ${f.message}`);
  const more = sure.length > 3 ? `; and ${sure.length - 3} more` : "";
  return (
    `kit: the agent setup of this repo needs a look: ${shown.join("; ")}${more}. ` +
    "Say so in one line at the end of your first answer and point to `/setup`, which shows the " +
    "fixes; change nothing for it yourself. The user wants no more of these here → " +
    "`git config kit.envCheck off`."
  );
}

function hook() {
  deadline = Date.now() + 7000;
  let cwd = process.cwd();
  try {
    const input = JSON.parse(fs.readFileSync(0, "utf8"));
    // Resumed and compacted chats have had the line.
    if (input.source === "resume" || input.source === "compact") return;
    cwd = input.cwd || cwd;
  } catch {}
  let line = null;
  try {
    line = sessionLine(cwd);
  } catch {}
  if (!line) return;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: line,
      },
    }),
  );
}

function main() {
  if (process.argv[2] === "--hook") return hook();
  const found = check(process.argv[2] || ".");
  if (!toplevel(process.argv[2] || "."))
    console.log("note  no git here: nested AGENTS.md files and git state not checked");
  if (!found.length) return console.log("ok: no drift found");
  for (const f of found)
    console.log(`${f.level.padEnd(5)} ${f.where} ${f.message}`);
}

if (require.main === module) main();

module.exports = { check, sessionLine, commandNeeds, listedCommands };
