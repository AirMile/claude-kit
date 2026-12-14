// Which command words are a check, and of what kind, pure: the runners flow knows by itself
// (flow-check.ts adds the ones AGENTS.md lists).

export type CheckKind = "test" | "static" | "build";

// Keep runner order: the first matching alternative supplies the kind.
const RUNNER: [CheckKind, string][] = [
  ["test", "vitest|jest|mocha|ava|pytest"],
  ["static", "tsc|vue-tsc|eslint|biome|ruff|mypy|pyright"],
  ["test", "phpunit|rspec|playwright\\s+test|cypress\\s+run"],
  ["test", "(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?(?:test|verify)(?::\\S+)?"],
  [
    "static",
    "(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?(?:check|lint|typecheck|type-check)(?::\\S+)?",
  ],
  ["build", "(?:npm|pnpm|yarn|bun)\\s+(?:run\\s+)?build(?::\\S+)?"],
  ["test", "bun\\s+test|cargo\\s+test"],
  ["static", "cargo\\s+(?:check|clippy)"],
  ["build", "cargo\\s+build"],
  ["test", "go\\s+test"],
  ["static", "go\\s+vet"],
  ["build", "go\\s+build"],
  ["test", "deno\\s+test"],
  ["static", "deno\\s+(?:check|lint)"],
  ["test", "make\\s+test"],
  ["static", "make\\s+(?:check|lint)"],
  ["test", "dotnet\\s+test|mvn\\s+(?:test|verify)"],
  ["static", "dotnet\\s+format|mvn\\s+(?:checkstyle:check|spotbugs:check)"],
  ["test", "\\.?/?gradlew?\\s+(?:test|check)"],
  ["static", "\\.?/?gradlew?\\s+(?:detekt|checkstyleMain|ktlintCheck)"],
  ["build", "\\.?/?gradlew?\\s+(?:build|assemble)"],
  ["test", "swift\\s+test|python3?\\s+-m\\s+(?:pytest|unittest)"],
  ["static", "python3?\\s+-m\\s+mypy"],
  ["test", "claude\\s+plugin\\s+test|node\\s+\\S*\\.test\\.[cm]?[jt]s"],
  ["test", "ng\\s+test"],
  // Node's built-in runner: flags (an operand only after import/require) before `--test`; -e/-p
  // never run it. The boundary is a lookahead: RUNNERS adds its own (?:\s|$).
  [
    "test",
    "node(?!(?:\\s+\\S+)*?\\s+(?:-h|--help|-v|--version|--v8-options|-c|--check|--completion-bash|--print-bash-completion|-e|--eval|-p|--print|-i|--interactive)(?=[\\s=]|$))(?:\\s+(?!--(?:eval|print|version|help|check)\\b)(?:--(?:import|require|loader|experimental-loader)(?:=\\S+|\\s+\\S+)|-r\\s+\\S+|--(?!(?:import|require|loader|experimental-loader)\\b)[\\w-]+(?:=\\S+)?))*\\s+--test(?=\\s|$)",
  ],
  ["static", "ng\\s+lint|phpstan|psalm|phpcs|golangci-lint|staticcheck"],
  ["build", "ng\\s+build|dotnet\\s+build|mvn\\s+compile"],
  ["build", "mvn\\s+(?:-D\\S+\\s+)*package"],
];
const RUNNERS = RUNNER.map(
  ([kind, source]) => [kind, new RegExp(`^(?:${source})(?:\\s|$)`)] as const,
);
const find = (command: string): CheckKind | undefined =>
  RUNNERS.find(([, pattern]) => pattern.test(command))?.[0];
// A virtualenv's own runner (`tools/.venv/bin/pytest`, `.venv/Scripts/pytest.exe`) is that runner.
const VENV = /^(?:\S*\/)?\.?venv\/(?:bin|Scripts)\/(\S+?)(?:\.exe)?(?=\s|$)/;
// `yarn vitest run` runs a binary without `exec`; `yarn add jest` is no check.
export const kindOf = (raw: string): CheckKind | undefined => {
  const command = raw.replace(VENV, "$1");
  return (
    find(command.replace(/^node\.exe(?=\s)/i, "node")) ??
    find(command.replace(/^yarn\s+/, ""))
  );
};
