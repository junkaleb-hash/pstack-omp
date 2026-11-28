// Tern CLI adapter: every call is a `tern` subprocess with a hard timeout and the main pane as TERN_PANE.
import { exec } from "./exec";
import { foregroundKindFromProcess, paneStateFromLs, parseInspectMeta } from "./tern-parse";
import type { TernClient } from "./types";

const QUERY_TIMEOUT_MS = 20_000;
const WAIT_SLACK_MS = 30_000;

export interface TernClientOptions {
  bin: string;
  env: Record<string, string | undefined>;
  /** Receives raw stdout+stderr of `tern send`, which the watchdog appends to its log. */
  onSendOutput?: (text: string) => void;
}

export function createTernClient(options: TernClientOptions): TernClient {
  const run = (args: string[], timeoutMs = QUERY_TIMEOUT_MS) =>
    exec([options.bin, ...args], { env: options.env, timeoutMs });

  return {
    async inspectMeta(pane) {
      const inspect = await run(["inspect", "--json"]);
      if (inspect.code === 0 && inspect.stdout.trim() !== "") {
        const meta = parseInspectMeta(inspect.stdout, pane);
        if (meta) return meta;
      }
      const ls = await run(["ls", "--json"]);
      return { status: paneStateFromLs(ls.stdout, pane), working: "unknown", sessionFile: "" };
    },

    async foregroundKind(pane) {
      const result = await run(["process", pane, "--json"]);
      return foregroundKindFromProcess(result.stdout);
    },

    async capture(pane) {
      const result = await run(["capture", pane, "--surfaces"]);
      return result.code === 0 ? result.stdout : null;
    },

    async send(pane, mode, text) {
      const args = mode === "paste" ? ["send", pane, "paste", text] : ["send", pane, "keys", text];
      const result = await run(args);
      options.onSendOutput?.(result.stdout + result.stderr);
    },

    async waitExit(pane, timeoutSec) {
      const result = await run(
        ["wait", pane, "--until", "exit", "--timeout", String(timeoutSec)],
        timeoutSec * 1000 + WAIT_SLACK_MS,
      );
      return result.code;
    },
  };
}
