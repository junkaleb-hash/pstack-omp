// Deliver the wake-up message to the main pane: wait until it is ready, paste, press enter, confirm.
import { isBusy, postFooterTail, screenContainsTag } from "./screen";
import type { MainReadiness } from "./main-ready";
import { composeWakeup } from "./wakeup-message";
import type { SessionReader, TernClient, WatchConfig, WorkerState } from "./types";

export interface WakeupDeps {
  tern: Pick<TernClient, "inspectMeta" | "capture" | "send">;
  session: Pick<SessionReader, "mainJsonlHasTag">;
  mainReady(): Promise<MainReadiness>;
  sleep(seconds: number): Promise<void>;
  log(message: string): void;
}

export type WakeupConfig = Pick<
  WatchConfig,
  "name" | "workerPane" | "mainPane" | "mainJsonl" | "repo" | "mainWaitMax" | "mainWaitStep" | "allowNonOmpMain"
> & {
  /** Directory used to find main-pane sessions when `repo` is empty (the old `${REPO:-$PWD}`). */
  fallbackRepoDir: string;
};

const MAX_ATTEMPTS = 3;
const CONFIRM_CHECKS = 8;

/** Returns true once the main pane is confirmed to have received the message. */
export async function sendWakeup(
  deps: WakeupDeps,
  cfg: WakeupConfig,
  state: WorkerState,
  tag: string,
): Promise<boolean> {
  const { tern, session, log } = deps;
  const message = composeWakeup(state, cfg.name, cfg.workerPane, tag);

  let waitTries = 0;
  for (;;) {
    const ready = await deps.mainReady();
    if (ready.ready) break;
    if (ready.kind === "gone") {
      log(`Main pane ${cfg.mainPane} no longer exists; skipping send.`);
      return false;
    }
    if (ready.kind === "shell") {
      log(`Main pane ${cfg.mainPane} is at a plain shell (OMP exited); skipping send to avoid executing text in shell.`);
      return false;
    }
    waitTries += 1;
    if (waitTries === 1 || waitTries % 10 === 0) {
      log(`Waiting for main pane ${cfg.mainPane} to become ready (try=${waitTries}/${cfg.mainWaitMax}, reason=${ready.reason || "busy"}).`);
    }
    if (waitTries >= cfg.mainWaitMax) {
      log(`Main pane stayed busy/prompting for ${cfg.mainWaitMax} checks (last reason=${ready.reason || "busy"}); skipping send.`);
      return false;
    }
    await deps.sleep(cfg.mainWaitStep);
  }

  const repoDir = cfg.repo || cfg.fallbackRepoDir;
  let textSent = false;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    log(`Sending wake-up to main pane ${cfg.mainPane} (state=${state}, attempt=${attempt}, tag=${tag}, text_sent=${textSent ? 1 : 0})`);
    if (!textSent) {
      // Bracketed paste so a leading /skill: command does not trigger autocomplete.
      await tern.send(cfg.mainPane, "paste", message);
      await deps.sleep(0.5);
    }
    await tern.send(cfg.mainPane, "keys", "enter");

    for (let check = 0; check < CONFIRM_CHECKS; check++) {
      await deps.sleep(0.5);
      if (cfg.allowNonOmpMain) {
        const screen = (await tern.capture(cfg.mainPane)) ?? "";
        if (screenContainsTag(screen, tag)) {
          log(`Confirmed wake-up delivered to non-OMP main pane ${cfg.mainPane} (tag matched).`);
          return true;
        }
        continue;
      }
      const after = await tern.inspectMeta(cfg.mainPane);
      if (session.mainJsonlHasTag(after.sessionFile || cfg.mainJsonl, repoDir, tag)) {
        log(`Confirmed wake-up recorded in main pane session jsonl (${tag}).`);
        return true;
      }
      if (after.working === "true") {
        log(`Confirmed wake-up accepted by main pane ${cfg.mainPane} (tern working=true).`);
        return true;
      }
      if (after.working === "unknown") {
        const screen = (await tern.capture(cfg.mainPane)) ?? "";
        if (isBusy(postFooterTail(screen, 4))) {
          log(`Confirmed wake-up accepted by main pane ${cfg.mainPane} (main pane active).`);
          return true;
        }
      }
    }

    // Not confirmed: remember whether the text already landed so a retry only presses enter.
    const screen = (await tern.capture(cfg.mainPane)) ?? "";
    if (screenContainsTag(screen, tag)) textSent = true;
    await deps.sleep(1);
  }

  log("Failed to confirm wake-up message after 3 attempts.");
  return false;
}
