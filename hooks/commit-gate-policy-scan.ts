// The commit gate's scan for a loosened check, pure: the rule is the verifier's ("A loosened
// check is a fail", agents/verifier.md § Rules); this is the part of it a staged diff shows
// without a model. A hit with no reason next to it holds the commit like missing verification.

export type Loosened = { file: string; line: number; what: string };

const TEST_FILE =
  /(?:^|\/)(?:tests?|__tests__|spec|e2e)\/|\.(?:test|spec)\.[cm]?[jt]sx?$|_test\.(?:go|py)$|(?:^|\/)test_\w+\.py$/;
const FOCUS_SKIP =
  /\b(?:it|test|describe|context|suite)\.(?:skip|only)\s*\(|\b(?:xit|xtest|xdescribe|fit|fdescribe)\s*\(|[{,]\s*(?:skip|only)\s*:\s*(?:true|['"`])/;
const SUPPRESS =
  /eslint-disable(?:-next-line|-line)?|@ts-(?:ignore|expect-error|nocheck)|fallow-ignore|biome-ignore|#\s*noqa\b|#\s*type:\s*ignore/;
const TEST_DECL = /^\s*(?:it|test)\s*\(/;
const ASSERTION = /\b(?:assert(?:\.\w+)?|expect)\s*\(/;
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

// A reason next to the hit: ` -- why` (eslint's own syntax, accepted after every directive), or
// words after a `@ts-` directive.
function reasoned(text: string, at: RegExpExecArray): boolean {
  const rest = text.slice(at.index + at[0].length);
  if (/(?:^|\s)--\s+\S{3,}/.test(rest)) return true;
  return (
    at[0].startsWith("@ts-") && /[A-Za-z]{3,}/.test(rest.replace(/^\W*/, ""))
  );
}

type Line = { file: string; line: number; text: string };

// The staged diff (`git diff --cached -M -U0`) as added and removed lines per file.
function parse(diff: string): { added: Line[]; removed: Line[] } {
  const added: Line[] = [];
  const removed: Line[] = [];
  let oldFile = "";
  let newFile = "";
  let oldLine = 0;
  let newLine = 0;
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("diff --git ")) [oldFile, newFile] = ["", ""];
    else if (raw.startsWith("--- ")) oldFile = raw.slice(4).replace(/^a\//, "");
    else if (raw.startsWith("+++ ")) newFile = raw.slice(4).replace(/^b\//, "");
    else if (raw.startsWith("@@")) {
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
  return { added, removed };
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
  const { added, removed } = parse(diff);
  const hits: Loosened[] = [];
  const hit = (l: Line, what: string) =>
    hits.push({ file: l.file, line: l.line, what });
  for (const l of added) {
    if (FOCUS_SKIP.test(l.text)) hit(l, "a skipped or focused test");
    const s = SUPPRESS.exec(l.text);
    if (s && !reasoned(l.text, s)) hit(l, `a new \`${s[0].trim()}\``);
    if (ESLINT_CONFIG.test(l.file) && RULE_OFF.test(l.text))
      hit(l, "a lint rule turned off or down");
  }
  // Removed tests and assertions count against added ones: a renamed or moved test is no loss.
  for (const [pattern, what] of [
    [TEST_DECL, "a removed test"],
    [ASSERTION, "a removed assertion"],
  ] as const) {
    const lost = removed.filter(
      (l) => TEST_FILE.test(l.file) && pattern.test(l.text),
    );
    const gained = added.filter(
      (l) => TEST_FILE.test(l.file) && pattern.test(l.text),
    );
    for (const l of lost.slice(gained.length)) hit(l, what);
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

// A reason in the commit message: a `Loosened: <why>` line.
export const messageReason = (command: string): boolean =>
  /(?:^|\n|-m\s*["']|["']\s*)\s*Loosened:\s*\S{3,}/.test(command);

// Why this commit should wait for its loosened checks, or undefined. The user's "skip verify"
// (the task's waiver) or a reason in the message lets it go.
export function loosenedBlock(
  hits: Loosened[],
  waived: boolean,
): string | undefined {
  if (!hits.length || waived) return undefined;
  const list = hits
    .slice(0, 5)
    .map((h) => `${h.file}:${h.line}, ${h.what}`)
    .join("; ");
  return (
    `kit commit gate: no loosened check (agents/verifier.md) — ${list}${hits.length > 5 ? `; +${hits.length - 5} more` : ""}. ` +
    "Undo it, put the reason next to it (` -- why`), or end the commit message with a `Loosened: <why>` line. " +
    'The user can say "skip verify" or run /commitgate off.'
  );
}
