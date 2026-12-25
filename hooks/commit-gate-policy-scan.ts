// The commit gate's scan for a loosened check, pure: the rule is the verifier's ("A loosened
// check is a fail", agents/verifier.md § Rules); this is the part of it a staged diff shows
// without a model. A hit with no reason next to it holds the commit like missing verification.

import { isSource } from "./flow-policy";

export type Loosened = { file: string; line: number; what: string };

const TEST_FILE =
  /(?:^|\/)(?:tests?|__tests__|spec|e2e)\/|\.(?:test|spec)\.[cm]?[jt]sx?$|_test\.(?:go|py)$|(?:^|\/)test_\w+\.py$/;
// A skipped or focused test: `.skip`/`.only` anywhere in a chain (`test.skip.each`), x/f
// aliases, a `skip:` option, pytest/unittest marks, Go's `t.Skip`.
const FOCUS_SKIP =
  /\b(?:it|test|describe|context|suite|bench)(?:\.\w+)*\.(?:skip|only|skipIf)\b|\b(?:xit|xtest|xdescribe|fdescribe)\s*\(|[{,]\s*(?:skip|only)\s*:\s*(?:true|['"`])|@pytest\.mark\.(?:skip|skipif|xfail)\b|\bpytest\.skip\s*\(|@unittest\.(?:skip\w*|expectedFailure)\b|\bt\.Skip(?:Now|f)?\s*\(/;
// `fit(` is an everyday name elsewhere: only in JavaScript or TypeScript, as a call of its own.
const FIT = /(?<![.\w$])fit\s*\(/;
const JS_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/;
// The same, split over lines (a test file only): a chain that starts `.skip`, an option alone.
const FOCUS_SKIP_LINE =
  /^\s*\.(?:skip|only|skipIf)\b|^\s*(?:skip|only)\s*:\s*(?:true|['"`])/;
const SUPPRESS =
  /eslint-disable(?:-next-line|-line)?|@ts-(?:ignore|expect-error|nocheck)|fallow-ignore|biome-ignore|#\s*noqa\b|#\s*type:\s*ignore/;
const TEST_DECL =
  /^\s*(?:(?:it|test)(?:\.\w+)*\s*[(`]|func\s+(?:Test|Benchmark|Fuzz)\w*\s*\(|(?:async\s+)?def\s+test\w*\s*\(|#\[(?:\w+::)?test\])/;
const ASSERTION =
  /\b(?:(?:assert|require)(?:\.\w+)?|expect|self\.assert\w*|t\.(?:Error|Errorf|Fatal|Fatalf|Fail|FailNow)|assert(?:_eq|_ne)?!)\s*\(|^\s*assert\s/;
const CHECK_SCRIPT =
  /^\s*"((?:test|lint|typecheck|type-check|types|check|tsc|quality|security|verify)(?::[\w:-]+)?)"\s*:\s*"((?:[^"\\]|\\.)*)"/;
const WEAKER =
  /\|\|\s*(?:true|exit 0|:)|--passWithNoTests|--no-error-on-unmatched-pattern|--max-warnings[ =]\d*[1-9]|--quiet|--no-strict/;
const STRICT_FLAG =
  /^\s*"(strict\w*|no(?:Implicit|Unused|Unchecked|Fallthrough|Property)\w*|exactOptionalPropertyTypes)"\s*:\s*true/;
const TSCONFIG = /(?:^|\/)[jt]sconfig[\w.-]*\.json$/;
const ESLINT_CONFIG =
  /(?:^|\/)(?:eslint\.config\.[cm]?[jt]s|\.eslintrc(?:\.\w+)?)$/;
const RULE_OFF = /:\s*(?:\[\s*)?(?:["'](?:off|warn)["']|0\b)/;

// A reason with substance: three words or more, not a placeholder ("todo", "temp", "why").
export function substantial(reason: string): boolean {
  const text = reason.trim();
  if (
    /^(?:todo|fixme|tbd|xxx|wip|temp|later|why|reason|n\/?a|none|skip|test)\b/i.test(
      text,
    )
  )
    return false;
  return (text.match(/[A-Za-z][A-Za-z'-]+/g) ?? []).length >= 3;
}

// A reason next to the hit: ` -- why` (eslint's own syntax, accepted after every directive), or
// words after a `@ts-` directive.
function reasoned(text: string, at: RegExpExecArray): boolean {
  const rest = text.slice(at.index + at[0].length);
  const dash = /(?:^|\s)--\s+(.*)$/.exec(rest);
  if (dash && substantial(dash[1] ?? "")) return true;
  return at[0].startsWith("@ts-") && substantial(rest.replace(/^\W*/, ""));
}

type Line = { file: string; line: number; text: string };

const byFile = (lines: Line[]): Map<string, Line[]> => {
  const out = new Map<string, Line[]>();
  for (const l of lines) out.set(l.file, [...(out.get(l.file) ?? []), l]);
  return out;
};

// The name on a `---` or `+++` line: git ends one that holds a space with a tab, and quotes one
// with special characters.
const nameOf = (line: string): string =>
  line
    .slice(4)
    .replace(/\t$/, "")
    .replace(/^"(.*)"$/, "$1")
    .replace(/^[ab]\//, "");

// The staged diff (`git diff --cached -M -U0`) as added and removed lines per file.
function parse(diff: string): {
  added: Line[];
  removed: Line[];
  deleted: string[];
} {
  const added: Line[] = [];
  const removed: Line[] = [];
  const deleted: string[] = [];
  let oldFile = "";
  let newFile = "";
  let oldLine = 0;
  let newLine = 0;
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("diff --git ")) [oldFile, newFile] = ["", ""];
    else if (raw.startsWith("--- ")) oldFile = nameOf(raw);
    else if (raw.startsWith("+++ ")) {
      newFile = nameOf(raw);
      if (newFile === "/dev/null" && oldFile) deleted.push(oldFile);
    } else if (raw.startsWith("@@")) {
      const m = /^@@ -(\d+)(?:,\d+)? \+(\d+)/.exec(raw);
      oldLine = Number(m?.[1] ?? 0);
      newLine = Number(m?.[2] ?? 0);
    } else if (raw.startsWith("+") && newFile)
      added.push({ file: newFile, line: newLine++, text: raw.slice(1) });
    else if (raw.startsWith("-") && oldFile) {
      const file = newFile && newFile !== "/dev/null" ? newFile : oldFile;
      removed.push({ file, line: oldLine++, text: raw.slice(1) });
    } else if (raw.startsWith(" "))
      [oldLine, newLine] = [oldLine + 1, newLine + 1];
  }
  return { added, removed, deleted };
}

// A block comment opened and closed on added lines around lines the change kept: existing code
// commented out (`-U0` shows only the changed lines, so the kept ones are the gap).
function wrapped(added: Line[]): Line[] {
  const out: Line[] = [];
  for (const lines of byFile(added).values()) {
    const at = new Set(lines.map((l) => l.line));
    for (const open of lines) {
      if (!/\/\*(?!.*\*\/)/.test(open.text)) continue;
      const close = lines.find(
        (l) => l.line > open.line && /^(?!.*\/\*).*\*\//.test(l.text),
      );
      if (!close) continue;
      for (let n = open.line + 1; n < close.line; n++)
        if (!at.has(n)) {
          out.push(open);
          break;
        }
    }
  }
  return out;
}

const scripts = (lines: Line[]) =>
  new Map(
    lines
      .filter((l) => l.file.endsWith("package.json"))
      .flatMap((l) => {
        const m = CHECK_SCRIPT.exec(l.text);
        return m
          ? [[m[1] as string, { ...l, cmd: m[2] as string }] as const]
          : [];
      }),
  );

// A check script that ran less after the change: gone, weakened by a flag, or not the old
// command plus flags (another command, or paths appended that narrow it).
function weakerScript(before: string, after: string | undefined): boolean {
  if (after === undefined) return true;
  if (WEAKER.test(after) && !WEAKER.test(before)) return true;
  if (!after.startsWith(before)) return true;
  const extra = after.slice(before.length).trim();
  return extra !== "" && !extra.startsWith("-") && !extra.startsWith("&&");
}

// Every loosened check in the diff, in the order found.
export function loosenedChecks(diff: string): Loosened[] {
  const { added, removed, deleted } = parse(diff);
  const hits: Loosened[] = [];
  const hit = (l: Line, what: string) =>
    hits.push({ file: l.file, line: l.line, what });
  for (const l of added) {
    if (
      FOCUS_SKIP.test(l.text) ||
      (JS_FILE.test(l.file) && FIT.test(l.text)) ||
      (TEST_FILE.test(l.file) && FOCUS_SKIP_LINE.test(l.text))
    )
      hit(l, "a skipped or focused test");
    const s = SUPPRESS.exec(l.text);
    if (s && !reasoned(l.text, s)) hit(l, `a new \`${s[0].trim()}\``);
    if (ESLINT_CONFIG.test(l.file) && RULE_OFF.test(l.text))
      hit(l, "a lint rule turned off or down");
  }
  for (const l of wrapped(added.filter((a) => TEST_FILE.test(a.file))))
    hit(l, "a block comment around existing test code");
  for (const file of deleted.filter((f) => TEST_FILE.test(f)))
    hits.push({ file, line: 1, what: "a deleted test file" });
  // Removed tests and assertions count against added ones in the same file (a renamed file is
  // the same file under -M): a renamed or rewritten test is no loss.
  const kept = (l: Line) => TEST_FILE.test(l.file) && !deleted.includes(l.file);
  for (const [pattern, what] of [
    [TEST_DECL, "a removed test"],
    [ASSERTION, "a removed assertion"],
  ] as const) {
    const lost = removed.filter((l) => kept(l) && pattern.test(l.text));
    for (const [file, lines] of byFile(lost)) {
      const gained = added.filter(
        (l) => l.file === file && pattern.test(l.text),
      ).length;
      for (const l of lines.slice(gained)) hit(l, what);
    }
  }
  const after = scripts(added);
  for (const [name, b] of scripts(removed))
    if (weakerScript(b.cmd, after.get(name)?.cmd))
      hit(after.get(name) ?? b, `a weaker \`${name}\` script`);
  for (const l of removed) {
    const m = TSCONFIG.test(l.file) ? STRICT_FLAG.exec(l.text) : null;
    if (
      m &&
      !added.some(
        (a) => a.file === l.file && STRICT_FLAG.exec(a.text)?.[1] === m[1],
      )
    )
      hit(l, `\`${m[1]}\` turned off`);
  }
  return hits;
}

// A reason in a commit message (its text, not the Bash call): a `Loosened: <why>` line with
// substance.
export function messageReason(message: string): boolean {
  const m = /^[ \t]*Loosened:[ \t]*(.+)$/m.exec(message);
  return !!m && substantial(m[1] ?? "");
}

// Why this commit should wait for its loosened checks, or undefined. The user's "skip verify"
// (the task's waiver) or a reason in the message lets it go.
export function loosenedBlock(
  hits: Loosened[],
  waived: boolean,
  unread?: string, // the `-F` word of a message the gate could not read
): string | undefined {
  if (!hits.length || waived) return undefined;
  const list = hits
    .slice(0, 5)
    .map((h) => `${h.file}:${h.line}, ${h.what}`)
    .join("; ");
  return (
    `kit commit gate: no loosened check (agents/verifier.md) — ${list}${hits.length > 5 ? `; +${hits.length - 5} more` : ""}. ` +
    "Undo it, put the reason next to it (` -- why`, three words or more), or end the commit message with a " +
    "`Loosened: <why>` line. " +
    (unread
      ? `It could not read the message (\`-F ${unread}\`): use -m, a heredoc or the path of a file that exists. `
      : "") +
    'The user can send only "skip verify" or run /commitgate off.'
  );
}

// Why a commit is held when the gate cannot read what it takes in (fail closed).
export const unknownBlock = (why: string): string =>
  `kit commit gate: cannot see what this commit takes in (${why}), so it cannot scan it for a loosened check ` +
  "(agents/verifier.md). Stage in one Bash call and commit in the next. " +
  'The user can send only "skip verify" or run /commitgate off.';

// The paths a `diff --git` header names, on every split of it (a path may hold spaces, and git
// quotes one with special characters); undefined when no split has git's `x/` prefix on both
// sides (diff.noprefix and the like: the gate then holds).
const Q = String.raw`"((?:[^"\\]|\\.)*)"`;
function headerPaths(line: string): string[] | undefined {
  const rest = line.slice("diff --git ".length);
  const m =
    new RegExp(`^${Q} ${Q}$`).exec(rest) ??
    new RegExp(`^${Q} (.*)$`).exec(rest) ??
    new RegExp(`^(.*?) ${Q}$`).exec(rest);
  const splits: [string, string][] = m
    ? [[m[1] ?? "", m[2] ?? ""]]
    : [...rest.matchAll(/ (?=[a-z]\/)/g)].map((s) => [
        rest.slice(0, s.index),
        rest.slice((s.index ?? 0) + 1),
      ]);
  const paths = splits
    .filter((pair) => pair.every((p) => /^[a-z]\//.test(p)))
    .flatMap((pair) => pair.map((p) => p.slice(2)));
  return paths.length ? paths : undefined;
}

// Docs to the gate: flow's rule (flow-policy.ts `isSource`), narrowed and never widened, so the
// gate passes no more than flow treats as docs. A file that is not .md/.txt counts only in the
// root's docs/ or doc/ (flow takes any `docs/` folder, as a Next `app/docs/page.tsx`). Never
// docs: a check (a test path, evals/: graders are .md), the root AGENTS.md (§ Commands says
// which checks a task needs), and .txt/.md files a tool reads as config.
const DOC_TEXT = /\.(?:md|txt)$/i;
const ROOT_DOCS = /^docs?\//i;
const NOT_DOCS =
  /(?:^|\/)evals\/|^agents\.md$|(?:^|\/)(?:requirements[\w.-]*\.txt|cmakelists\.txt)$/i;
export function gateDocs(path: string): boolean {
  const p = path.replace(/\\/g, "/").replace(/^\.\//, "");
  if (isSource(p) || NOT_DOCS.test(p) || TEST_FILE.test(p)) return false;
  return DOC_TEXT.test(p) || ROOT_DOCS.test(p);
}

// A diff that touches docs only (`gateDocs`): such a commit carries no code for the open
// task's verification to vouch for. Empty, or a header it cannot read: not docs only, so the
// gate holds as before.
export function docsOnly(diff: string): boolean {
  const headers = diff.split("\n").filter((l) => l.startsWith("diff --git "));
  if (!headers.length) return false;
  return headers.every((h) => {
    const paths = headerPaths(h);
    return !!paths && paths.every(gateDocs);
  });
}
