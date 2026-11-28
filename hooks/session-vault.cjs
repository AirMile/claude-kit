#!/usr/bin/env node
/**
 * SessionStart: checks the project's Obsidian folder, its docs link and, when AGENTS.md
 * names a Todoist project, a view note on it. AGENTS.md in the session cwd names the
 * folder as: Obsidian folder `<abs or ~ path>`.
 * Silent when none is named or all is fine; otherwise one additionalContext line.
 * Never writes anything. Input: hook JSON on stdin ({ cwd }).
 */

const fs = require("fs");
const os = require("os");
const path = require("path");

const isUnc = (p) => /^[\\/]{2}/.test(p);

// Skips fenced blocks, so an example in a code block never counts.
function unfenced(agents) {
  let text = "";
  let fenced = false;
  for (const line of agents.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced) text += line + "\n";
  }
  return text;
}

function todoistProject(agents) {
  const m = unfenced(agents).match(/Todoist\s+project\s+`([^`]+)`/i);
  return m ? m[1].trim() : null;
}

function folderPath(agents) {
  const text = unfenced(agents);
  const m = text.match(/Obsidian\s+folder\s+`([^`]+)`/i);
  if (!m) return null;
  // A path wrapped over lines: no space after a separator, one space otherwise.
  const p = m[1]
    .replace(/([\\/])\s*\n\s*/g, "$1")
    .replace(/\s*\n\s*/g, " ")
    .trim();
  // No UNC/network paths: opening one at session start could leak Windows credentials.
  if (isUnc(p)) return null;
  const full = p.startsWith("~") ? path.join(os.homedir(), p.slice(1)) : p;
  return path.isAbsolute(full) && !isUnc(full) ? full : null;
}

function docsProblem(cwd, folder) {
  if (!fs.existsSync(path.join(cwd, "docs"))) return null;
  const link = path.join(folder, "docs");
  let st;
  try {
    st = fs.lstatSync(link);
  } catch (e) {
    // Only a missing entry counts; a folder we may not read says nothing.
    return e.code === "ENOENT" ? `docs link missing at ${link}` : null;
  }
  // Node reports a Windows junction as a symbolic link too.
  if (!st.isSymbolicLink()) return `${link} is a real folder, not a docs link`;
  try {
    if (!fs.statSync(link).isDirectory()) throw new Error();
  } catch {
    return `docs link at ${link} is broken`;
  }
  return null;
}

// Project names a Todoist filter names: `#Name` or `##Name`, a space or operator written as
// `\ ` ends nothing; an unescaped space or one of | & ! ( ) , ends the name.
function filterProjects(filter) {
  const raw = filter.trim();
  // A YAML double-quoted value writes one backslash as two.
  const f = /^".*"$/.test(raw)
    ? raw.slice(1, -1).replace(/\\\\/g, "\\")
    : raw.replace(/^'(.*)'$/, "$1");
  const names = [];
  for (let i = f.indexOf("#"); i >= 0; i = f.indexOf("#", i + 1)) {
    let j = i;
    while (f[j] === "#") j++;
    let name = "";
    for (; j < f.length; j++) {
      if (f[j] === "\\" && j + 1 < f.length) name += f[++j];
      else if (/[\s|&!(),]/.test(f[j])) break;
      else name += f[j];
    }
    if (name) names.push(name.toLowerCase());
    i = j - 1;
  }
  return names;
}

// true: a top-level note's ```todoist block filters on `project`; null: folder unreadable.
function hasView(folder, project) {
  const want = project.toLowerCase();
  let names;
  try {
    names = fs.readdirSync(folder).filter((n) => n.endsWith(".md"));
  } catch {
    return null;
  }
  for (const n of names) {
    let text;
    try {
      text = fs.readFileSync(path.join(folder, n), "utf8");
    } catch {
      continue;
    }
    for (const block of text.matchAll(/```todoist[^\n]*\n([\s\S]*?)```/g)) {
      const filter = block[1].match(/^\s*filter:\s*(.+)$/m);
      if (filter && filterProjects(filter[1]).includes(want)) return true;
    }
  }
  return false;
}

function problems(cwd, folder, project) {
  try {
    if (!fs.statSync(folder).isDirectory()) throw new Error();
  } catch {
    return [`Obsidian folder missing: ${folder}`];
  }
  const found = [];
  const docs = docsProblem(cwd, folder);
  if (docs) found.push(docs);
  if (project && hasView(folder, project) === false)
    found.push(
      `view note missing in ${folder} for Todoist project \`${project}\``,
    );
  return found;
}

function report(cwd) {
  let agents;
  try {
    agents = fs.readFileSync(path.join(cwd, "AGENTS.md"), "utf8");
  } catch {
    return null;
  }
  const folder = folderPath(agents);
  if (!folder) return null;
  const found = problems(cwd, folder, todoistProject(agents));
  return found.length
    ? `kit: ${found.join("; ")} (obsidian skill; offer, change nothing without the user's yes).`
    : null;
}

function main() {
  let input = "";
  try {
    input = fs.readFileSync(0, "utf8");
  } catch {}
  let cwd = process.cwd();
  try {
    cwd = JSON.parse(input).cwd || cwd;
  } catch {}
  const line = report(cwd);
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

if (require.main === module) main();
module.exports = {
  report,
  folderPath,
  problems,
  todoistProject,
  hasView,
  filterProjects,
};
