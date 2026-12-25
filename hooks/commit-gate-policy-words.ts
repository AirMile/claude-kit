import type { Tok } from "./commit-gate-policy-only";
import { homeIn, tilde } from "./flow-dirs";

// The words of a Bash call as the shell passes them, pure: what commit-gate-policy-plan.ts reads
// a commit's folder, paths and message from.

// The words of one command, with their place in the command; quoted words read from the original.
export function words(
  command: string,
  plain: string,
  from: number,
  to: number,
): Tok[] {
  return [...plain.slice(from, to).matchAll(/\S+/g)].map((m) => {
    const at = from + (m.index ?? 0);
    return { text: command.slice(at, at + m[0].length), at };
  });
}

// A word as the shell passes it, a leading `~` as `home` when that is given; undefined when it is
// computed ($, `, any other ~).
export function unquote(word: string, home?: string): string | undefined {
  const at = tilde(word, home);
  let out = at?.home ?? "";
  for (const m of (at?.rest ?? word).matchAll(
    /'([^']*)'|"((?:[^"\\]|\\.)*)"|([^'"]+)/g,
  )) {
    if (m[1] !== undefined) out += m[1];
    else if (m[2] !== undefined) {
      if (/[$`]/.test(m[2])) return undefined;
      out += m[2].replace(/\\(.)/g, "$1");
    } else {
      if (/[$`~*?[]/.test(m[3] ?? "")) return undefined;
      out += m[3];
    }
  }
  return out;
}

// A message word: a `$(cat <<'EOF' … EOF)` body, else the word as written (quotes off).
export function messageText(word: string): string {
  const inner = /^"([\s\S]*)"$|^'([\s\S]*)'$/.exec(word);
  const body = inner ? (inner[1] ?? inner[2] ?? "") : word;
  const doc =
    /^\$\(\s*cat\s*<<-?\s*(['"]?)(\w+)\1[^\n]*\n([\s\S]*?)\n\s*\2\s*\)\s*$/.exec(
      body,
    );
  return doc ? (doc[3] ?? "") : body;
}

export const join = (dir: string | undefined, to: string): string =>
  !dir || to.startsWith("/") || /^[A-Za-z]:/.test(to) ? to : `${dir}/${to}`;

// The home folder for a word that is an argument of its own, and for a `cd`: only the call's one
// `cd`, at its start. Any other (in a subshell, after a pipe, undone by `popd`) may not be where
// the commit runs, so its `~` stays unread.
export function homes(
  command: string,
  plain: string,
  home: string | undefined,
): { word?: string; cd?: string } {
  const word = homeIn(command, home);
  const cds = plain.match(/(?<![\w./-])(?:cd|pushd|popd)(?![\w./-])/g) ?? [];
  const leads = /^\s*cd\s+\S+[ \t]*(?:&&|;|\n)/.test(plain);
  return { word, cd: leads && cds.length === 1 ? word : undefined };
}

// A variable that makes git use another repo, worktree or index than its folder's.
const GIT_PLACE = /^["']?(GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR))=/;
const SETS = /^(?:export|declare|typeset|readonly|local)$/;
// The one a command sets for a commit: in front of it (`commitAt`: where its own arguments
// start, a message may name one), or, in another command, for the rest of the call.
export function gitPlace(toks: Tok[], commitAt?: number): string | undefined {
  const all = toks.every((t) => /^\w+=/.test(t.text));
  let sets = all || commitAt !== undefined;
  for (const t of toks) {
    if (commitAt !== undefined && t.at >= commitAt) return undefined;
    const name = GIT_PLACE.exec(t.text)?.[1];
    if (name && sets) return name;
    sets ||= SETS.test(t.text);
  }
  return undefined;
}
