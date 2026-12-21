import { bare, commits } from "./commit-gate-policy";

// Whether `git commit <paths>` surely takes those paths alone, pure: git then leaves the rest of
// the index out, and commit-gate-policy-plan.ts does too, so another session's staged work does
// not hold the commit. Any doubt counts the index in: scanned too much, never too little.

export type Tok = { text: string; at: number };

// The options of `git commit` that keep it so, one by one. Not -i or -p, and no abbreviation:
// the value of `--mess x` would read as a path.
const PLAIN_OPTION =
  /^(?:-[oqvnes]|--(?:only|quiet|verbose|(?:no-)?verify|(?:no-)?signoff|amend|no-edit|edit|allow-empty|allow-empty-message|no-gpg-sign))$/;
export const plainOption = (option: string): boolean =>
  PLAIN_OPTION.test(option);

// Words without their unquoted redirections (`2>&1` is cut at its `&`, see cutClean).
export function unredirected(toks: Tok[]): Tok[] {
  const out: Tok[] = [];
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (!t || /^\d*(?:>>?|<)$/.test(t.text)) k++;
    else if (!/^\d*[<>]/.test(t.text)) out.push(t);
  }
  return out;
}

// A path word that is one as written: no comment, subshell end or brace list, no pathspec magic
// (`:!x`), no quoted option (`'-m'`). `path`: the word as the shell passes it.
export const plainPath = (word: string, path: string): boolean =>
  !/[<>(){}#\\]/.test(word) && !/^[-:]/.test(path);

// The commit's words end where its segment (cut at `;`, `&`, `|`, a newline) does: a redirection
// holding a `&` or `|` goes on after the cut, and only its target may follow.
export const cutClean = (segment: string, after: string): boolean =>
  !(/[<>]$/.test(segment) || /^&>/.test(after)) ||
  /^&(?:\d+|-|>>?[ \t]*[^\s;&|<>]+)[ \t]*(?:[;|\n]|&&|$)/.test(after);

const word = (names: string) =>
  new RegExp(String.raw`(?<![\w.-])(?:${names})(?![\w./-])`, "g");
const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

// Every `git` in the call is one of these: another may be an alias of commit (`git ci`).
const KNOWN_GIT =
  /(?<![\w.-])git(?:\.exe)?(?:\s+-[cC]\s+\S+)*\s+(?:commit|add|status|diff|log|show|rev-parse|ls-files|branch|fetch|push)(?![\w./-])/g;

// The call is simple enough to read word for word, or the index counts: no escape, `$'…'` or
// comment (they shift the quotes), no here-string, no group or subshell (a `cd` in it ends with
// it), no word joined over a line end, no shell in a shell, no `GIT_…=`, no dry run, and no
// commit the gate does not see as one.
export function plainCall(command: string): boolean {
  const text = bare(command);
  return (
    !/[\\`(){}]|\$'|<<<|--dry-run|(?:^|\s)#|\bGIT_\w+=/.test(text) &&
    !/[^\s\\]\\\r?\n\S/.test(command) &&
    !word("eval|source|xargs|popd|(?:ba|da|z|k)?sh").test(text) &&
    count(text, word(String.raw`git(?:\.exe)?`)) === count(text, KNOWN_GIT) &&
    count(text, word("commit")) === commits(command).length
  );
}
