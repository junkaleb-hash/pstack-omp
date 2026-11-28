// pid/log files of a watchdog (`<git-common-dir>/poteto-watch/<name>.{pid,log}`), stop and log helpers.
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const FALLBACK_WATCH_DIR = "/tmp/poteto-watch";

function git(baseDir: string, args: string[]): string | null {
  try {
    const result = Bun.spawnSync(["git", "-C", baseDir, ...args], { stdin: "ignore", stdout: "pipe", stderr: "ignore" });
    if (result.exitCode !== 0) return null;
    return result.stdout.toString().replace(/\n+$/, "");
  } catch {
    return null;
  }
}

/** Where pid and log files live: next to the repository's git common dir, else /tmp. */
export function resolveWatchDir(baseDir: string): string {
  const absolute = git(baseDir, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (absolute) return join(absolute, "poteto-watch");
  const relative = git(baseDir, ["rev-parse", "--git-common-dir"]);
  if (relative) return join(resolve(baseDir, relative), "poteto-watch");
  return FALLBACK_WATCH_DIR;
}

export interface WatchPaths {
  dir: string;
  pidFile: string;
  logFile: string;
}

export function watchPaths(baseDir: string, name: string): WatchPaths {
  const dir = resolveWatchDir(baseDir);
  return { dir, pidFile: join(dir, `${name}.pid`), logFile: join(dir, `${name}.log`) };
}

export function ensureWatchDir(dir: string): void {
  mkdirSync(dir, { recursive: true });
}

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `[YYYY-MM-DD HH:MM:SS] message` in local time. */
export function formatLogLine(date: Date, message: string): string {
  const day = `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
  const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
  return `[${day} ${time}] ${message}\n`;
}

export function createFileLogger(logFile: string, now: () => Date = () => new Date()): (message: string) => void {
  return (message) => appendFileSync(logFile, formatLogLine(now(), message));
}

export function appendRaw(logFile: string, text: string): void {
  if (text) appendFileSync(logFile, text);
}

/** pid file content → pid; anything but a plain integer above 1 is not a pid we may signal. */
export function parsePid(content: string): number | null {
  const text = content.trim();
  if (!/^\d+$/.test(text)) return null;
  const pid = Number(text);
  return pid > 1 ? pid : null;
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === "EPERM";
  }
}

function signal(pid: number, sig: NodeJS.Signals): void {
  try {
    process.kill(pid, sig);
  } catch {
    // Already gone.
  }
}

function pkillChildren(pid: number, sig: "TERM" | "KILL"): void {
  try {
    Bun.spawnSync(["pkill", `-${sig}`, "-P", String(pid)], { stdin: "ignore", stdout: "ignore", stderr: "ignore" });
  } catch {
    // pkill missing: the parent signal below still ends the watchdog.
  }
}

export interface StopOptions {
  /** A pid file naming this pid is the caller's own and is left running. */
  selfPid?: number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Stop the watchdog a pid file names (new Bun or old Bash one: both write their own pid) and remove the file.
 * SIGTERM the children, then the process; after 2 seconds SIGKILL both.
 */
export async function stopExisting(pidFile: string, options: StopOptions = {}): Promise<void> {
  if (!existsSync(pidFile)) return;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  let content = "";
  try {
    content = readFileSync(pidFile, "utf8");
  } catch {
    content = "";
  }
  const pid = parsePid(content);
  if (pid !== null && pid !== (options.selfPid ?? process.pid) && isAlive(pid)) {
    pkillChildren(pid, "TERM");
    signal(pid, "SIGTERM");
    for (let waited = 0; waited < 20 && isAlive(pid); waited++) await sleep(100);
    if (isAlive(pid)) {
      pkillChildren(pid, "KILL");
      signal(pid, "SIGKILL");
    }
  }
  rmSync(pidFile, { force: true });
}

export function writePidFile(pidFile: string, pid: number): void {
  writeFileSync(pidFile, `${pid}\n`);
}

/** Remove the pid file only when it still names `pid`. */
export function removePidFileIfOwned(pidFile: string, pid: number): void {
  try {
    if (parsePid(readFileSync(pidFile, "utf8")) === pid) rmSync(pidFile, { force: true });
  } catch {
    // No pid file.
  }
}
