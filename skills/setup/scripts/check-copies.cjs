#!/usr/bin/env node
/**
 * Reports code that was copied since the default branch, in any language. Copied into a project
 * by kit's /setup; the project owns its copy.
 *
 *   node check-copies.cjs [--base <ref>] [--exclude <path>]...
 *
 * It counts how often the same run of code lines occurs, in the base commit and in the files as
 * they are now (uncommitted and new ones too), and reports only what occurs more often. So moved
 * code, renamed files and copies that were already there stay silent, also when such a copy was
 * edited the same way in all its places. Without --base it compares with the commit where this work
 * left the default branch. --exclude skips a file or folder, from the root of the repository.
 *
 * "new" marks each place in a file that holds the code more often than before. A finding is a hint,
 * never an error: exit 0 with or without findings, 2 when it could not check.
 */

const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const LINES = 10; // a copy is at least this many code lines in a row
// Somewhere in it such a run has this many characters without spaces and this many different
// lines: a table of equal rows or a list of short lines is no copy.
const LETTERS = 120;
const DISTINCT = 6;
const SHOWN = 20;
const MAX_BYTES = 1_000_000; // larger is generated or data

const CODE =
  /\.(?:rs|gd|gdshader|gdshaderinc|glsl|wgsl|hlsl|metal|mq4|mq5|mqh|py|go|java|kts?|swift|c|h|cc|cpp|cxx|hh|hpp|m|mm|cs|fs|php|rb|lua|dart|scala|exs?|zig|sh|ps1|[cm]?[jt]s|[jt]sx|vue|svelte)$/i;
const NOT_OURS =
  /(?:^|\/)(?:node_modules|vendor|third_party|dist|generated)\/|\.(?:min|generated|g|pb)\.\w+$/i;
const COMMENT = /^(?:\/\/|#|\/\*|\*\/|\*(?:\s|$)|--(?:\s|\[))/;
const IMPORT =
  /^(?:pub(?:\([^)]*\))?\s+)?(?:import|from|use|using|include|include_once|require|require_once|package|mod)\b/;

class CheckError extends Error {}

/** The lines that count as code, each with its line number: `[{ n, text }]`. */
function codeLines(source) {
  const found = [];
  let inComment = false;
  source.split("\n").forEach((raw, i) => {
    const text = raw.trim().replace(/\s+/g, " ");
    if (inComment) {
      inComment = !text.includes("*/");
      return;
    }
    if (text.startsWith("/*")) inComment = !text.includes("*/");
    // A line without a word (`}`, `);`) says nothing about a copy.
    if (!/\w{2}/.test(text) || COMMENT.test(text) || IMPORT.test(text)) return;
    found.push({ n: i + 1, text });
  });
  return found;
}

function hasBody(run) {
  const texts = run.split("\n");
  return (
    run.replace(/\s/g, "").length >= LETTERS && new Set(texts).size >= DISTINCT
  );
}

/** Where each run of LINES code lines occurs: key → `[{ file, at }]`, never overlapping itself. */
function indexRuns(files) {
  const index = new Map();
  const keys = new Map();
  for (const [file, lines] of files) {
    const own = [];
    for (let at = 0; at + LINES <= lines.length; at++) {
      const run = lines.slice(at, at + LINES);
      const key = run.map((line) => line.text).join("\n");
      own.push(key);
      const spots = index.get(key) ?? [];
      const last = spots.at(-1);
      if (last?.file === file && at < last.at + LINES) continue;
      spots.push({ file, at });
      index.set(key, spots);
    }
    keys.set(file, own);
  }
  return { index, keys };
}

/** How often each file is among these places. */
function perFile(spots) {
  const counts = new Map();
  for (const { file } of spots) counts.set(file, (counts.get(file) ?? 0) + 1);
  return counts;
}

/** How often each piece of three lines occurs in a file: piece → count. */
function pieces(lines) {
  const counts = new Map();
  for (let at = 0; at + 3 <= lines.length; at++) {
    const piece = pieceAt(lines, at);
    counts.set(piece, (counts.get(piece) ?? 0) + 1);
  }
  return counts;
}

/** `pieces` of one of these files, counted once. */
function perFilePieces(files) {
  const known = new Map();
  return (file) => {
    if (!known.has(file)) known.set(file, pieces(files.get(file) ?? []));
    return known.get(file);
  };
}

const pieceAt = (lines, at) =>
  lines
    .slice(at, at + 3)
    .map((line) => line.text)
    .join("\n");

const spotId = ({ file, at }, further = 0) => `${at + further} ${file}`;

/**
 * The copies in `now` that `base` had fewer of. Both map a path to its source text.
 * `[{ lines, places: [{ file, from, to, isNew }] }]`, the longest first.
 */
function newCopies(base, now) {
  const parse = (files) =>
    new Map([...files].map(([file, source]) => [file, codeLines(source)]));
  const lines = parse(now);
  const oldLines = parse(base);
  const before = indexRuns(oldLines).index;
  const oldPieces = perFilePieces(oldLines);
  const nowPieces = perFilePieces(lines);
  // An edit or a move leaves as many of a piece in the file as there were, a paste adds one.
  const wasThere = (file, piece) =>
    (oldPieces(file).get(piece) ?? 0) >= nowPieces(file).get(piece);
  const { index, keys } = indexRuns(lines);
  const extraOf = (key) =>
    key === undefined
      ? 0
      : index.get(key).length - Math.max(1, before.get(key)?.length ?? 0);

  const copies = [];
  const done = new Set();
  for (const [file, own] of keys) {
    for (let at = 0; at < own.length; at++) {
      const key = own[at];
      if (done.has(key) || extraOf(key) <= 0) continue;
      done.add(key);
      const spots = index.get(key);
      // These places, one line further, for as long as they stay equal; others may join in.
      let more = 1;
      for (; extraOf(own[at + more]) > 0; more++) {
        const next = index.get(own[at + more]);
        const there = new Set(next.map((s) => spotId(s)));
        if (!spots.every((s) => there.has(spotId(s, more)))) break;
        if (next.length === spots.length) done.add(own[at + more]);
      }
      const count = LINES + more - 1;
      const runs = own.slice(at, at + more);
      if (!runs.some(hasBody)) continue;
      const had = perFile(before.get(key) ?? []);
      const has = perFile(spots);
      const copied = lines.get(file).slice(at, at + count);
      if (!before.has(key) && isOldCopy(copied, has, wasThere)) {
        // A run in it that did stand somewhere now stands in more places: that part is a copy.
        for (const run of runs) if (before.has(run)) done.delete(run);
        continue;
      }
      copies.push({
        lines: count,
        places: spots.map((s) => ({
          file: s.file,
          from: lines.get(s.file)[s.at].n,
          to: lines.get(s.file)[s.at + count - 1].n,
          isNew: has.get(s.file) > (had.get(s.file) ?? 0),
        })),
      });
    }
  }
  return withoutRepeats(copies.sort((a, b) => b.lines - a.lines));
}

/**
 * An old copy, edited: three quarters of these lines were in all these files already, in pieces of
 * three or more. Loose lines prove nothing: files of one kind share many of those.
 */
function isOldCopy(copied, has, wasThere) {
  const old = new Set();
  for (let at = 0; at + 3 <= copied.length; at++) {
    const piece = pieceAt(copied, at);
    if ([...has.keys()].every((file) => wasThere(file, piece)))
      old.add(at).add(at + 1).add(at + 2);
  }
  return old.size >= copied.length * 0.75;
}

/** Drops a copy whose new places lie inside those of a longer one: the same news twice. */
function withoutRepeats(copies) {
  const told = new Map();
  return copies.filter(({ places }) => {
    const fresh = places.filter((p) => p.isNew);
    const known = fresh.every((p) =>
      told.get(p.file)?.some((t) => t.from <= p.from && t.to >= p.to),
    );
    if (known) return false;
    for (const p of fresh) {
      if (!told.has(p.file)) told.set(p.file, []);
      told.get(p.file).push(p);
    }
    return true;
  });
}

function git(args, { cwd, input, optional, warned } = {}) {
  const run = spawnSync("git", args, {
    cwd,
    input,
    maxBuffer: 1024 * 1024 * 1024,
  });
  if (run.status === 0) {
    const warning = run.stderr.toString().trim();
    if (warning) warned?.push(warning); // such as a folder it could not open
    return run.stdout;
  }
  if (optional) return undefined;
  const why = run.error?.message ?? run.stderr.toString().trim();
  throw new CheckError(`git ${args[0]} failed: ${why}`);
}

/** `{ tree, name }` of what to compare with. */
function findBase(root, wanted) {
  const line = (...args) =>
    git(args, { cwd: root, optional: true })?.toString().trim() || undefined;
  const commit = (ref) =>
    line("rev-parse", "--verify", "--quiet", "--end-of-options", ref);
  if (wanted !== undefined) {
    const tree = commit(`${wanted}^{tree}`);
    if (!tree) throw new CheckError(`--base ${wanted}: no such commit`);
    return { tree, name: wanted };
  }
  if (!commit("HEAD")) return { tree: undefined, name: "nothing: no commits yet" };
  for (const ref of ["origin/HEAD", "origin/main", "origin/master", "main", "master"]) {
    if (!commit(`${ref}^{commit}`)) continue;
    const fork = line("merge-base", "HEAD", ref);
    if (fork) return { tree: `${fork}^{tree}`, name: `${ref} at ${fork.slice(0, 7)}` };
    throw new CheckError(
      `${ref} shares no commit with this branch (shallow clone?): name a commit with --base`,
    );
  }
  return {
    tree: "HEAD^{tree}",
    name: "HEAD, uncommitted work only: no default branch found, name it with --base",
  };
}

/** The text of a file, or undefined when it is none. MetaEditor and PowerShell save UTF-16. */
function decode(bytes) {
  if (bytes.length > MAX_BYTES) return undefined;
  const mark = bytes.toString("latin1", 0, 2);
  if (mark === "\xff\xfe") return bytes.toString("utf16le", 2);
  if (mark === "\xfe\xff" && bytes.length % 2 === 0)
    return Buffer.from(bytes).swap16().toString("utf16le", 2);
  if (bytes.includes(0)) return undefined;
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return bytes.toString("latin1");
  }
}

const names = (out) => out.toString().split("\0").filter(Boolean);

/** The files in the base commit; the paths of those that are no text go into `skipped`. */
function filesOf(root, tree, wants, skipped) {
  if (!tree) return new Map();
  const blobs = names(git(["ls-tree", "-r", "-z", tree], { cwd: root }))
    .map((entry) => /^100\d+ blob (\S+)\t(.*)$/s.exec(entry))
    .filter((m) => m && wants(m[2]));
  if (!blobs.length) return new Map();
  const out = git(["cat-file", "--batch"], {
    cwd: root,
    input: blobs.map((m) => m[1]).join("\n") + "\n",
  });
  // Per blob: `<id> blob <size>\n<content>\n`.
  const files = new Map();
  let from = 0;
  for (const [, , file] of blobs) {
    const start = out.indexOf(10, from) + 1;
    const size = Number(out.toString("utf8", from, start).split(" ")[2]);
    if (!Number.isInteger(size)) throw new CheckError(`cannot read ${file} in the base`);
    const source = decode(out.subarray(start, start + size));
    if (source === undefined) skipped.add(file);
    else files.set(file, source);
    from = start + size + 1;
  }
  return files;
}

/** The same for the files as they are now; what git warns about goes into `warned`. */
function filesNow(root, wants, skipped, warned) {
  const listed = git(["ls-files", "-z", "-co", "--exclude-standard"], { cwd: root, warned });
  const files = new Map();
  for (const file of [...new Set(names(listed))].filter(wants).sort()) {
    const full = path.join(root, file);
    const stat = fs.lstatSync(full, { throwIfNoEntry: false }); // gone: deleted, not committed
    if (!stat?.isFile()) continue;
    const source =
      stat.size > MAX_BYTES ? undefined : decode(fs.readFileSync(full));
    if (source === undefined) skipped.add(file);
    else files.set(file, source);
  }
  return files;
}

function options(argv) {
  const found = { base: undefined, exclude: [] };
  for (let i = 0; i < argv.length; i += 2) {
    const [name, value] = [argv[i], argv[i + 1]];
    if (!["--base", "--exclude"].includes(name)) throw new CheckError(`unknown: ${name}`);
    if (!value) throw new CheckError(`${name} needs a value`);
    if (name === "--base") found.base = value;
    else found.exclude.push(value.replace(/\\/g, "/").replace(/^\.\/|\/+$/g, ""));
  }
  return found;
}

function report(copies, base, count, partly) {
  const against = `compared with ${base.name}; ${count} files`;
  if (!copies.length)
    return `No new copies${partly ? " in what could be read" : ""} (${against}).`;
  const blocks = copies.slice(0, SHOWN).map(({ lines, places }) =>
    [
      `${lines} lines, ${places.length} places`,
      ...places.map((p) => `  ${p.isNew ? "new" : "   "}  ${p.file}:${p.from}-${p.to}`),
    ].join("\n"),
  );
  if (copies.length > SHOWN) blocks.push(`and ${copies.length - SHOWN} more`);
  return [
    `${copies.length} new ${copies.length === 1 ? "copy" : "copies"} (${against})`,
    ...blocks,
    "A hint, not an error: share the code, unless the places must be able to change apart.",
  ].join("\n\n");
}

function main() {
  const { base: wanted, exclude } = options(process.argv.slice(2));
  const root = git(["rev-parse", "--show-toplevel"]).toString().replace(/\r?\n$/, "");
  const wants = (file) =>
    CODE.test(file) &&
    !NOT_OURS.test(file) &&
    !exclude.some((skip) => file === skip || file.startsWith(`${skip}/`));
  const skipped = new Set();
  const warned = [];
  const now = filesNow(root, wants, skipped, warned);
  if (!now.size) {
    const unread = [...skipped, ...warned].join(", ");
    throw new CheckError(`no code files found to check${unread && `; not read: ${unread}`}`);
  }
  const base = findBase(root, wanted);
  const before = filesOf(root, base.tree, wants, skipped);
  if (skipped.size)
    console.log(`Not checked (no text, or over 1 MB): ${[...skipped].sort().join(", ")}\n`);
  if (warned.length) console.log(`Not checked: ${warned.join("; ")}\n`);
  const partly = skipped.size + warned.length > 0;
  console.log(report(newCopies(before, now), base, now.size, partly));
}

if (require.main === module) {
  try {
    main();
  } catch (error) {
    // A file or git that cannot be read carries a code; anything else is a bug and shows its trace.
    if (!(error instanceof CheckError) && !error.code) throw error;
    console.error(`check-copies: ${error.message}`);
    process.exitCode = 2;
  }
}

module.exports = { codeLines, newCopies };
