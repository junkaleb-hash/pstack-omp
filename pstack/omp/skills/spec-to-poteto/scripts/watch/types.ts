// Shared types for the spec-to-poteto watchdog engine.

export type PaneStatus = "live" | "exited" | "missing";
export type Working = "true" | "false" | "unknown";

export interface PaneMeta {
  status: PaneStatus;
  /** Tern's own "this pane is working" flag (`tern inspect --json` panes[].working). */
  working: Working;
  /** OMP session file Tern reports for the pane, or "". */
  sessionFile: string;
}

export type ForegroundKind = "omp" | "shell" | "other" | "unknown";

/** State read from the tail of an OMP session jsonl. */
export type JsonlState =
  | "waiting_for_answer"
  | "running"
  | "exited_to_shell"
  | "idle_error"
  | "idle_finished"
  | "unknown";

/** Final verdict for a worker pane. */
export type WorkerState =
  | "exited"
  | "exited_to_shell"
  | "running"
  | "waiting_for_answer"
  | "idle_finished"
  | "idle_error";

/** Everything the watchdog needs from the `tern` CLI. */
export interface TernClient {
  /** Pane status/working/session from `tern inspect --json`, falling back to `tern ls --json`. */
  inspectMeta(pane: string): Promise<PaneMeta>;
  foregroundKind(pane: string): Promise<ForegroundKind>;
  /** Pane text (`tern capture --surfaces`), or null when the capture failed. */
  capture(pane: string): Promise<string | null>;
  send(pane: string, mode: "paste" | "keys", text: string): Promise<void>;
  /** `tern wait --until exit --timeout N`: the program's exit code, or 124 on timeout. */
  waitExit(pane: string, timeoutSec: number): Promise<number>;
}

/** Everything the watchdog needs from OMP session jsonl files on disk. */
export interface SessionReader {
  /** State of the session for a worker (explicit file, else located from the worktree). */
  jsonlState(sessionFile: string, worktree: string, startedAt: number): JsonlState;
  /** True when `tag` appears in the main pane's session (explicit file, else the repo's newest sessions). */
  mainJsonlHasTag(sessionFile: string, repoDir: string, tag: string): boolean;
}

export interface WatchConfig {
  name: string;
  workerPane: string;
  mainPane: string;
  mainJsonl: string;
  worktree: string;
  /** Raw `--repo` value; "" when not given. */
  repo: string;
  pollSec: number;
  confirmNeeded: number;
  settleSec: number;
  /** Epoch seconds the worker was launched. */
  startedAt: number;
  mainWaitMax: number;
  mainWaitStep: number;
  startupGraceSec: number;
  /** POTETO_WATCH_ALLOW_NON_OMP_MAIN=1: treat the main pane as a plain terminal. */
  allowNonOmpMain: boolean;
}
