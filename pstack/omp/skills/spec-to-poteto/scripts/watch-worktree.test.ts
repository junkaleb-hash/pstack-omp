// End to end: the real entry script with a fake `tern`, in a temp git repo. No real panes are touched.
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const ENTRY = join(import.meta.dir, "watch-worktree.ts");

let dir: string;
let repo: string;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "watch-e2e-")));
  repo = join(dir, "repo");
  mkdirSync(repo);
  Bun.spawnSync(["git", "-C", repo, "init", "-q"]);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** A `tern` that reports an empty tab list, so every pane is missing. */
function fakeTern(): string {
  const bin = join(dir, "tern");
  writeFileSync(bin, '#!/bin/sh\necho \'{"sessions":[],"panes":[]}\'\n');
  chmodSync(bin, 0o755);
  return bin;
}

async function sleep(ms: number) {
  await new Promise((done) => setTimeout(done, ms));
}

async function waitFor(check: () => boolean, ms = 10_000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline && !check()) await sleep(50);
}

describe("watch-worktree.ts", () => {
  test("--detach with a main pane that is already gone leaves no stale pid file behind", async () => {
    const run = Bun.spawnSync(
      [process.execPath, ENTRY, "--detach", "--name", "e2e", "--worker-pane", "1", "--main-pane", "2", "--worktree", join(dir, "wt"), "--repo", repo],
      { env: { PATH: process.env.PATH ?? "", HOME: dir, TERN_BIN: fakeTern() }, stdout: "pipe", stderr: "pipe" },
    );
    expect(run.exitCode).toBe(0);
    const watchDir = join(repo, ".git", "poteto-watch");
    const stdout = run.stdout.toString();
    expect(stdout).toMatch(/^WATCH_PID=\d+\nWATCH_LOG=/);
    expect(stdout).toContain(`WATCH_LOG=${join(watchDir, "e2e.log")}\n`);

    const logFile = join(watchDir, "e2e.log");
    await waitFor(() => existsSync(logFile) && readFileSync(logFile, "utf8").includes("Watchdog exited."));
    const log = readFileSync(logFile, "utf8");
    expect(log).toContain("Main pane 2 is no longer live (missing); exiting.");
    // The child cleaned up its own record and the parent never wrote one: no dead pid is left to be reused.
    await waitFor(() => !existsSync(join(watchDir, "e2e.pid")), 3000);
    expect(existsSync(join(watchDir, "e2e.pid"))).toBe(false);
  });

  test("usage errors exit 2", () => {
    const run = Bun.spawnSync([process.execPath, ENTRY, "--bogus"], { stdout: "pipe", stderr: "pipe" });
    expect(run.exitCode).toBe(2);
    expect(run.stderr.toString()).toBe("watch-worktree: unknown flag --bogus\n");
  });
});
