// Flow's evidence, pure: which shell commands are checks (a test, typecheck, lint or build run,
// never a command that merely names one, like `echo test`), whether one passed (a pipe hides
// the exit code, so a piped check passes only when its output names no failure), and the
// worktree's fingerprint, a hash of what git shows changed (flow.ts runs git). A command
// AGENTS.md lists is a check too, with its line's kind (flow-listed.ts).

import {
  argvKey,
  commandKey,
  COMMENT,
  idOf,
  PIPE,
  PREFIX,
  QUOTED,
  rawParts,
  split,
  type Listed,
} from "./flow-listed";
import { kindOf, type CheckKind } from "./flow-runners";

export type { CheckKind };

const INFO_FLAG = /^--?(?:h|help|v|version|V)$/;

// Quoted strings and comments are text, not shell structure: `echo 'a && node --test'` runs no suite.
const blank = (command: string): string =>
  command
    .replace(/>\|/g, ">")
    // a string that starts with `-` keeps a marker: it may be a flag (`"--help"`); `"-!"` marks
    // an info flag (`"-h"`), which a forwarding runner hands on after its own `--`
    .replace(QUOTED, (q) =>
      q[1] !== "-" ? '""' : INFO_FLAG.test(q.slice(1, -1)) ? '"-!"' : '"-"',
    )
    .replace(COMMENT, "$1");

// A standalone `&` backgrounds a command, its status gone (`2>&1`, `&>f` and `&&` are not one).
const BACKGROUND = /(?<![&>|<])&(?![&>])/;
// An escaped separator is text, and a backslash-newline continues a line: neither is read here.
const ESCAPED = /\\[\s;&|#<>"'()$`]/;
// Syntax this reader does not follow (substitution, subshell, group, heredoc, a flag with a quote
// inside it): such a command gives no evidence, whatever it prints.
// Tested on the blanked command, so quoted text never counts; `substitutes` re-reads the double
// quotes, where `$(` and a backtick still substitute (single quotes are literal).
const EXOTIC = /`|\$\(|<<|[(){}]/;
const substitutes = (raw: string): boolean =>
  (raw.match(QUOTED) ?? []).some((q) => q[0] === '"' && /`|\$[({]/.test(q));
// A flag led or glued by a quote (`"--help"`, `--he"lp"`) hides an info flag from the whitelist.
// Node reads flags anywhere, so its whole command is guarded; any other runner's words after its
// own bare `--` belong to the script (`npm test -- -t "-x"`) and are not.
// Read on the check's own blanked segment, where a quoted flag shows as `"-"` and a glued one
// as `--he""`.
const QUOTED_FLAG = /["']-|(?:^|[\s\\])-[\w-]*["']/;
const NODE_OWN = /^(?:yarn\s+)?node(?:\.exe)?(?:\s|$)/i;
const BARE_DASHES = /\s--(?:\s|$)/;
// npm, yarn, pnpm and bun hand the words after their own `--` to the script's runner, which
// prints help and exits 0 for an info flag. Only a whole-word quoted one (`"-!"`) or a word with a
// quote glued after its dash run (`--he"lp"`) masks; partly quoted words (`"--"help`), unquoted
// info flags and other no-run flags (`--listTests`) are not followed (see the spec's Known gaps).
const FORWARDS = /^(?:npm|pnpm|yarn|bun)\s/;
const QUOTED_INFO = /"-!"|(?:^|\s)-[\w-]*["']/;
// A quote left after pairing has no partner: bash stops with a syntax error and runs nothing.
// (The quote regex in `blank` is quadratic on a very long run of escaped quotes: no linear claim.)
const UNPAIRED = /["']/;
// `set -o pipefail` makes a pipeline's status the failing stage's: the pipe hides nothing.
const PIPEFAIL = /^\s*set\s+(?:-\w+\s+)*-\w*o\s+pipefail\s*(?:;|&&|\n)/;
const SETS = /\b(?:set|shopt)\b/g;

// `; echo <word>=$?` or `; echo $?` at the end: the status of the command before it, printed.
const STATUS_ECHO = /;\s*echo\s+(?:(\w+)=)?\$\?\s*$/;
// The same in double quotes, where the shell fills in `$?` too, read as if unquoted: `blank`
// would empty it. Only as the command's last word; in single quotes it stays text.
const unquoteStatus = (raw: string): string =>
  raw.replace(QUOTED, (q, at: number) =>
    /^"(?:\w+=)?\$\?"$/.test(q) &&
    !raw.slice(at + q.length).trim() &&
    /;\s*echo\s+$/.test(raw.slice(0, at))
      ? q.slice(1, -1)
      : q,
  );

export type Check = {
  piped: boolean;
  kind: CheckKind;
  kinds: CheckKind[];
  masked?: true; // the exit status is hidden by `;`, `||` or a branch: never a pass
  status?: string; // the word the command echoes before its status ("" for a bare `echo $?`)
  // Only judged against listed commands: the keys of those that count, and whether the run holds
  // one check only (its output is then that check's).
  commands?: string[];
  solo?: boolean;
};

// Joined by && only, every recognised segment ran when it passed: all their kinds count (and
// all open on a failure, since the output may not say which). With `||`, `;` or a newline
// only the first check counts, and it counts as a result only through the trailing status echo
// (`; echo exit=$?`): any other `;`/`||` after it, or `||` before it, masks its status.
export function checkOf(
  typed: string,
  listed: readonly Listed[] = [],
): Check | undefined {
  const raw = unquoteStatus(typed);
  const command = blank(raw);
  const echo = STATUS_ECHO.exec(command);
  const body = echo ? command.slice(0, echo.index) : command;
  const all = !/\|\||;|\n/.test(body);
  const parts = split(body);
  const raws = listed.length ? rawParts(raw) : [];
  // The check a segment is: a listed command (its lines' kinds), else a known runner's.
  const segment = (i: number) => {
    const seg = (parts[i] ?? "").trim();
    const first = seg.split(PIPE)[0] ?? "";
    const own = first.replace(/(\S)(&?[<>])/g, "$1 $2").replace(PREFIX, "");
    const key = listed.length ? commandKey(raws[i] ?? "") : "";
    const hits = listed.filter((l) => l.key === key);
    const known = hits.length ? undefined : kindOf(own);
    const kinds = hits.length ? hits.map((l) => l.kind) : known ? [known] : [];
    return { seg, first, kinds, ids: hits.map(idOf) };
  };
  const found: CheckKind[] = [];
  const commands = new Set<string>();
  let piped = false;
  let masked = false;
  // A check's whole segment (its prefix too: `npx --ver"sion"`, `ADDOPTS="--x"`) and a shell
  // option setter (`set "-n"`); other commands (`echo "--- done ---"`) change nothing that runs.
  const quotedFlag = parts.some((p, i) => {
    if (i % 2 !== 0) return false;
    const own = p.trim().replace(PREFIX, "");
    if (!segment(i).kinds.length && !/^\s*(?:set|shopt)\s/.test(p))
      return false;
    if (NODE_OWN.test(own)) return QUOTED_FLAG.test(p);
    const t = p.trim();
    const [before = "", ...after] = own.split(BARE_DASHES);
    return (
      QUOTED_FLAG.test(t.slice(0, t.length - own.length) + before) ||
      (FORWARDS.test(own) && QUOTED_INFO.test(after.join(" ")))
    );
  });
  for (let i = 0; i < parts.length; i += 2) {
    const { seg, first, kinds, ids } = segment(i);
    if (!kinds.length) continue;
    found.push(...kinds);
    for (const id of ids) commands.add(id);
    piped ||=
      first.length < seg.length &&
      !(PIPEFAIL.test(command) && (command.match(SETS)?.length ?? 0) === 1);
    masked ||= parts.some(
      (p, j) =>
        (j < i &&
          p === "||" &&
          // a ";" or newline ends the list, unless it only continues an operator
          !parts
            .slice(j + 1, i)
            .some(
              (q, k) =>
                (q === ";" || q === "\n") &&
                parts.slice(j + 1, j + 1 + k).some((r) => r.trim()),
            )) ||
        (j > i &&
          j % 2 === 1 &&
          p !== "&&" &&
          parts.slice(j + 1).some((q) => q.trim())),
    );
    if (!all) break;
  }
  masked ||=
    BACKGROUND.test(command) ||
    ESCAPED.test(raw) ||
    EXOTIC.test(command) ||
    substitutes(raw) ||
    quotedFlag ||
    UNPAIRED.test(command.replace(/""|"-!?"/g, ""));
  const [kind] = found;
  if (!kind) return undefined;
  const check: Check = { piped, kind, kinds: [...new Set(found)] };
  if (masked) check.masked = true;
  else if (echo) {
    // a pipe's echoed status is its last stage's, not the check's
    if (piped) check.masked = true;
    else check.status = echo[1] ?? "";
  }
  if (listed.length) {
    check.commands = [...commands];
    check.solo =
      parts.filter((_, i) => i % 2 === 0 && segment(i).kinds.length).length ===
      1;
  }
  return check;
}

// An argv run without a shell (mcp__kit__run_task): its own command only, so `;` or `|` inside
// an argument never makes it a check.
export function checkKindOfArgv(
  argv: readonly string[],
): CheckKind | undefined {
  return kindOf(argv.join(" ").replace(PREFIX, ""));
}
export const isCheckArgv = (argv: readonly string[]): boolean =>
  checkKindOfArgv(argv) !== undefined;
// The same, judged against the listed commands too.
export function checkOfArgv(
  argv: readonly string[],
  listed: readonly Listed[] = [],
): { kinds: CheckKind[]; commands: string[]; solo: true } | undefined {
  const key = argvKey(argv);
  const hits = listed.filter((l) => l.key === key);
  const known = checkKindOfArgv(argv);
  const kinds = hits.length ? hits.map((l) => l.kind) : known ? [known] : [];
  return kinds.length
    ? {
        kinds: [...new Set(kinds)],
        commands: [...new Set(hits.map(idOf))],
        solo: true,
      }
    : undefined;
}

// Words a failing run prints; a count of zero ("0 failed") is not a failure.
const FAILED =
  /\b[1-9]\d* (?:failed|failing|errors?)\b|^\s*FAIL\b|\bFAILED\b|\bTests?:\s+\d+ failed|✗|✖|\berror TS\d+|\bError:|^#\s*fail\s+[1-9]/m;

// Claude Code adds this line under the output of a command that left the session's folder: the
// line above it is the command's last. One that ends on the status itself, and does not name the
// session's folder (`home`), is the run's own text with the echo glued to it, and stays.
const RESET = /(?:^|\r?\n)Shell cwd was reset to ([^\n]*)$/;
const statusOf = (check: Check): string =>
  `${check.status ? `${check.status}=` : ""}(\\d+)$`;
function ownLines(check: Check, output: string, home?: string): string[] {
  const text = output.trimEnd();
  const added = RESET.exec(text);
  const glued = added?.[1] !== home && new RegExp(statusOf(check)).test(text);
  const own = added && !glued ? text.slice(0, added.index).trimEnd() : text;
  return own.split(/\r?\n/);
}

// true: passed, false: failed, undefined: no evidence (a masked status, or an echo that shows
// none): the check is neither credited nor opened.
export function checkSettled(
  check: Check,
  isError: boolean,
  output: string,
  home?: string, // the session's folder after the run
): boolean | undefined {
  // A masked status proves no pass, but a pipe's own output can still show a failure.
  if (check.masked)
    return check.piped && FAILED.test(output) ? false : undefined;
  if (isError) return false;
  if (check.status !== undefined) {
    const last = ownLines(check, output, home).at(-1)?.trim() ?? "";
    const shown = new RegExp(`^${statusOf(check)}`).exec(last);
    return shown ? shown[1] === "0" : undefined;
  }
  // A pipe hides the status: failure words show a failure, their absence proves nothing.
  if (check.piped) return FAILED.test(output) ? false : undefined;
  return true;
}

// The output without the status line a `; echo <word>=$?` added: it is no failure signature.
export function withoutStatus(
  check: Check,
  output: string,
  home?: string,
): string {
  return check.status === undefined
    ? output
    : ownLines(check, output, home).slice(0, -1).join("\n");
}

export const checkPassed = (
  check: Check,
  isError: boolean,
  output: string,
): boolean => checkSettled(check, isError, output) === true;

// FNV-1a, 32 bits, as hex: enough to tell one worktree state from another.
export function hashText(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

// Docs and plain text never need a check: the gate looks at code only.
export const DOCS_PATHSPEC = [
  ":(exclude,glob)**/*.md",
  ":(exclude,glob)**/*.txt",
  ":(exclude)docs",
  ":(exclude)doc",
];
