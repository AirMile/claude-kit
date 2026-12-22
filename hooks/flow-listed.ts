import type { CheckKind } from "./flow-check";

// The commands AGENTS.md § Commands names and how a run is matched to one, pure. A command stays
// the same behind env assignments, `time`, a package runner, redirects, quotes and `npm run
// test` for `npm test` (a `cd x &&` is a segment of its own); other arguments make another one.
// A leaf: flow-check.ts and flow-required.ts both read it.

// `dir`: the folder its own `cd` names; the same command elsewhere is another one.
export type Listed = {
  command: string;
  key: string;
  kind: CheckKind;
  dir?: string;
};
// What a counted run of it is kept under, and how it reads.
export const idOf = (l: Listed): string =>
  l.dir ? `${l.dir}: ${l.key}` : l.key;
export const written = (l: Listed): string =>
  l.dir
    ? `cd ${/\s/.test(l.dir) ? `"${l.dir}"` : l.dir} && ${l.command}`
    : l.command;

// The folder a segment that is only a `cd` goes to.
export function cdTarget(segment: string): string | undefined {
  const to = /^\s*cd\s+("[^"]*"|'[^']*'|[^\s"']+)\s*$/.exec(segment)?.[1];
  return to?.replace(/^["']|["']$/g, "").replace(/^\.\/|(?<=.)\/+$/g, "");
}

export const norm = (path: string): string => {
  const parts: string[] = [];
  for (const part of path.replace(/\\/g, "/").split("/"))
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  return parts.join("/");
};
const ABSOLUTE = /^(?:[a-zA-Z]:)?[\\/]/;
// Where a `cd` to `to` leads from `dir`, as written in a line.
export const cdFrom = (dir: string | undefined, to: string): string =>
  dir === undefined || ABSOLUTE.test(to) ? to : `${dir}/${to}`;
// The listed commands a run in `folder` can be: each belongs in its file's folder (`root`), or
// the one its `cd` names. The same words elsewhere run something else (one package's tests).
export function inFolder(
  listed: readonly Listed[],
  root: string | undefined,
  folder: string | undefined,
): Listed[] {
  if (root === undefined || folder === undefined) return [];
  return listed.filter((l) => {
    const dir = l.dir ?? "";
    const home = ABSOLUTE.test(dir) ? dir : `${root}/${dir}`;
    return norm(folder) === norm(home);
  });
}

// A segment's own command, after `cd x &&`, env assignments, `time` and a package runner.
export const PREFIX =
  /^\s*(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*(?:time\s+)?(?:(?:npx|bunx|pnpx)(?:\s+(?:-p\s+\S+|--package(?:=|\s+)\S+|-\S+))*\s+|(?:pnpm|yarn|bun)\s+(?:exec|dlx)\s+|uv\s+run\s+|poetry\s+run\s+)?(?:(?:\.\/)?vendor\/bin\/|node_modules\/\.bin\/)?/;

export const QUOTED = /"(?:[^"\\]|\\.)*"|'[^']*'/g;
export const COMMENT = /(^|\s)#.*$/gm;
export const PIPE = /(?<!\|)\|(?!\|)/;
// The commands joined by &&, || or ;. Even entries are commands, odd ones the operators.
export const split = (command: string): string[] =>
  command.split(/(&&|\|\||;|\n)/);

// Quoted text swapped for a mark, so a separator or `>` inside it stays text.
function protect(command: string) {
  const held: string[] = [];
  const text = command
    .replace(/>\|/g, ">")
    .replace(QUOTED, (q) => `\0${held.push(q) - 1}\0`);
  const restore = (part: string) =>
    part.replace(/\0(\d+)\0/g, (_, i) => held[Number(i)] ?? "");
  return { text, restore };
}

// `command` split as flow-check.ts splits its blanked form, quoted text back in each part.
export function rawParts(command: string): string[] {
  const { text, restore } = protect(command);
  return split(text.replace(COMMENT, "$1")).map(restore);
}

const REDIRECT =
  /(?:(?<=^|\s)(?:&|\d+))?>>?&?\s*[^\s<>&|;]+|\d*<\s*[^\s<>&|;]+/g;
// `run` says nothing for these scripts; elsewhere it may (`npm audit`, yarn's own `check`).
const RUN =
  /^(?:(npm) run(?= test(?: |$))|(pnpm) run(?= (?:test|lint|typecheck|type-check|check|build|verify)(?::\S+)?(?: |$))|(yarn) run(?= (?:test|lint|typecheck|type-check|build|verify)(?::\S+)?(?: |$)))/;
const plain = (command: string): string =>
  command
    .replace(/["']/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(RUN, "$1$2$3");

// What one shell command is told apart by: its first pipe stage.
export function commandKey(segment: string): string {
  const { text, restore } = protect(segment);
  const own = (text.split(PIPE)[0] ?? "")
    .replace(REDIRECT, " ")
    .trim()
    .replace(PREFIX, "");
  return plain(restore(own));
}

// An argv run without a shell: nothing in it is shell syntax.
export const argvKey = (argv: readonly string[]): string =>
  plain(argv.join(" ").replace(PREFIX, ""));

const SEPARATOR = "(?:·|,|;|\\+|&|\\band\\b|\\ben\\b)";
const BEFORE = new RegExp(`^(?:\\s|${SEPARATOR})*$`);
const AFTER = new RegExp(`^\\s*(?:$|\\.|${SEPARATOR})`);

// The backticked commands of one line's value outside parentheses. `alone`: only a separator
// before it (back to the command before) and nothing but a separator after it, so it has no
// label (`e2e: …`) and no words about it. `opens`: the value begins with it.
export function lineCommands(value: string) {
  const pieces = value.split("`");
  const found: { code: string; before: string; after: string }[] = [];
  let depth = 0;
  let text = "";
  pieces.forEach((piece, i) => {
    if (i % 2 === 1 && i < pieces.length - 1) {
      if (depth) return;
      const last = found.at(-1);
      if (last) last.after = text;
      found.push({ code: piece.trim(), before: text, after: "" });
      text = "";
      return;
    }
    for (const c of piece)
      if (c === "(") depth++;
      else if (c === ")" && depth) depth--;
      else if (!depth) text += c;
  });
  const last = found.at(-1);
  if (last) last.after = text;
  return found.map((c, i) => ({
    code: c.code,
    opens: i === 0 && !c.before.trim(),
    alone: BEFORE.test(c.before) && AFTER.test(c.after),
  }));
}
