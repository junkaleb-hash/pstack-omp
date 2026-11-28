// Readiness handshake between `--detach` and its child: the child owns the pid file, the parent only waits for it.
import { readFileSync } from "node:fs";
import { isAlive, parsePid } from "./watch-files";

/** ready: the child wrote its pid file. exited: the child is already gone (its log says why). timeout: neither happened in time. */
export type HandshakeResult = "ready" | "exited" | "timeout";

export interface HandshakeOptions {
  timeoutMs?: number;
  pollMs?: number;
  isAlive?: (pid: number) => boolean;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export const DEFAULT_HANDSHAKE_TIMEOUT_MS = 10_000;
const DEFAULT_POLL_MS = 20;

function pidFileNames(pidFile: string, pid: number): boolean {
  try {
    return parsePid(readFileSync(pidFile, "utf8")) === pid;
  } catch {
    return false;
  }
}

/** Wait until `pidFile` names `pid`, or `pid` is no longer running, or the timeout passes. */
export async function waitForPidFile(
  pidFile: string,
  pid: number,
  options: HandshakeOptions = {},
): Promise<HandshakeResult> {
  const alive = options.isAlive ?? isAlive;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const now = options.now ?? Date.now;
  const deadline = now() + (options.timeoutMs ?? DEFAULT_HANDSHAKE_TIMEOUT_MS);
  for (;;) {
    if (pidFileNames(pidFile, pid)) return "ready";
    if (!alive(pid)) {
      // The child may have written its pid and exited between the two checks.
      return pidFileNames(pidFile, pid) ? "ready" : "exited";
    }
    if (now() >= deadline) return "timeout";
    await sleep(options.pollMs ?? DEFAULT_POLL_MS);
  }
}
