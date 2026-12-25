import { bare, commits } from "./commit-gate-policy";
import {
  cutClean,
  plainCall,
  plainOption,
  plainPath,
  unredirected,
} from "./commit-gate-policy-only";
import {
  gitPlace,
  homes,
  join,
  messageText,
  unquote,
  words,
} from "./commit-gate-policy-words";

// What the real commits in one Bash call will take in, pure: the gate reads it with read-only
// git before the call runs, so a `git add` earlier in the same call has not happened yet. A
// `git add` is predicted (its paths' worktree state); anything else that can change the index or
// the worktree before a commit leaves the gate unable to know, and it holds (fail closed).

// Where a commit's message comes from: its text (-m, a heredoc), a file (-F), or none it can read
// (`unread`: the `-F` word it names, for the hold's text).
export type Message =
  | { text: string }
  | { file: string }
  | { none: true; unread?: string };
// Tracked changes: the index only, every tracked change (`git diff HEAD`), or the index plus
// these paths' worktree state (`only`: those paths without the index, as `git commit <paths>`
// takes them). Untracked files the call adds: none, all, or under these paths.
export type ScanPlan = {
  dir?: string;
  tracked: "index" | "all" | string[];
  only?: true;
  untracked: "none" | "all" | string[];
  messages: Message[];
};

// git subcommands that change neither the index nor the worktree.
const READ_ONLY = new Set(
  "status diff log show rev-parse ls-files describe blame grep branch tag fetch push remote config shortlog reflog".split(
    " ",
  ),
);
// Other commands that write nothing (unless redirected).
const SAFE = new Set(
  "cd pushd popd pwd true : ls cat echo printf set export test [ wc head tail grep which".split(
    " ",
  ),
);
const WRAPPERS = new Set(["command", "time", "exec", "sudo", "nohup"]);
// Options of `git commit` that take the next word as their value.
const COMMIT_VALUE =
  /^(?:-[mFCct]|--(?:message|file|reuse-message|reedit-message|template|author|date|fixup|squash|cleanup|trailer))$/;

// What the real commits in `command` take in, or why the gate cannot know.
// `userHome`: what a `~` in front of a folder or message file stands for.
export function scanPlan(
  command: string,
  userHome?: string,
): ScanPlan | { unknown: string } {
  const plain = bare(command);
  const home = homes(command, plain, userHome);
  const real = commits(command).filter((c) => !c.dry);
  const last = real.at(-1);
  if (!last) return { unknown: "no commit in the call" };
  const tracked = new Set<string>();
  const untracked = new Set<string>();
  let allTracked = false;
  let allUntracked = false;
  let takesIndex = !plainCall(command); // some commit takes what is staged, or may
  const own = new Set<string>(); // the paths commits name
  let wrote = false; // a command that may write the worktree has run
  let writers = ""; // what those commands name, and any file another one writes to
  // Main never read a call with a `~`: its message file counts only while nothing was written.
  const tilde = home.word !== undefined && /(?:^|\s)~/.test(plain);
  let dir: string | undefined;
  let gitDir: string | undefined; // the folder of the commits (and adds)
  const messages: Message[] = [];
  const unknown = (why: string) => ({ unknown: why });

  const segs = [...plain.matchAll(/[^;&|\n]+/g)];
  for (const seg of segs) {
    const from = seg.index ?? 0;
    if (from > last.at) break;
    let toks = words(command, plain, from, from + seg[0].length);
    while (toks[0] && /^\(+$/.test(toks[0].text)) toks = toks.slice(1);
    if (toks[0]?.text.startsWith("("))
      toks[0] = { ...toks[0], text: toks[0].text.replace(/^\(+/, "") };
    const commit = real.find(
      (c) => c.at > from && c.at <= from + seg[0].length,
    );
    const place = gitPlace(toks, commit?.at);
    if (place)
      return unknown(
        `\`${place}=\` points git elsewhere; use \`git -C <folder>\``,
      );
    while (
      toks[0] &&
      (/^\w+=/.test(toks[0].text) || WRAPPERS.has(toks[0].text))
    )
      toks = toks.slice(1);
    const name = toks[0]?.text ?? "";
    // Into a file: `git log --output`, any `>` but one to /dev/null; stderr's takes no code along.
    const output = toks.find((t) =>
      /^--outp\w*(?:=|$)/.test(t.text.replace(/["'\\]/g, "")),
    );
    const redirect =
      !!output ||
      /(?<![>&])(?<!(?:^|\s)[02-9])>(?!\s*\/dev\/null|&)/.test(seg[0]);
    const runs = !SAFE.has(name) && !/^git(?:\.exe)?$/.test(name);
    // The message file may be among what it writes: any word of a program, else from `--output`
    // or the first `>` on (stderr's too, not `2>&1`, cut at its `&`).
    const to = from + seg[0].length;
    const into = `${seg[0]}${plain.slice(to, to + 2)}`.search(
      />(?!\s*\/dev\/null|&[\d-])/,
    );
    const earlier = writers !== "";
    if (runs || output) writers += `${command.slice(from, to)}\n`;
    else if (into >= 0) writers += `${command.slice(from + into, to)}\n`;
    if (name === "cd" || name === "pushd") {
      const to = toks[1] ? unquote(toks[1].text, home.cd) : undefined;
      if (to === undefined) return unknown("a `cd` to a folder it cannot read");
      dir = join(dir, to);
      continue;
    }
    if (name !== "git" && name !== "git.exe") {
      if (runs || redirect) wrote = true;
      continue;
    }
    // git [globals] <sub> args
    let i = 1;
    let here = dir;
    let elsewhere: string | undefined; // the option that points this command at another repo
    while (toks[i]?.text.startsWith("-")) {
      const t = toks[i]?.text ?? "";
      const place =
        t === "-c"
          ? /^["']?core\.worktree\b/i.exec(toks[i + 1]?.text ?? "")
          : /^--(?:git-dir|work-tree|namespace)(?==|$)/.exec(t);
      elsewhere ??= place?.[0];
      if (t === "-C" || t === "-c" || (place && !t.includes("="))) {
        if (t === "-C") {
          const dirWord = toks[i + 1]?.text;
          const to = dirWord ? unquote(dirWord, home.word) : undefined;
          if (to === undefined)
            return unknown("a `git -C` folder it cannot read");
          here = join(here, to); // git takes each -C from the one before
        }
        i += 2;
      } else i += 1;
    }
    const sub = toks[i]?.text ?? "";
    if (elsewhere && !READ_ONLY.has(sub))
      return unknown(`a \`git ${elsewhere}\``);
    let args = toks.slice(i + 1);
    if (sub === "commit" && commit) {
      if (gitDir !== undefined && gitDir !== (here ?? ""))
        return unknown("commits in two folders");
      gitDir = here ?? "";
      const msg: string[] = [];
      let file: string | undefined;
      let fileHome: string | undefined; // glued to its option, the shell keeps a `~` as it is
      let paths = false;
      let named = false; // it names paths
      // and nothing in it may bring the index along
      let sure = cutClean(seg[0], plain.slice(from + seg[0].length));
      args = unredirected(args);
      for (let k = 0; k < args.length; k++) {
        const t = args[k]?.text ?? "";
        const next = () => args[++k]?.text ?? "";
        if (t === "--") {
          paths = true;
          continue;
        }
        if (!paths && t.startsWith("--")) {
          const [flag, val] = t.split(/=(.*)/s);
          const takesValue = COMMIT_VALUE.test(flag ?? "");
          if (!takesValue && !plainOption(t)) sure = false;
          const v = val ?? (takesValue ? next() : undefined);
          if (flag === "--message" && v !== undefined) msg.push(messageText(v));
          else if (flag === "--file" && v !== undefined)
            [file, fileHome] = [v, val === undefined ? home.word : undefined];
          else if (flag === "--all") allTracked = true;
          else if (flag === "--pathspec-from-file")
            return unknown("a commit with --pathspec-from-file");
          continue;
        }
        if (!paths && /^-[A-Za-z]/.test(t)) {
          // A cluster such as -am: the first value-taking letter takes the rest or the next word.
          for (let j = 1; j < t.length; j++) {
            const c = t[j] ?? "";
            if (c === "a") allTracked = true;
            if (!"mFCct".includes(c) && !plainOption(`-${c}`)) sure = false;
            if ("mFCct".includes(c)) {
              const glued = t.slice(j + 1);
              const v = glued || next();
              if (c === "m") msg.push(messageText(v));
              if (c === "F")
                [file, fileHome] = [v, glued ? undefined : home.word];
              break;
            }
          }
          continue;
        }
        // A path: the commit takes its worktree state.
        const p = unquote(t);
        if (p === undefined) allTracked = true;
        else {
          tracked.add(p);
          own.add(p);
        }
        named = true;
        if (p === undefined || !plainPath(t, p)) sure = false;
        if (wrote)
          return unknown(
            "a command before the commit may change the files it takes",
          );
      }
      if (allTracked && wrote)
        return unknown(
          "a command before the commit may change the files it takes",
        );
      if (!named || !sure) takesIndex = true;
      if (file === "-") {
        // Only a heredoc this commit opens (its `<<` inside its own words), never a later command's.
        const doc = /<<-?\s*(['"]?)(\w+)\1[^\n]*\n([\s\S]*?)\n\s*\2\b/.exec(
          command.slice(from),
        );
        const opened = doc && (doc.index ?? 0) < seg[0].length;
        messages.push(
          opened ? { text: doc[3] ?? "" } : { none: true, unread: file },
        );
      } else if (file !== undefined) {
        const f = unquote(file, fileHome);
        // Written earlier in this call: what it holds now is not what the commit takes.
        const name = (f ?? "").split(/[\\/]/).at(-1) ?? "";
        const stale = (tilde && earlier) || (!!name && writers.includes(name));
        messages.push(
          f === undefined || stale ? { none: true, unread: file } : { file: f },
        );
      } else
        messages.push(msg.length ? { text: msg.join("\n\n") } : { none: true });
      continue;
    }
    if (sub === "commit" || READ_ONLY.has(sub)) {
      if (redirect) wrote = true;
      continue;
    }
    if (sub !== "add") return unknown(`a \`git ${sub}\` before the commit`);
    if (gitDir !== undefined && gitDir !== (here ?? ""))
      return unknown("an add in another folder");
    gitDir = here ?? "";
    if (wrote)
      return unknown(
        "a command before the `git add` may change what it stages",
      );
    let paths = false;
    for (const a of args) {
      const t = a.text;
      if (t === "--") paths = true;
      else if (!paths && /^(?:-A|--all|--no-ignore-removal)$/.test(t))
        allTracked = allUntracked = true;
      else if (!paths && /^(?:-u|--update)$/.test(t)) allTracked = true;
      else if (!paths && /^(?:-f|--force|--pathspec-from-file.*)$/.test(t))
        return unknown(`a \`git add ${t}\``);
      else if (!paths && /^(?:-n|--dry-run)$/.test(t)) break;
      else if (!paths && t.startsWith("-")) continue;
      else {
        const p = unquote(t);
        if (p === undefined || p === "." || p === ":/" || p === "*")
          allTracked = allUntracked = true;
        else {
          tracked.add(p);
          untracked.add(p);
        }
      }
    }
  }
  // Every commit names its paths: what else is staged (another session's work, an `add` in this
  // call) is in none of them. An added new file under a named path is.
  if (!takesIndex && messages.length === real.length)
    return {
      dir: gitDir || undefined,
      tracked: [...own],
      only: true,
      untracked: allUntracked
        ? [...own]
        : untracked.size
          ? [...untracked]
          : "none",
      messages,
    };
  return {
    dir: gitDir || undefined,
    tracked: allTracked ? "all" : tracked.size ? [...tracked] : "index",
    untracked: allUntracked ? "all" : untracked.size ? [...untracked] : "none",
    messages,
  };
}
