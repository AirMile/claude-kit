import { commits } from "./commit-gate-policy";
import { plainCall, type Tok } from "./commit-gate-policy-only";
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

// Commands known to leave the shell in its folder. Any other name may move it: a function, an
// alias, a script read into it (`. ./enter.sh`), an `if` or loop, a name in quotes.
const STAYS = new Set(
  "cd git git.exe pwd true : set echo printf test [ [[ ls cat wc head tail grep rg sed awk sort uniq diff find jq date sleep mkdir touch rm cp mv tee chmod node npm npx pnpm yarn bun deno tsc eslint biome prettier vitest jest playwright claude gh python python3 pytest uv ruff mypy ruby bundle php composer go cargo swift xcodebuild dotnet mvn gradle make godot".split(
    " ",
  ),
);
// Every command in this part of a call is one, or a program by its path, and none runs in the
// background (that takes the whole list before it along).
const stays = (plain: string): boolean =>
  plain
    .replace(/\d*[<>]&(?:\d+|-)|&>>?|>\|/g, " ")
    .split(/&&|[;|\n]/)
    .every((part) => {
      const name = part
        .trim()
        .replace(/^(?:\w+=\S*\s+)+/, "")
        .split(/\s/)[0];
      return (
        !part.includes("&") &&
        (!name || STAYS.has(name) || /^~?[\w.@-]*\/[\w.@/-]+$/.test(name))
      );
    });

// The home folder a `~` stands for, only in a call the gate reads word for word, with commands
// before its last commit that leave the shell where it is; in any other it stays unread. `word`:
// for an argument of its own. `cd`: for the call's one `cd`, at its start.
export function homes(
  command: string,
  plain: string,
  home: string | undefined,
): { word?: string; cd?: string } {
  const end = commits(command).at(-1)?.at;
  if (!plainCall(command) || !stays(plain.slice(0, end))) return {};
  const word = homeIn(command, home);
  const cds = plain.match(/(?<![\w./-])(?:cd|pushd)(?![\w./-])/g) ?? [];
  // no `..`: after a symlink the shell and git go up to different folders
  const leads =
    /^\s*cd\s+[^\s;&|]+[ \t]*(?:&&|;|\n)/.test(plain) &&
    !/^[^;&|\n]*\.\./.test(command);
  return { word, cd: leads && cds.length === 1 ? word : undefined };
}

// A variable that makes git use another repo, worktree or index than its folder's.
const GIT_PLACE = /^["']?(GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR))=/;
const SETS = /^(?:export|declare|typeset|readonly|local)$/;
const LEADS = /^(?:\w+=.*|then|do|else|\{|!|command|builtin)$/s;
// The one a command sets for a commit: in front of it (`commitAt`: where its own arguments
// start, a message may name one), or, in another command, for the rest of the call (an
// `export` and the like, or nothing but assignments).
export function gitPlace(toks: Tok[], commitAt?: number): string | undefined {
  const places = (list: Tok[]) =>
    list.map((t) => GIT_PLACE.exec(t.text)?.[1]).find(Boolean);
  if (commitAt !== undefined)
    return places(toks.filter((t) => t.at < commitAt));
  const at = toks.findIndex((t) => !LEADS.test(t.text)); // the command's own name
  return at < 0 || SETS.test(toks[at]?.text ?? "") ? places(toks) : undefined;
}
