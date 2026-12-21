#!/usr/bin/env node
/**
 * Tests for the copy check that /setup puts into a project.
 * Usage: node skills/setup/scripts/check-copies.test.cjs
 */

const assert = require("assert");
const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const test = require("node:test");
const { codeLines, newCopies } = require("./check-copies.cjs");

const SCRIPT = path.join(__dirname, "check-copies.cjs");
// A block of n different code lines; another name gives other lines.
const code = (name, n = 14) =>
  Array.from({ length: n }, (_, i) => `let ${name}_${i} = compute(${name}, ${i});`);
const text = (...parts) => parts.flat().join("\n") + "\n";
const replaced = (lines, at, line) => lines.map((old, i) => (i === at ? line : old));
const files = (object) => new Map(Object.entries(object));
const places = (copies) =>
  copies.map((c) => c.places.map((p) => `${p.isNew ? "+" : ""}${p.file}:${p.from}-${p.to}`));

test("a copy added since the base is reported with both places, the new one marked", () => {
  const a = text(code("a"));
  const found = newCopies(files({ "a.rs": a }), files({ "a.rs": a, "b.rs": text(code("b"), code("a")) }));
  assert.deepStrictEqual(places(found), [["a.rs:1-14", "+b.rs:15-28"]]);
  assert.strictEqual(found[0].lines, 14);
});

test("a copy within one file counts", () => {
  const found = newCopies(
    files({ "a.rs": text(code("a")) }),
    files({ "a.rs": text(code("a"), code("b", 3), code("a")) }),
  );
  assert.deepStrictEqual(places(found), [["+a.rs:1-14", "+a.rs:18-31"]]);
});

test("old copies, moved code, renamed files and shifted lines stay silent", () => {
  const a = text(code("a"));
  const base = files({ "a.rs": a, "b.rs": a });
  assert.deepStrictEqual(newCopies(base, base), []);
  assert.deepStrictEqual(newCopies(base, files({ "a.rs": a, "moved/c.rs": a })), []);
  assert.deepStrictEqual(newCopies(base, files({ "a.rs": text(code("x"), code("a")), "b.rs": a })), []);
  assert.deepStrictEqual(newCopies(files({ "a.rs": a }), files({ "b.rs": a })), []);
});

test("an old copy that is edited or grows in all its places is not new", () => {
  const a = code("a");
  const base = files({ "a.rs": text(a), "b.rs": text(code("b"), a) });
  const now = (body, more = {}) => files({ "a.rs": text(body), "b.rs": text(code("b"), body), ...more });
  const edited = replaced(a, 6, "let other = something(else);");
  assert.deepStrictEqual(newCopies(base, now(edited)), []);
  assert.deepStrictEqual(newCopies(base, now([...a, ...code("c", 3)])), []);
  // Within one file the lines must have been there as often as they are now.
  const twice = (body) => files({ "a.rs": text(body, code("b"), body) });
  assert.deepStrictEqual(newCopies(twice(a), twice(edited)), []);
  assert.strictEqual(newCopies(files({ "a.rs": text(a) }), twice(edited)).length, 1);
  // Mostly new lines, or a place that had none of it, is news.
  assert.strictEqual(newCopies(base, now([...a, ...code("c", 20)])).length, 1);
  const part = files({ "a.rs": text(a.slice(0, 8)), "b.rs": text(a.slice(0, 8)) });
  assert.strictEqual(newCopies(part, files({ "a.rs": text(a), "b.rs": text(a) })).length, 1);
  assert.strictEqual(newCopies(base, now(edited, { "c.rs": text(edited) })).length, 1);
});

test("an old copy edited into what a third file had is told as that part, with the third file", () => {
  const a = code("a");
  const edited = replaced(a, 7, "let other = something(else);");
  const third = { "c.rs": text(edited.slice(3, 13), code("c")) };
  const both = (body) => files({ "a.rs": text(body), "b.rs": text(body), ...third });
  const found = newCopies(both(a), both(edited));
  assert.deepStrictEqual(places(found), [["+a.rs:4-13", "+b.rs:4-13", "c.rs:1-10"]]);
});

test("loose lines that a file already had do not hide a copy", () => {
  const a = code("a");
  const loose = a.slice(0, 9).flatMap((line, i) => [line, `other_${i}(${i});`]);
  const base = files({ "a.rs": text(a), "b.rs": text(a), "c.rs": text(loose) });
  const found = newCopies(base, new Map([...base, ["c.rs", text(loose, a)]]));
  assert.deepStrictEqual(places(found), [["a.rs:1-14", "b.rs:1-14", "+c.rs:19-32"]]);
  // Every line was in both files, never as this block.
  const spread = text(a.flatMap((line, i) => [line, `other_${i}(${i});`]));
  const both = (body) => files({ "a.rs": body, "b.rs": body.replaceAll("other", "another") });
  const joined = newCopies(both(spread), both(text(a)));
  assert.deepStrictEqual(places(joined), [["+a.rs:1-14", "+b.rs:1-14"]]);
});

test("a file that had a part of it still gets news of the whole copy", () => {
  const a = code("a");
  const own = code("own", 5);
  const base = files({ "a.rs": text(a), "b.rs": text(a), "c.rs": text(a.slice(0, 8), own) });
  const now = (body) => new Map([...base, ["c.rs", body]]);
  const pasted = newCopies(base, now(text(a.slice(0, 8), own, a)));
  assert.deepStrictEqual(places(pasted), [["a.rs:1-14", "b.rs:1-14", "+c.rs:14-27"]]);
  const finished = newCopies(base, now(text(a, own)));
  assert.deepStrictEqual(places(finished), [["a.rs:1-14", "b.rs:1-14", "+c.rs:1-14"]]);
  // Even one that had nearly all of it: the block stood in one place, now in two.
  const nearly = files({ "a.rs": text(a), "c.rs": text(a.slice(0, 9), a.slice(10), own) });
  const filled = newCopies(nearly, files({ "a.rs": text(a), "c.rs": text(a, own) }));
  assert.deepStrictEqual(places(filled), [["a.rs:1-14", "+c.rs:1-14"]]);
  // The same with its first line edited in both: the rest of the block still stood in one place.
  const edited = replaced(a, 0, "let other = something(else);");
  const both = newCopies(nearly, files({ "a.rs": text(edited), "c.rs": text(edited, own) }));
  assert.deepStrictEqual(places(both), [["a.rs:2-14", "+c.rs:2-14"]]);
  // Most of the lines were there, but once less; the tail has two places instead of three.
  const most = files({ "a.rs": text(a), "c.rs": text(a.slice(0, 12), own) });
  const again = newCopies(most, files({ "a.rs": text(a), "c.rs": text(a.slice(0, 12), own, a) }));
  assert.deepStrictEqual(places(again), [
    ["a.rs:1-12", "+c.rs:1-12", "+c.rs:18-29"],
    ["a.rs:4-14", "+c.rs:21-31"],
  ]);
});

test("a third place of an old copy is new", () => {
  const a = text(code("a"));
  const base = files({ "a.rs": a, "b.rs": a });
  const found = newCopies(base, files({ "a.rs": a, "b.rs": a, "c.rs": a }));
  assert.deepStrictEqual(places(found), [["a.rs:1-14", "b.rs:1-14", "+c.rs:1-14"]]);
});

test("spacing, comments, imports and brackets do not hide a copy", () => {
  const messy = code("a").flatMap((line, i) => [`\t  ${line.replace(" = ", "  =  ")}`, "", "// note", i % 2 ? "}" : "#[inline]"]);
  const found = newCopies(files({ "a.rs": text(code("a")) }), files({ "a.rs": text(code("a")), "b.rs": messy.join("\r\n") }));
  assert.strictEqual(found.length, 1);
  assert.strictEqual(found[0].lines, 14);
});

test("short runs, equal imports, licence headers and tables of equal rows are no copy", () => {
  const twice = (body) => newCopies(new Map(), files({ "a.rs": body, "b.rs": body }));
  assert.deepStrictEqual(twice(text(code("a", 9))), []);
  assert.strictEqual(twice(text(code("a", 10))).length, 1);
  assert.deepStrictEqual(twice(text(code("a").map((l) => `use ${l}`))), []);
  assert.deepStrictEqual(twice(text("/*", code("licence"), "*/")), []);
  assert.deepStrictEqual(twice(text(Array(30).fill("[wall, wall, floor, wall, wall, floor],"))), []);
  assert.deepStrictEqual(twice(text(Array.from({ length: 30 }, (_, i) => `x${i} = 1`))), []);
});

test("one new block that matches others over different lengths is told once", () => {
  const base = files({ "a.rs": text(code("a", 20)), "b.rs": text(code("a", 20).slice(4, 16)) });
  const found = newCopies(base, new Map([...base, ["c.rs", text(code("a", 20))]]));
  assert.strictEqual(found.length, 1);
  assert.ok(found[0].places.some((p) => p.file === "c.rs" && p.isNew));
});

test("a stretch of short lines does not cut one copy in two", () => {
  const short = Array.from({ length: 12 }, (_, i) => `ab${i % 4}`);
  const body = text(code("a"), short, code("b"));
  const found = newCopies(files({ "a.rs": body }), files({ "a.rs": body, "b.rs": body }));
  assert.deepStrictEqual(places(found), [["a.rs:1-40", "+b.rs:1-40"]]);
  const tail = text(code("a"), Array.from({ length: 60 }, (_, i) => `ab${i % 9}`));
  assert.strictEqual(newCopies(files({ "a.rs": tail }), files({ "a.rs": tail, "b.rs": tail })).length, 1);
});

test("a second source of the same new code is told when it covers other lines", () => {
  const all = code("a");
  const base = files({ "a.rs": text(all.slice(0, 10)), "b.rs": text(all.slice(4)) });
  const found = newCopies(base, new Map([...base, ["c.rs", text(all)]]));
  assert.deepStrictEqual(places(found).flat().sort(), ["+c.rs:1-10", "+c.rs:5-14", "a.rs:1-10", "b.rs:1-10"]);
});

test("line numbers are those of the file", () => {
  assert.deepStrictEqual(codeLines("// a\n\n  foo  bar\n/* b\nbaz\n*/\nqux\n"), [
    { n: 3, text: "foo bar" },
    { n: 7, text: "qux" },
  ]);
});

// The command itself, in a real repository.
function repo(check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit check copies "));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: os.devNull, GIT_CONFIG_NOSYSTEM: "1" };
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"]) delete env[key];
  const git = (...args) => {
    const run = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], { cwd: dir, env });
    assert.strictEqual(run.status, 0, `git ${args.join(" ")}: ${run.stderr}`);
  };
  const write = (name, body) => {
    fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    fs.writeFileSync(path.join(dir, name), body);
  };
  const commit = () => {
    git("add", "-A");
    git("commit", "-qm", "x");
  };
  const run = (...args) => {
    const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, env, encoding: "utf8" });
    return { status: r.status, out: r.stdout + r.stderr };
  };
  try {
    git("init", "-q", "-b", "main");
    check({ dir, git, write, commit, run });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("command: silent on a clean tree, reports an untracked copy and exits 0", () => {
  repo(({ write, commit, run }) => {
    write("src/é a.gd", text(code("a")));
    commit();
    assert.match(run().out, /^No new copies \(compared with main at \w{7}; 1 files\)\.$/m);
    write("src/b.gd", text(code("a")));
    const { status, out } = run();
    assert.strictEqual(status, 0);
    assert.match(out, /^1 new copy /);
    assert.match(out, /14 lines, 2 places\n  new  src\/b\.gd:1-14\n       src\/é a\.gd:1-14/);
  });
});

test("command: committed work on a branch still counts, --base picks another commit", () => {
  repo(({ git, write, commit, run }) => {
    write("a.gd", text(code("a")));
    commit();
    git("switch", "-qc", "feat/x");
    write("b.gd", text(code("a")));
    commit();
    assert.match(run().out, /1 new copy/);
    assert.match(run("--base", "HEAD").out, /No new copies \(compared with HEAD;/);
    git("switch", "-q", "--detach");
    assert.match(run().out, /1 new copy/);
  });
});

test("command: the remote's default branch wins over a local one", () => {
  repo(({ git, write, commit, run }) => {
    write("a.gd", text(code("a")));
    commit();
    git("update-ref", "refs/remotes/origin/main", "HEAD");
    write("b.gd", text(code("a")));
    commit();
    assert.match(run().out, /1 new copy \(compared with origin\/main at/);
  });
});

test("command: ignored, excluded and vendored files are left out, from a subfolder too", () => {
  repo(({ dir, write, commit, run }) => {
    write("src/a.gd", text(code("a")));
    write(".gitignore", "tmp/\n");
    commit();
    for (const name of ["tmp/b.gd", "vendor/b.gd", "ref/deep/b.gd", "notes.md"]) write(name, text(code("a")));
    assert.match(run().out, /1 new copy/);
    assert.match(run("--exclude", "ref/").out, /No new copies/);
    assert.match(run("--exclude", ".\\ref\\deep").out, /No new copies/);
    assert.match(run("--exclude", "re").out, /1 new copy/);
    const sub = spawnSync(process.execPath, [SCRIPT], { cwd: path.join(dir, "src"), encoding: "utf8" });
    assert.match(sub.stdout, /1 new copy/);
  });
});

test("command: a deleted file and a repository without commits are fine", () => {
  repo(({ dir, write, commit, run }) => {
    write("a.gd", text(code("a")));
    write("b.gd", text(code("a")));
    assert.match(run().out, /1 new copy \(compared with nothing: no commits yet/);
    commit();
    fs.rmSync(path.join(dir, "b.gd"));
    assert.deepStrictEqual(run().status, 0);
    assert.match(run().out, /No new copies/);
  });
});

test("command: UTF-16 files are read, what is no text or too large is named", () => {
  repo(({ dir, write, commit, run }) => {
    const wide = (body) => Buffer.from("\ufeff" + body, "utf16le");
    write("a.mq5", wide(text(code("a"))));
    write("c.py", text(code("c")));
    commit();
    write("b.mq5", text(code("a")));
    write("d.mq5", wide(text(code("a"))).swap16());
    assert.match(run().out, /14 lines, 3 places\n       a\.mq5:1-14\n  new  b\.mq5:1-14\n  new  d\.mq5:1-14/);
    assert.doesNotMatch(run().out, /Not checked/);
    write("raw.py", Buffer.from([1, 0, 2, 0]));
    write("big.py", "x".repeat(1_000_001));
    write("old.py", Buffer.from('s = "caf\xe9"\n', "latin1"));
    assert.match(run().out, /Not checked \(no text, or over 1 MB\): big\.py, raw\.py$/m);
    commit();
    write("big.py", "x = 1\n");
    fs.rmSync(path.join(dir, "raw.py"));
    assert.match(run("--base", "HEAD").out, /Not checked \(no text, or over 1 MB\): big\.py, raw\.py$/m);
    const one = ["--exclude", "a.mq5", "--exclude", "b.mq5", "--exclude", "c.py", "--exclude", "d.mq5", "--exclude", "old.py"];
    write("big.py", "x".repeat(1_000_001));
    assert.match(run(...one).out, /^check-copies: no code files found to check; not read: big\.py/);
  });
});

test("command: a base it can only guess at is never a clean result", () => {
  repo(({ git, write, commit, run }) => {
    write("a.gd", text(code("a")));
    commit();
    git("branch", "-m", "trunk");
    assert.match(run().out, /compared with HEAD, uncommitted work only: no default branch found, name it with --base/);
    // What a shallow clone looks like: the default branch is there, the shared commit is not.
    git("checkout", "-q", "--orphan", "other");
    write("b.gd", text(code("b")));
    commit();
    git("update-ref", "refs/remotes/origin/main", "trunk");
    const { status, out } = run();
    assert.strictEqual(status, 2);
    assert.match(out, /origin\/main shares no commit with this branch \(shallow clone\?\)/);
    assert.strictEqual(run("--base", "origin/main").status, 0);
  });
});

test("command: an unreadable file is exit 2", { skip: process.platform === "win32" || process.getuid() === 0 }, () => {
  repo(({ dir, write, run }) => {
    write("a.gd", text(code("a")));
    fs.chmodSync(path.join(dir, "a.gd"), 0);
    const { status, out } = run();
    assert.strictEqual(status, 2);
    assert.match(out, /^check-copies: .*a\.gd/);
    fs.chmodSync(path.join(dir, "a.gd"), 0o644);
    write("shut/b.gd", text(code("a")));
    fs.chmodSync(path.join(dir, "shut"), 0);
    const { stdout } = spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8" });
    fs.chmodSync(path.join(dir, "shut"), 0o755);
    assert.match(stdout, /^Not checked: .*shut.*\n\nNo new copies in what could be read \(/);
  });
});

test("command: old one-byte text keeps its letters apart", () => {
  repo(({ write, run }) => {
    const wrong = (letter) => Buffer.from(text(code("a").map((l) => `${l} // ${letter}`)), "latin1");
    write("a.mq4", wrong("\xe9"));
    write("b.mq4", wrong("\xe8"));
    assert.match(run().out, /No new copies/);
  });
});

test("command: what it cannot check is exit 2 with the reason, never a clean result", () => {
  repo(({ write, commit, run }) => {
    write("README.md", "x\n");
    commit();
    const cases = [
      [[], /no code files found/],
      [["--base", "nope"], /--base nope: no such commit/],
      [["--base"], /--base needs a value/],
      [["--al"], /unknown: --al/],
    ];
    for (const [args, reason] of cases) {
      if (args[1] === "nope") write("a.gd", text(code("a")));
      const { status, out } = run(...args);
      assert.strictEqual(status, 2, args.join(" "));
      assert.match(out, reason);
    }
  });
});
