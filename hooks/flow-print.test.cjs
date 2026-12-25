// Regression test for worktreePrint (flow-store.ts) against real git: the mod tests' fake git
// has one file and no folders. Run: node hooks/flow-print.test.cjs
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const nodeModule = require("node:module");
const { spawnSync } = require("node:child_process");
const { pathToFileURL } = require("node:url");

if (!nodeModule.registerHooks || !process.features.typescript) {
  console.log("skipped: needs a Node that runs TypeScript (22.18 or newer)");
  process.exit(0);
}
// The mod's imports name no extension.
nodeModule.registerHooks({
  resolve(name, context, next) {
    try {
      return next(name, context);
    } catch (error) {
      if (!name.startsWith(".")) throw error;
      return next(`${name}.ts`, context);
    }
  },
});

const top = fs.mkdtempSync(path.join(os.tmpdir(), "kit-print-"));
const git = (...args) => {
  const r = spawnSync("git", args, { cwd: top, encoding: "utf8" });
  assert.strictEqual(r.status, 0, `git ${args.join(" ")}: ${r.stderr}`);
};
const put = (file, text) => {
  fs.mkdirSync(path.dirname(path.join(top, file)), { recursive: true });
  fs.writeFileSync(path.join(top, file), text);
};
// The engine calls the print makes, on the real thing.
const engine = (root) => ({
  session: { root: async () => root },
  process: {
    run: async ([cmd, ...args], { cwd, stdin }) => {
      const r = spawnSync(cmd, args, { cwd, input: stdin, encoding: "utf8" });
      return { exitCode: r.status, stdout: r.stdout, stderr: r.stderr };
    },
  },
});

(async () => {
  const { worktreePrint } = await import(
    pathToFileURL(path.join(__dirname, "flow-store.ts")).href
  );
  git("init", "-q");
  // The same name at the top and in the subfolder: a path read against the wrong one still opens.
  put("src/a.ts", "top\n");
  put("pkg/src/a.ts", "one\n");
  put("pkg/src/old.ts", "old\n");
  git("add", "-A");

  for (const [where, root, relative] of [
    ["the repo's top", top, "false"],
    ["a subfolder", path.join(top, "pkg"), "false"],
    ["a subfolder, diff.relative on", path.join(top, "pkg"), "true"],
  ]) {
    git("config", "diff.relative", relative);
    const print = () => worktreePrint(engine(root));
    const seen = new Set();
    // Each state gets a print of its own, and staging it changes nothing.
    const state = async (what) => {
      const loose = await print();
      assert.ok(loose, `${where}, ${what}: a print`);
      assert.ok(!seen.has(loose), `${where}, ${what}: a print of its own`);
      seen.add(loose);
      git("add", "-A");
      assert.strictEqual(await print(), loose, `${where}, ${what}: staged`);
    };
    put("pkg/src/a.ts", `two ${where}\n`);
    await state("an edited file");
    put("pkg/src/a.ts", `three ${where}\n`);
    await state("edited again");
    put(`pkg/src/new ${where}.ts`, "new\n");
    await state("a new file");
    fs.rmSync(path.join(top, "pkg/src/old.ts"));
    await state("a deleted file");
    put("pkg/src/old.ts", "old\n");
    git("add", "-A");
  }
  console.log("flow-print: all cases pass");
})()
  .catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  })
  .finally(() => fs.rmSync(top, { recursive: true, force: true }));
