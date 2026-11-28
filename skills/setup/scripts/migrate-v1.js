#!/usr/bin/env node
/**
 * Read a claude-config v1 `.project/` folder and print migration material as markdown:
 * open backlog items in full (from backlog.json), the product source, the project conventions,
 * the strongest learnings grouped by the directory they belong to, every link to CLAUDE.md
 * and what in `.project/` it did not read. Read-only: it writes nothing. The setup skill
 * decides what to keep. Exit 1 = no `.project/`, 2 = a JSON file there cannot be parsed.
 *
 * Usage: node migrate-v1.js [projectDir]
 */

const fs = require("fs");
const path = require("path");

// The skill keeps about 15 learnings; this leaves room to choose without flooding the chat.
const MAX_LEARNINGS = 60;

const root = path.resolve(process.argv[2] || ".");
const dir = path.join(root, ".project");

// A missing file is an empty source; one that does not parse would read as "nothing to
// migrate", so it stops the report instead.
// The same goes for a broken link or another shape than v1 wrote (`list` names the array).
function readJson(file, list) {
  const full = path.join(dir, file);
  if (!fs.lstatSync(full, { throwIfNoEntry: false })) return null;
  const stop = (why) => {
    console.error(`Cannot read .project/${file}: ${why}`);
    process.exit(2);
  };
  let data;
  try {
    data = JSON.parse(fs.readFileSync(full, "utf8"));
  } catch (err) {
    stop(err.message);
  }
  const isObject = data && typeof data === "object" && !Array.isArray(data);
  if (!isObject) stop("not a JSON object");
  if (data[list] != null && !Array.isArray(data[list]))
    stop(`"${list}" is not a list`);
  // An entry that is not an object carries nothing to migrate.
  if (data[list])
    data[list] = data[list].filter((item) => item && typeof item === "object");
  return data;
}

// Long enough for a whole v1 description; the backlog item is written from this line.
const MAX_DESCRIPTION = 2000;

function oneLine(text, max = 110) {
  const s = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  const first = s.split(/(?<=[.!?])\s/)[0];
  return first.length > max ? first.slice(0, max - 1) + "…" : first;
}

// Directory a learning belongs to: the deepest directory shared by all its paths.
function ownerDir(paths) {
  if (!Array.isArray(paths) || !paths.length) return ".";
  const parts = paths.map((p) =>
    path.dirname(path.posix.normalize(String(p))).split("/"),
  );
  const common = [];
  for (let i = 0; i < parts[0].length; i++) {
    const seg = parts[0][i];
    if (parts.every((p) => p[i] === seg)) common.push(seg);
    else break;
  }
  const d = common.join("/");
  return d && d !== "." ? d : ".";
}

if (!fs.existsSync(dir)) {
  console.error(`No .project/ in ${root}`);
  process.exit(1);
}

const out = [];

// Backlog
const backlog = readJson("backlog.json", "features");
const features = backlog?.features || [];
const done = features.filter(
  (f) => ["DONE", "shipped"].includes(f.status) || f.shipped,
);
const cancelled = features.filter(
  (f) => f.status === "CANCELLED" && !done.includes(f),
);
const open = features.filter(
  (f) => !done.includes(f) && !cancelled.includes(f),
);
const names = (list) => list.map((f) => f.name).join(", ") || "none";
out.push("## Backlog (from backlog.json, board order)", "");
for (const f of open) {
  const text = String(f.description || "")
    .replace(/\s+/g, " ")
    .trim();
  const cut = text.length > MAX_DESCRIPTION;
  const after = [].concat(f.dependencies ?? []);
  const meta = [
    f.status === "DOING" && "was in progress in v1",
    f.phase && `phase ${f.phase}`,
    after.length && `after ${after.join(", ")}`,
    f.risk != null && `risk ${f.risk}`,
    cut && "cut: .project/backlog.json",
  ].filter(Boolean);
  const shown = cut ? `${text.slice(0, MAX_DESCRIPTION)}…` : text;
  out.push(
    `- ${f.name} · ${shown}${meta.length ? ` (${meta.join(" · ")})` : ""}`,
  );
}
if (!open.length) out.push("(no open items)");
out.push(
  "",
  `Done in v1 (not archived): ${names(done)}`,
  `Cancelled in v1 (not migrated): ${names(cancelled)}`,
  "",
);

// Product
const seedFile = path.join(dir, "project-seed.md");
out.push("## Product source (docs/product.md)", "");
if (fs.existsSync(seedFile)) {
  const lines = fs.readFileSync(seedFile, "utf8").split("\n").length;
  out.push(
    `.project/project-seed.md (${lines} lines): condense into docs/product.md`,
  );
} else {
  out.push("none (no .project/project-seed.md)");
}
out.push("");

// Conventions, as written. The fence keeps their headings inside this section; one tilde
// longer than any run in the file, so the file cannot close it.
const conventionsFile = path.join(dir, "conventions.md");
let conventions = "";
if (fs.existsSync(conventionsFile)) {
  const text = fs.readFileSync(conventionsFile, "utf8").trimEnd();
  // The first marker is the file's own status; later mentions are text.
  const status = text.match(/<!--\s*conventions-status:\s*(\w+)/)?.[1];
  if (text && status !== "none") {
    const runs = (text.match(/~+/g) || []).map((run) => run.length);
    const fence = "~".repeat(Math.max(2, ...runs) + 1);
    conventions = `${fence}markdown\n${text}\n${fence}`;
  }
}
out.push("## Conventions (.project/conventions.md)", "");
out.push(conventions || "none", "");

// Learnings
const ctx = readJson("project-context.json", "learnings");
const learnings = ctx?.learnings || [];
const product = learnings.filter(
  (l) => ownerDir(l.paths).split("/")[0] !== ".project",
);
const rank = (l) => (l.type === "pitfall" ? 1 : 0);
const shown = [...product]
  .sort(
    (a, b) =>
      rank(b) - rank(a) ||
      String(b.date || "").localeCompare(String(a.date || "")),
  )
  .slice(0, MAX_LEARNINGS);
const groups = {};
for (const l of shown) {
  const d = ownerDir(l.paths);
  (groups[d] ||= []).push(l);
}
out.push(`## Learnings (${learnings.length}), grouped by target AGENTS.md`, "");
const left = [];
if (shown.length < product.length)
  left.push(
    `${product.length - shown.length} omitted (pitfalls first, then newest)`,
  );
if (product.length < learnings.length)
  left.push(`${learnings.length - product.length} about v1 tooling left out`);
if (left.length) out.push(`${left.join(" · ")}.`, "");
for (const d of Object.keys(groups).sort()) {
  const gone = d !== "." && !fs.existsSync(path.join(root, d));
  const note = gone
    ? " (dir no longer exists: place where that code lives now)"
    : "";
  out.push(`### ${d === "." ? "AGENTS.md (root)" : `${d}/AGENTS.md`}${note}`);
  for (const l of groups[d])
    out.push(`- [${l.type || "note"}] ${oneLine(l.summary, 220)}`);
  out.push("");
}

// CLAUDE.md
const claudeMd = path.join(root, "CLAUDE.md");
out.push("## CLAUDE.md", "");
if (fs.existsSync(claudeMd)) {
  const text = fs.readFileSync(claudeMd, "utf8");
  const isLink = fs.lstatSync(claudeMd).isSymbolicLink();
  const generated = text.includes("GENERATED BY /setup");
  const headings = text.match(/^## .+$/gm) || [];
  out.push(
    `${text.split("\n").length} lines${isLink ? ", symlink" : ""}${generated ? ", v1-generated" : ""}`,
    `sections: ${headings.map((h) => h.slice(3)).join(" | ") || "none"}`,
  );
} else {
  out.push("none");
}
const agentsMd = path.join(root, "AGENTS.md");
if (fs.existsSync(agentsMd) && fs.lstatSync(agentsMd).isSymbolicLink()) {
  out.push(
    `AGENTS.md is a symlink → ${fs.readlinkSync(agentsMd)} (replace with a real file)`,
  );
}
// Other names for the same file (CODEX.md, GEMINI.md, .cursorrules; AGENTS.md has its own
// line above): deleting CLAUDE.md would leave each pointing at nothing.
if (fs.existsSync(claudeMd)) {
  const target = fs.realpathSync(claudeMd);
  const links = fs
    .readdirSync(root)
    .filter((name) => {
      const file = path.join(root, name);
      if (
        ["CLAUDE.md", "AGENTS.md"].includes(name) ||
        !fs.lstatSync(file).isSymbolicLink()
      )
        return false;
      try {
        return fs.realpathSync(file) === target;
      } catch {
        return false;
      }
    })
    .sort();
  if (links.length)
    out.push(
      `also links to it: ${links.join(", ")} (point each at AGENTS.md before CLAUDE.md goes)`,
    );
}

// What stays behind only in .project/ (usually gitignored), so the user knows before deleting.
const READ = [
  "backlog.json",
  "conventions.md",
  "project-context.json",
  "project-seed.md",
];
const isDir = (name) =>
  fs.statSync(path.join(dir, name), { throwIfNoEntry: false })?.isDirectory();
const unread = fs
  .readdirSync(dir)
  .filter((name) => !READ.includes(name))
  .filter((name) => !isDir(name) || fs.readdirSync(path.join(dir, name)).length)
  .map((name) => (isDir(name) ? `${name}/` : name))
  .sort();
// Keys beside the list each file was read for (v1 kept plan notes and decisions there).
const otherKeys = (data, list) =>
  Object.keys(data || {})
    .filter((key) => ![list, "schemaVersion"].includes(key))
    .sort();
const backlogKeys = otherKeys(backlog, "features");
const contextKeys = otherKeys(ctx, "learnings");
const rest = [
  unread.length && `.project/: ${unread.join(", ")}`,
  backlogKeys.length && `backlog.json: ${backlogKeys.join(", ")}`,
  contextKeys.length && `project-context.json: ${contextKeys.join(", ")}`,
].filter(Boolean);
if (rest.length) out.push("", "## Not in this report", "", rest.join(" · "));

console.log(out.join("\n"));
