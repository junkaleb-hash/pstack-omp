import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createFileLogger,
  formatLogLine,
  isAlive,
  parsePid,
  removePidFileIfOwned,
  resolveWatchDir,
  stopExisting,
  watchPaths,
  writePidFile,
} from "./watch-files";

let dir: string;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "watch-files-")));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const git = (cwd: string, ...args: string[]) => Bun.spawnSync(["git", "-C", cwd, ...args], { stdout: "ignore", stderr: "ignore" });

describe("watch dir", () => {
  test("lives under the git common dir of --repo", () => {
    const repo = join(dir, "repo");
    mkdirSync(repo);
    git(repo, "init", "-q");
    expect(resolveWatchDir(repo)).toBe(join(repo, ".git", "poteto-watch"));
    const paths = watchPaths(repo, "demo");
    expect(paths.pidFile).toBe(join(repo, ".git", "poteto-watch", "demo.pid"));
    expect(paths.logFile).toBe(join(repo, ".git", "poteto-watch", "demo.log"));
  });

  test("a linked worktree shares the main checkout's watch dir", () => {
    const repo = join(dir, "repo");
    mkdirSync(repo);
    git(repo, "init", "-q");
    git(repo, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "init");
    git(repo, "worktree", "add", "-q", "-b", "feat", join(repo, "wt"));
    expect(resolveWatchDir(join(repo, "wt"))).toBe(join(repo, ".git", "poteto-watch"));
  });

  test("outside a repository it falls back to /tmp/poteto-watch", () => {
    expect(resolveWatchDir(dir)).toBe("/tmp/poteto-watch");
  });
});

describe("log lines", () => {
  test("format is [YYYY-MM-DD HH:MM:SS] message", () => {
    expect(formatLogLine(new Date(2026, 10, 28, 9, 5, 7), "hello")).toBe("[2026-11-28 09:05:07] hello\n");
  });
  test("the logger appends", () => {
    const file = join(dir, "x.log");
    const log = createFileLogger(file, () => new Date(2026, 0, 1, 0, 0, 0));
    log("a");
    log("b");
    expect(readFileSync(file, "utf8")).toBe("[2026-01-01 00:00:00] a\n[2026-01-01 00:00:00] b\n");
  });
});

describe("pid files", () => {
  test("parsePid accepts plain integers above 1 only", () => {
    expect(parsePid("123\n")).toBe(123);
    expect(parsePid("  77 ")).toBe(77);
    for (const bad of ["", "abc", "-5", "0", "1", "12 34", "1.5"]) expect(parsePid(bad)).toBeNull();
  });

  test("writePidFile writes '<pid>\\n' like the old script's echo", () => {
    const file = join(dir, "a.pid");
    writePidFile(file, 4321);
    expect(readFileSync(file, "utf8")).toBe("4321\n");
  });

  test("removePidFileIfOwned only removes its own pid", () => {
    const file = join(dir, "a.pid");
    writeFileSync(file, "4321\n");
    removePidFileIfOwned(file, 999);
    expect(existsSync(file)).toBe(true);
    removePidFileIfOwned(file, 4321);
    expect(existsSync(file)).toBe(false);
    removePidFileIfOwned(file, 4321);
  });
});

describe("stopExisting", () => {
  test("stops the process an old-format pid file names (bare pid and newline) and removes the file", async () => {
    const child = Bun.spawn(["/bin/sleep", "60"], { stdout: "ignore", stderr: "ignore" });
    const file = join(dir, "old.pid");
    // The old Bash script wrote `echo "$$"`: pid plus newline.
    writeFileSync(file, `${child.pid}\n`);
    expect(isAlive(child.pid)).toBe(true);
    await stopExisting(file);
    await child.exited;
    expect(isAlive(child.pid)).toBe(false);
    expect(existsSync(file)).toBe(false);
  });

  test("a child of the watchdog is signalled with it", async () => {
    // A shell that runs a sleep child: stopping the shell's pid must end the sleep too.
    const shell = Bun.spawn(["/bin/sh", "-c", "sleep 60 & wait"], { stdout: "ignore", stderr: "ignore" });
    await new Promise((done) => setTimeout(done, 300));
    const file = join(dir, "tree.pid");
    writeFileSync(file, String(shell.pid));
    await stopExisting(file);
    await shell.exited;
    expect(isAlive(shell.pid)).toBe(false);
    expect(existsSync(file)).toBe(false);
  });

  test("a stale pid file is just removed", async () => {
    const file = join(dir, "stale.pid");
    writeFileSync(file, "999999\n");
    await stopExisting(file);
    expect(existsSync(file)).toBe(false);
  });

  test("garbage in the pid file is removed without signalling anything", async () => {
    const file = join(dir, "bad.pid");
    writeFileSync(file, "not-a-pid");
    await stopExisting(file);
    expect(existsSync(file)).toBe(false);
  });

  test("its own pid is never killed", async () => {
    const file = join(dir, "self.pid");
    writeFileSync(file, `${process.pid}\n`);
    await stopExisting(file);
    expect(existsSync(file)).toBe(false);
    expect(isAlive(process.pid)).toBe(true);
  });

  test("a missing pid file is a no-op", async () => {
    await stopExisting(join(dir, "none.pid"));
  });

  test("a process that ignores SIGTERM is killed after the grace period", async () => {
    const child = Bun.spawn(["/bin/sh", "-c", "trap '' TERM; while :; do sleep 1; done"], { stdout: "ignore", stderr: "ignore" });
    await new Promise((done) => setTimeout(done, 200));
    const file = join(dir, "stubborn.pid");
    writeFileSync(file, String(child.pid));
    await stopExisting(file);
    await child.exited;
    expect(isAlive(child.pid)).toBe(false);
  }, 15000);
});
