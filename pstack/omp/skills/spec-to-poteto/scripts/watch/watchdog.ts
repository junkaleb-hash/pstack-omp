// Foreground watchdog run: wires real IO into the polling state machine and owns the pid file lifecycle.
import { createSessionReader } from "./session";
import { killLiveChildren } from "./exec";
import { mainPaneReady } from "./main-ready";
import { createTernClient } from "./tern";
import type { SessionReader, TernClient, WatchConfig } from "./types";
import { runWatchLoop } from "./watch-loop";
import { appendRaw, createFileLogger, removePidFileIfOwned, stopExisting, writePidFile } from "./watch-files";
import { checkWorkerState } from "./worker-state";
import { makeRunId, makeTag } from "./wakeup-message";
import { sendWakeup } from "./wakeup-send";

export interface WatchdogContext {
  cfg: WatchConfig;
  ternBin: string;
  env: Record<string, string | undefined>;
  cwd: string;
  home: string;
  pidFile: string;
  logFile: string;
  nowSec(): number;
  /** Test seams; real implementations by default. */
  tern?: TernClient;
  session?: SessionReader;
  sleep?: (seconds: number) => Promise<void>;
}

const realSleep = (seconds: number) => new Promise<void>((done) => setTimeout(done, seconds * 1000));

/** Classifier input shared by the foreground loop and `--check-once`. */
export function workerStateInput(cfg: WatchConfig) {
  return {
    workerPane: cfg.workerPane,
    worktree: cfg.worktree,
    startedAt: cfg.startedAt,
    startupGraceSec: cfg.startupGraceSec,
  };
}

export async function runWatchdog(ctx: WatchdogContext): Promise<void> {
  const { cfg } = ctx;
  const pid = process.pid;
  const log = createFileLogger(ctx.logFile);
  const sleep = ctx.sleep ?? realSleep;
  const tern =
    ctx.tern ??
    createTernClient({
      bin: ctx.ternBin,
      env: { ...ctx.env, TERN_PANE: cfg.mainPane },
      onSendOutput: (text) => appendRaw(ctx.logFile, text),
    });
  const session = ctx.session ?? createSessionReader(ctx.home);

  // A detached parent already wrote this pid; another running watchdog of the same name is replaced.
  await stopExisting(ctx.pidFile, { selfPid: pid });
  writePidFile(ctx.pidFile, pid);
  process.on("exit", () => removePidFileIfOwned(ctx.pidFile, pid));
  for (const [sig, code] of [["SIGINT", 130], ["SIGTERM", 143]] as const) {
    process.on(sig, () => {
      killLiveChildren();
      process.exit(code);
    });
  }

  const workerDeps = { tern, session, nowSec: ctx.nowSec };
  await runWatchLoop(
    {
      tern,
      checkWorker: () => checkWorkerState(workerDeps, workerStateInput(cfg)),
      sendWakeup: (state) =>
        sendWakeup(
          {
            tern,
            session,
            mainReady: () =>
              mainPaneReady(
                { tern, session },
                { mainPane: cfg.mainPane, mainJsonl: cfg.mainJsonl, allowNonOmpMain: cfg.allowNonOmpMain },
              ),
            sleep,
            log,
          },
          { ...cfg, fallbackRepoDir: ctx.cwd },
          state,
          makeTag(cfg.name, makeRunId(pid, new Date())),
        ),
      sleep,
      log,
    },
    cfg,
    pid,
  );
}
