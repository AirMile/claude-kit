#!/usr/bin/env node
/** Codex hooks: kit context at session start, push guard, format-on-save. */

const fs = require("fs");
const path = require("path");
const { formatCommand, run } = require("./format-on-save.cjs");

const PUSH = /(^|[\s;&|()`])git(\s+-[cC]\s+\S+)*\s+push\b/;
function denyPush(command) {
  if (!PUSH.test(command)) return false;
  if (/^\s*(?:KIT_PUSH_OK=1\s+|\$env:KIT_PUSH_OK=1;\s*)/i.test(command)) {
    return false;
  }

  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "kit push-guard: pushing needs the user's explicit OK. Ask the user in chat; " +
          "after they confirm, re-run it prefixed with KIT_PUSH_OK=1 " +
          "(PowerShell: $env:KIT_PUSH_OK=1; git push).",
      },
    }),
  );
  return true;
}

function filesFrom(input) {
  const files = new Set();
  for (const value of [input.file_path, input.path]) {
    if (typeof value === "string" && value.length > 0) files.add(value);
  }

  const patch = String(input.command ?? "");
  for (const match of patch.matchAll(
    /^\*\*\* (?:(?:Update|Add) File|Move to): (.+)$/gm,
  )) {
    files.add(match[1].trim());
  }

  return [...files];
}

function formatFiles(input, data) {
  const cwd = data.cwd || process.cwd();
  for (const file of filesFrom(input)) {
    const args = formatCommand(file, cwd);
    if (args) run(args, cwd);
  }
}

// Codex runs kit's Claude-worded skills: hooks/codex-context.md maps their terms.
function sessionContext() {
  const text = fs.readFileSync(path.join(__dirname, "codex-context.md"), "utf8");
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "SessionStart",
        additionalContext: text,
      },
    }),
  );
}

async function main() {
  let raw = "";
  for await (const chunk of process.stdin) raw += chunk;

  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return;
  }

  if (data.hook_event_name === "SessionStart") {
    sessionContext();
    return;
  }

  const input = data.tool_input ?? {};
  if (data.tool_name === "Bash") {
    denyPush(String(input.command ?? ""));
    return;
  }

  formatFiles(input, data);
}

if (require.main === module) main();

module.exports = { filesFrom };
