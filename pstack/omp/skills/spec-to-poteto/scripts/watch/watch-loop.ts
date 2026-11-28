// The polling state machine: poll the worker, confirm N identical non-running observations,
// settle, re-check once, then wake the main pane.
import type { TernClient, WatchConfig, WorkerState } from "./types";

export interface LoopDeps {
  tern: Pick<TernClient, "inspectMeta" | "waitExit">;
  /** One classification of the worker pane. */
  checkWorker(): Promise<WorkerState>;
  /** Deliver the wake-up for `state`; the loop ends afterwards either way. */
  sendWakeup(state: WorkerState): Promise<boolean>;
  sleep(seconds: number): Promise<void>;
  log(message: string): void;
}

export type LoopConfig = Pick<
  WatchConfig,
  "name" | "workerPane" | "mainPane" | "worktree" | "pollSec" | "confirmNeeded" | "settleSec"
>;

/** `tern wait` exit code for "timed out", i.e. the worker is still alive. */
const WAIT_TIMED_OUT = 124;

export async function runWatchLoop(deps: LoopDeps, cfg: LoopConfig, pid: number): Promise<void> {
  const { log } = deps;
  log(
    `Watchdog started (pid=${pid}, name=${cfg.name}, worker=${cfg.workerPane}, main=${cfg.mainPane}, worktree=${cfg.worktree}, poll=${cfg.pollSec}s, confirm=${cfg.confirmNeeded}, settle=${cfg.settleSec}s)`,
  );

  let confirmState: WorkerState | "" = "";
  let confirmHits = 0;

  for (;;) {
    const main = await deps.tern.inspectMeta(cfg.mainPane);
    if (main.status !== "live") {
      log(`Main pane ${cfg.mainPane} is no longer live (${main.status}); exiting.`);
      break;
    }

    // The wait doubles as the poll sleep. Anything but a timeout means the worker program ended.
    const waitCode = await deps.tern.waitExit(cfg.workerPane, cfg.pollSec);
    let state = await deps.checkWorker();
    if (waitCode !== WAIT_TIMED_OUT && state === "running") state = "exited";

    if (state === "running") {
      confirmState = "";
      confirmHits = 0;
      continue;
    }

    if (state === confirmState) {
      confirmHits += 1;
    } else {
      confirmState = state;
      confirmHits = 1;
    }
    log(`Observed non-running state=${state} (hits=${confirmHits}/${cfg.confirmNeeded})`);

    if (state === "exited" || confirmHits >= cfg.confirmNeeded) {
      if (cfg.settleSec > 0) await deps.sleep(cfg.settleSec);
      if (state !== "exited") {
        const recheck = await deps.checkWorker();
        if (recheck === "running") {
          log("Worker resumed running during settle window; continuing watch.");
          confirmState = "";
          confirmHits = 0;
          continue;
        }
        state = recheck;
      }
      await deps.sendWakeup(state);
      break;
    }
  }

  log("Watchdog exited.");
}
