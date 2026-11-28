// CLI dispatch: --stop, --check-once, --detach, or the foreground watchdog run.
import { homedir } from "node:os";
import { parseArgs, USAGE, type ParsedArgs } from "./args";
import { spawnDetached } from "./detach";
import { waitForPidFile, type HandshakeOptions } from "./detach-handshake";
import { createSessionReader } from "./session";
import { createTernClient } from "./tern";
import type { SessionReader, TernClient, WatchConfig } from "./types";
import { ensureWatchDir, stopExisting, watchPaths } from "./watch-files";
import { runWatchdog, workerStateInput } from "./watchdog";
import { checkWorkerState } from "./worker-state";

export interface CliContext {
  env: Record<string, string | undefined>;
  cwd: string;
  home: string;
  /** Absolute path of the entry script (re-run by --detach). */
  entryPath: string;
  execPath: string;
  stdout(text: string): void;
  stderr(text: string): void;
  /** Absolute path of `tern`, or null when it is not in PATH. */
  findTern(): string | null;
  nowSec(): number;
  /** Test seams; real implementations by default. */
  tern?: TernClient;
  session?: SessionReader;
  spawnDetached?: typeof spawnDetached;
  handshake?: HandshakeOptions;
}

export function defaultContext(entryPath: string): CliContext {
  return {
    env: process.env,
    cwd: process.cwd(),
    home: homedir(),
    entryPath,
    execPath: process.execPath,
    stdout: (text) => process.stdout.write(text),
    stderr: (text) => process.stderr.write(text),
    findTern: () => Bun.which("tern"),
    nowSec: () => Math.floor(Date.now() / 1000),
  };
}

function toConfig(args: ParsedArgs, startedAt: number, env: CliContext["env"]): WatchConfig {
  return {
    name: args.name,
    workerPane: args.workerPane,
    mainPane: args.mainPane,
    mainJsonl: args.mainJsonl,
    worktree: args.worktree,
    repo: args.repo,
    pollSec: args.pollSec,
    confirmNeeded: args.confirmNeeded,
    settleSec: args.settleSec,
    startedAt,
    mainWaitMax: args.mainWaitMax,
    mainWaitStep: args.mainWaitStep,
    startupGraceSec: args.startupGraceSec,
    allowNonOmpMain: env.POTETO_WATCH_ALLOW_NON_OMP_MAIN === "1",
  };
}

/** Returns the process exit code. */
export async function runCli(argv: string[], ctx: CliContext): Promise<number> {
  const parsed = parseArgs(argv, ctx.env);
  if (!parsed.ok) {
    ctx.stderr(`${parsed.message}\n`);
    return parsed.exitCode;
  }
  const args = parsed.args;
  if (args.action === "help") {
    ctx.stdout(USAGE);
    return 0;
  }
  const baseDir = args.repo || ctx.cwd;

  if (args.action === "stop") {
    if (!args.name) {
      ctx.stderr("watch-worktree: --stop requires --name\n");
      return 2;
    }
    await stopExisting(watchPaths(baseDir, args.name).pidFile);
    return 0;
  }

  const ternBin = ctx.env.TERN_BIN || ctx.findTern();
  if (!ternBin) {
    ctx.stderr("watch-worktree: tern not found in PATH\n");
    return 1;
  }
  if (!args.workerPane) {
    ctx.stderr("watch-worktree: --worker-pane is required\n");
    return 2;
  }
  const cfg = toConfig(args, args.startedAt ?? ctx.nowSec(), ctx.env);

  if (args.action === "check-once") {
    const tern =
      ctx.tern ??
      createTernClient({ bin: ternBin, env: { ...ctx.env, TERN_PANE: cfg.mainPane || cfg.workerPane } });
    const session = ctx.session ?? createSessionReader(ctx.home);
    ctx.stdout(`${await checkWorkerState({ tern, session, nowSec: ctx.nowSec }, workerStateInput(cfg))}\n`);
    return 0;
  }

  if (!cfg.name || !cfg.mainPane || !cfg.worktree) {
    ctx.stderr("watch-worktree: --name, --worker-pane, --main-pane, and --worktree are required\n");
    return 2;
  }

  const paths = watchPaths(baseDir, cfg.name);
  ensureWatchDir(paths.dir);

  if (args.detach) {
    await stopExisting(paths.pidFile);
    const detach = ctx.spawnDetached ?? spawnDetached;
    let pid: number;
    try {
      pid = detach({ ...cfg, repo: baseDir }, {
        execPath: ctx.execPath,
        entry: ctx.entryPath,
        logFile: paths.logFile,
        ternBin,
        env: ctx.env,
      });
    } catch (error) {
      ctx.stderr(`watch-worktree: ${error instanceof Error ? error.message : String(error)}\n`);
      return 1;
    }
    // The child owns the pid file; wait until it has written it (or has already exited) so that a
    // --stop issued right after this returns always finds the watchdog.
    const handshake = await waitForPidFile(paths.pidFile, pid, ctx.handshake);
    if (handshake === "timeout") {
      try {
        process.kill(pid, "SIGTERM");
      } catch {
        // Already gone.
      }
      ctx.stderr(`watch-worktree: watchdog (pid ${pid}) did not register its pid file in time; see ${paths.logFile}\n`);
      return 1;
    }
    ctx.stdout(`WATCH_PID=${pid}\nWATCH_LOG=${paths.logFile}\n`);
    return 0;
  }

  await runWatchdog({
    cfg,
    ternBin,
    env: ctx.env,
    cwd: ctx.cwd,
    home: ctx.home,
    pidFile: paths.pidFile,
    logFile: paths.logFile,
    nowSec: ctx.nowSec,
    tern: ctx.tern,
    session: ctx.session,
  });
  return 0;
}
