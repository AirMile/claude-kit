#!/usr/bin/env node
/**
 * PostToolUse (Write|Edit): format the edited file, only where the project configures a
 * formatter: Biome when it has biome.json (for the extensions Biome supports), Prettier when
 * a Prettier config covers the file. No config, no formatting.
 * Failures are silent: formatting must never block an edit.
 * codex-hooks.cjs uses formatCommand and run from here.
 */

const { execFileSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const BIOME_OR_PRETTIER = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".css",
  ".json",
  ".jsonc",
]);
const PRETTIER_ONLY = new Set([
  ".scss",
  ".less",
  ".md",
  ".mdx",
  ".html",
  ".yml",
  ".yaml",
  ".graphql",
  ".gql",
]);

// Prettier's own config file names (its CONFIG_FILES list), minus package.yaml.
const PRETTIER_CONFIG =
  /^(\.prettierrc(\.(json5?|ya?ml|toml|[cm]?[jt]s))?|prettier\.config\.[cm]?[jt]s)$/;

function configuresPrettier(dir) {
  let names;
  try {
    names = fs.readdirSync(dir);
  } catch {
    return false;
  }
  if (names.some((name) => PRETTIER_CONFIG.test(name))) return true;
  if (!names.includes("package.json")) return false;
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(dir, "package.json"), "utf8"),
    );
    return pkg.prettier != null;
  } catch {
    return false;
  }
}

// Like Prettier: search from the file's folder upwards, but no further than the project.
function hasPrettierConfig(file, cwd) {
  const root = path.resolve(cwd);
  let dir = path.dirname(path.resolve(root, file));
  for (;;) {
    if (configuresPrettier(dir)) return true;
    const parent = path.dirname(dir);
    if (dir === root || parent === dir) return false;
    dir = parent;
  }
}

/** The npx arguments that format this file, or null when the project configures none. */
function formatCommand(file, cwd) {
  const ext = path.extname(file).toLowerCase();
  const both = BIOME_OR_PRETTIER.has(ext);
  if (!both && !PRETTIER_ONLY.has(ext)) return null;
  if (both && fs.existsSync(path.join(cwd, "biome.json"))) {
    return ["biome", "format", "--write", file];
  }
  return hasPrettierConfig(file, cwd) ? ["prettier", "--write", file] : null;
}

function run(args, cwd) {
  const opts = { stdio: "pipe", timeout: 20000, cwd };
  try {
    if (process.platform === "win32") {
      // npx is npx.cmd on Windows; Node only spawns .cmd files through a shell,
      // and a shell joins args unquoted, so quote them (paths may contain spaces).
      execFileSync(
        "npx.cmd",
        args.map((a) => `"${a}"`),
        { ...opts, shell: true },
      );
    } else {
      execFileSync("npx", args, opts);
    }
  } catch {
    // non-blocking
  }
}

async function main() {
  let input = "";
  for await (const chunk of process.stdin) input += chunk;

  let data;
  try {
    data = JSON.parse(input);
  } catch {
    return;
  }

  const file = data.tool_input?.file_path || data.tool_input?.path;
  if (!file) return;

  const cwd = process.env.CLAUDE_PROJECT_DIR || data.cwd || process.cwd();
  const args = formatCommand(file, cwd);
  if (args) run(args, cwd);
}

if (require.main === module) main();

module.exports = { formatCommand, run };
