import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fakeTern, fixture, LIVE } from "./__fixtures__/load";
import { runCli, type CliContext } from "./run";
import type { WatchConfig } from "./types";
import { isAlive } from "./watch-files";

let dir: string;
let repo: string;
beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "watch-run-")));
  repo = join(dir, "repo");
  mkdirSync(repo);
  Bun.spawnSync(["git", "-C", repo, "init", "-q"]);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function context(overrides: Partial<CliContext> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const ctx: CliContext = {
    env: {},
    cwd: repo,
    home: dir,
    entryPath: "/entry/watch-worktree.ts",
    execPath: "/bin/bun",
    stdout: (t) => void out.push(t),
    stderr: (t) => void err.push(t),
    findTern: () => "/bin/tern",
    nowSec: () => 5000,
    ...overrides,
  };
  return { ctx, out, err };
}

describe("exit codes and messages", () => {
  test("unknown flag: 2", async () => {
    const { ctx, err } = context();
    expect(await runCli(["--nope"], ctx)).toBe(2);
    expect(err.join("")).toBe("watch-worktree: unknown flag --nope\n");
  });

  test("--help prints usage and exits 0", async () => {
    const { ctx, out } = context();
    expect(await runCli(["--help"], ctx)).toBe(0);
    expect(out.join("")).toContain("--check-once");
  });

  test("--stop without --name: 2", async () => {
    const { ctx, err } = context();
    expect(await runCli(["--stop"], ctx)).toBe(2);
    expect(err.join("")).toBe("watch-worktree: --stop requires --name\n");
  });

  test("tern not in PATH: 1", async () => {
    const { ctx, err } = context({ findTern: () => null });
    expect(await runCli(["--worker-pane", "12"], ctx)).toBe(1);
    expect(err.join("")).toBe("watch-worktree: tern not found in PATH\n");
  });

  test("TERN_BIN overrides the PATH lookup", async () => {
    const { ctx, err } = context({ findTern: () => null, env: { TERN_BIN: "/custom/tern" } });
    expect(await runCli([], ctx)).toBe(2);
    expect(err.join("")).toBe("watch-worktree: --worker-pane is required\n");
  });

  test("--worker-pane is required: 2", async () => {
    const { ctx, err } = context();
    expect(await runCli(["--name", "demo"], ctx)).toBe(2);
    expect(err.join("")).toBe("watch-worktree: --worker-pane is required\n");
  });

  test("run mode needs --name, --main-pane and --worktree: 2", async () => {
    const { ctx, err } = context();
    expect(await runCli(["--worker-pane", "12", "--name", "demo", "--main-pane", "10"], ctx)).toBe(2);
    expect(err.join("")).toBe("watch-worktree: --name, --worker-pane, --main-pane, and --worktree are required\n");
  });
});

describe("--stop", () => {
  test("stops a watchdog started by the old Bash script (pid file with a bare pid) and removes the pid file", async () => {
    const child = Bun.spawn(["/bin/sleep", "60"], { stdout: "ignore", stderr: "ignore" });
    const watchDir = join(repo, ".git", "poteto-watch");
    mkdirSync(watchDir, { recursive: true });
    writeFileSync(join(watchDir, "demo.pid"), `${child.pid}\n`);
    const { ctx } = context();
    expect(await runCli(["--stop", "--name", "demo", "--repo", repo], ctx)).toBe(0);
    await child.exited;
    expect(isAlive(child.pid)).toBe(false);
    expect(existsSync(join(watchDir, "demo.pid"))).toBe(false);
  });

  test("an unknown name is a quiet success", async () => {
    const { ctx, err } = context();
    expect(await runCli(["--stop", "--name", "ghost", "--repo", repo], ctx)).toBe(0);
    expect(err).toEqual([]);
  });

  test("--repo defaults to the working directory", async () => {
    const watchDir = join(repo, ".git", "poteto-watch");
    mkdirSync(watchDir, { recursive: true });
    writeFileSync(join(watchDir, "cwd.pid"), "999999\n");
    const { ctx } = context();
    expect(await runCli(["--stop", "--name", "cwd"], ctx)).toBe(0);
    expect(existsSync(join(watchDir, "cwd.pid"))).toBe(false);
  });
});

describe("--check-once", () => {
  test("prints the worker state and exits 0", async () => {
    const tern = fakeTern({ meta: LIVE, screen: fixture("screen-asking.txt") });
    const { ctx, out } = context({ tern, session: { jsonlState: () => "idle_finished", mainJsonlHasTag: () => false } });
    expect(await runCli(["--check-once", "--worker-pane", "12", "--worktree", "/w", "--started-at", "100"], ctx)).toBe(0);
    expect(out.join("")).toBe("waiting_for_answer\n");
  });

  test("a vanished pane prints exited", async () => {
    const tern = fakeTern({ meta: { ...LIVE, status: "missing" } });
    const { ctx, out } = context({ tern, session: { jsonlState: () => "unknown", mainJsonlHasTag: () => false } });
    expect(await runCli(["--check-once", "--worker-pane", "99"], ctx)).toBe(0);
    expect(out.join("")).toBe("exited\n");
  });

  test("without --started-at the launch time is now, so the startup grace applies", async () => {
    const tern = fakeTern({ meta: LIVE, screen: fixture("screen-done.txt") });
    const { ctx, out } = context({ tern, session: { jsonlState: () => "unknown", mainJsonlHasTag: () => false } });
    await runCli(["--check-once", "--worker-pane", "12"], ctx);
    expect(out.join("")).toBe("running\n");
  });
});

describe("--detach", () => {
  /** A fake child that, like the real one, writes its own pid file once it has started. */
  const registering = (pid: number, received?: { cfg?: WatchConfig; opts?: { entry: string; logFile: string; ternBin: string } }) =>
    ((cfg: WatchConfig, opts: { entry: string; logFile: string; ternBin: string }) => {
      if (received) {
        received.cfg = cfg;
        received.opts = opts;
      }
      writeFileSync(opts.logFile.replace(/\.log$/, ".pid"), `${pid}\n`);
      return pid;
    }) as CliContext["spawnDetached"];

  test("waits for the child's pid file, then prints WATCH_PID and WATCH_LOG", async () => {
    const received: { cfg?: WatchConfig; opts?: { entry: string; logFile: string; ternBin: string } } = {};
    const { ctx, out } = context({ spawnDetached: registering(4242, received) });
    const code = await runCli(
      ["--detach", "--name", "demo", "--worker-pane", "12", "--main-pane", "10", "--worktree", "/w/demo", "--started-at", "77"],
      ctx,
    );
    expect(code).toBe(0);
    const logFile = join(repo, ".git", "poteto-watch", "demo.log");
    expect(out.join("")).toBe(`WATCH_PID=4242\nWATCH_LOG=${logFile}\n`);
    expect(received.cfg).toMatchObject({ name: "demo", workerPane: "12", mainPane: "10", worktree: "/w/demo", startedAt: 77, repo });
    expect(received.opts).toMatchObject({ entry: "/entry/watch-worktree.ts", logFile, ternBin: "/bin/tern" });
  });

  test("the parent never writes the pid file itself", async () => {
    const { ctx, out } = context({
      spawnDetached: () => 4244, // the child "exits" at once without registering
      handshake: { isAlive: () => false },
    });
    expect(await runCli(["--detach", "--name", "gone", "--worker-pane", "1", "--main-pane", "2", "--worktree", "/w"], ctx)).toBe(0);
    expect(out.join("")).toContain("WATCH_PID=4244");
    expect(existsSync(join(repo, ".git", "poteto-watch", "gone.pid"))).toBe(false);
  });

  test("a child that never registers is terminated and the start fails with exit 1", async () => {
    const stuck = Bun.spawn(["/bin/sleep", "60"], { stdout: "ignore", stderr: "ignore" });
    const { ctx, out, err } = context({ spawnDetached: () => stuck.pid, handshake: { timeoutMs: 100, pollMs: 10 } });
    expect(await runCli(["--detach", "--name", "slow", "--worker-pane", "1", "--main-pane", "2", "--worktree", "/w"], ctx)).toBe(1);
    await stuck.exited;
    expect(isAlive(stuck.pid)).toBe(false);
    expect(out).toEqual([]);
    expect(err.join("")).toContain("did not register its pid file in time");
  });

  test("replaces a running watchdog of the same name first", async () => {
    const old = Bun.spawn(["/bin/sleep", "60"], { stdout: "ignore", stderr: "ignore" });
    const watchDir = join(repo, ".git", "poteto-watch");
    mkdirSync(watchDir, { recursive: true });
    writeFileSync(join(watchDir, "demo.pid"), `${old.pid}\n`);
    const { ctx } = context({ spawnDetached: registering(4243) });
    await runCli(["--detach", "--name", "demo", "--worker-pane", "12", "--main-pane", "10", "--worktree", "/w", "--repo", repo], ctx);
    await old.exited;
    expect(isAlive(old.pid)).toBe(false);
    expect(readFileSync(join(watchDir, "demo.pid"), "utf8")).toBe("4243\n");
  });

  test("a spawn failure exits 1", async () => {
    const { ctx, err } = context({
      spawnDetached: () => {
        throw new Error("boom");
      },
    });
    expect(await runCli(["--detach", "--name", "d", "--worker-pane", "1", "--main-pane", "2", "--worktree", "/w"], ctx)).toBe(1);
    expect(err.join("")).toBe("watch-worktree: boom\n");
  });
});
