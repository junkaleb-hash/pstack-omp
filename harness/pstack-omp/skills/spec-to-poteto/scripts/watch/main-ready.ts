// Is the main pane safe to receive a wake-up message right now?
import { isPromptingOrBusy, postFooterTail } from "./screen";
import { isFile } from "./session-paths";
import type { SessionReader, TernClient } from "./types";

export type MainReadiness =
  | { ready: true }
  | {
      ready: false;
      /** gone: pane no longer live (give up). shell: OMP exited (give up). busy: try again later. */
      kind: "gone" | "shell" | "busy";
      reason: string;
    };

export interface MainReadyDeps {
  tern: Pick<TernClient, "inspectMeta" | "foregroundKind" | "capture">;
  session: Pick<SessionReader, "jsonlState">;
}

export interface MainReadyInput {
  mainPane: string;
  mainJsonl: string;
  allowNonOmpMain: boolean;
}

export async function mainPaneReady(deps: MainReadyDeps, input: MainReadyInput): Promise<MainReadiness> {
  const { tern, session } = deps;
  const meta = await tern.inspectMeta(input.mainPane);
  if (meta.status !== "live") return { ready: false, kind: "gone", reason: `pane=${meta.status}` };

  if (!input.allowNonOmpMain) {
    if ((await tern.foregroundKind(input.mainPane)) === "shell") {
      return { ready: false, kind: "shell", reason: "foreground=shell" };
    }
    if (meta.working === "true") return { ready: false, kind: "busy", reason: "tern_working=true" };

    const jsonlPath = meta.sessionFile || input.mainJsonl;
    if (jsonlPath && isFile(jsonlPath)) {
      const state = session.jsonlState(jsonlPath, "", 0);
      if (state === "running" || state === "waiting_for_answer") {
        return { ready: false, kind: "busy", reason: `main_jsonl=${state}` };
      }
    }
  }

  const screen = (await tern.capture(input.mainPane)) ?? "";
  if (isPromptingOrBusy(postFooterTail(screen, 4))) {
    return { ready: false, kind: "busy", reason: "screen_prompt_or_busy" };
  }
  return { ready: true };
}
