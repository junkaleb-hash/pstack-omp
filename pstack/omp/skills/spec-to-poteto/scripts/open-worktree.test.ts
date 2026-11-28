// open-worktree.sh must fail on a missing dependency before it creates a branch or a worktree.
import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SCRIPT = join(import.meta.dir, "open-worktree.sh");

let dir: string;
let repo: string;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "watch-open-")));
  repo = join(dir, "repo");
  mkdirSync(repo);
  Bun.spawnSync(["git", "-C", repo, "init", "-q"]);
  Bun.spawnSync(["git", "-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init"]);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A PATH holding only the named tools (resolved from the real PATH). */
function limitedPath(tools: string[]): string {
  const bin = join(dir, "bin");
  mkdirSync(bin);
  for (const tool of tools) {
    const real = Bun.which(tool);
    if (real) symlinkSync(real, join(bin, tool));
  }
  return bin;
}

test("missing tern and omp: exits 1 naming them, and creates no worktree or branch", () => {
  const run = Bun.spawnSync(["/bin/bash", SCRIPT, "--name", "feat", "--label", "x", "--", "do it"], {
    cwd: repo,
    env: { PATH: limitedPath(["git", "bun", "dirname"]), HOME: dir, TERN_PANE: "1" },
    stdout: "pipe",
    stderr: "pipe",
  });
  expect(run.exitCode).toBe(1);
  const message = run.stderr.toString();
  expect(message).toContain("missing required tools:");
  expect(message).toContain("tern");
  expect(message).toContain("omp");
  expect(existsSync(join(repo, "worktrees"))).toBe(false);
  expect(Bun.spawnSync(["git", "-C", repo, "branch", "--list", "feat"]).stdout.toString()).toBe("");
  const exclude = join(repo, ".git", "info", "exclude");
  expect(existsSync(exclude) ? readFileSync(exclude, "utf8") : "").not.toContain("/worktrees/");
});

test("usage errors still exit 2", () => {
  const run = Bun.spawnSync(["/bin/bash", SCRIPT, "--name", "feat"], { cwd: repo, stdout: "pipe", stderr: "pipe" });
  expect(run.exitCode).toBe(2);
});
