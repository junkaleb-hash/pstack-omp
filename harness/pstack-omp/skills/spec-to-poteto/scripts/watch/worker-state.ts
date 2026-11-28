// Worker-state classifier: combines Tern pane meta, the foreground process, the session jsonl and the screen.
import { hasTurnFooter, isAsking, isBusy, postFooterTail } from "./screen";
import type { ForegroundKind, SessionReader, TernClient, WorkerState } from "./types";

export interface WorkerStateDeps {
  tern: Pick<TernClient, "inspectMeta" | "foregroundKind" | "capture">;
  session: Pick<SessionReader, "jsonlState">;
  /** Current epoch seconds. */
  nowSec(): number;
}

export interface WorkerStateInput {
  workerPane: string;
  worktree: string;
  startedAt: number;
  startupGraceSec: number;
}

/** Seconds after launch before the foreground process may prove OMP exited to a shell. */
const FOREGROUND_CHECK_AFTER_SEC = 10;

export async function checkWorkerState(deps: WorkerStateDeps, input: WorkerStateInput): Promise<WorkerState> {
  const { tern, session } = deps;
  const meta = await tern.inspectMeta(input.workerPane);
  if (meta.status !== "live") return "exited";

  const elapsed = deps.nowSec() - input.startedAt;
  let foreground: ForegroundKind | "" = "";
  if (elapsed >= FOREGROUND_CHECK_AFTER_SEC) {
    foreground = await tern.foregroundKind(input.workerPane);
    if (foreground === "shell") return "exited_to_shell";
  }

  // Primary signal: the session jsonl, immune to words inside completed reply prose.
  const jsonl = session.jsonlState(meta.sessionFile, input.worktree, input.startedAt);
  switch (jsonl) {
    case "waiting_for_answer":
    case "running":
      return jsonl;
    case "exited_to_shell": {
      if (foreground === "") foreground = await tern.foregroundKind(input.workerPane);
      if (foreground === "omp") {
        // A resumed OMP session whose previous turn ended with session_exit.
        return meta.working === "true" ? "running" : "idle_finished";
      }
      return "exited_to_shell";
    }
    case "idle_finished":
    case "idle_error": {
      if (meta.working === "true") return "running";
      const screen = await tern.capture(input.workerPane);
      if (screen !== null) {
        const tail = postFooterTail(screen, 4);
        if (isAsking(tail)) return "waiting_for_answer";
        if (isBusy(tail)) return "running";
      }
      return jsonl;
    }
  }

  // Fallback when the jsonl is not written yet or cannot be found.
  const screen = await tern.capture(input.workerPane);
  if (screen === null) return "exited";
  const tail = postFooterTail(screen, 5);
  if (isAsking(tail)) return "waiting_for_answer";
  if (meta.working === "true") return "running";
  if (isBusy(tail)) return "running";
  if (elapsed < input.startupGraceSec) return "running";
  if (hasTurnFooter(screen)) return "idle_finished";
  return "running";
}
