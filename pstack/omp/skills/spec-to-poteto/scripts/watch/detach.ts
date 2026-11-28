// Start the watchdog as a detached Bun child (new session, stdio appended to the log file).
import { spawn } from "node:child_process";
import { closeSync, openSync } from "node:fs";
import type { WatchConfig } from "./types";

/** Arguments for the child run: the same flags as the CLI, without --detach. */
export function buildChildArgv(entry: string, cfg: WatchConfig): string[] {
  const argv = [
    entry,
    "--name", cfg.name,
    "--worker-pane", cfg.workerPane,
    "--main-pane", cfg.mainPane,
    "--worktree", cfg.worktree,
    "--repo", cfg.repo,
    "--poll", String(cfg.pollSec),
    "--confirm", String(cfg.confirmNeeded),
    "--settle", String(cfg.settleSec),
    "--main-wait-max", String(cfg.mainWaitMax),
    "--main-wait-step", String(cfg.mainWaitStep),
    "--started-at", String(cfg.startedAt),
    "--startup-grace", String(cfg.startupGraceSec),
  ];
  if (cfg.mainJsonl) argv.push("--main-jsonl", cfg.mainJsonl);
  return argv;
}

export interface DetachOptions {
  execPath: string;
  entry: string;
  logFile: string;
  ternBin: string;
  env: Record<string, string | undefined>;
}

/** Spawn the detached watchdog and return its pid. */
export function spawnDetached(cfg: WatchConfig, options: DetachOptions): number {
  const logFd = openSync(options.logFile, "a");
  try {
    const child = spawn(options.execPath, buildChildArgv(options.entry, cfg), {
      detached: true,
      stdio: ["ignore", logFd, logFd],
      env: { ...options.env, TERN_PANE: cfg.mainPane, TERN_BIN: options.ternBin },
    });
    child.unref();
    if (child.pid === undefined) throw new Error("failed to spawn the detached watchdog");
    return child.pid;
  } finally {
    closeSync(logFd);
  }
}
