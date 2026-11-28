// Find the OMP session jsonl that belongs to a worker pane.
import { closeSync, openSync, readdirSync, readSync, statSync } from "node:fs";
import { join } from "node:path";
import { encodeDir, isDirectory, isFile, mtimeSec, newestJsonlIn, realpathOr, sessionRoots } from "./session-paths";

const HEAD_BYTES = 1024 * 1024;

/** First `count` lines of a file (as text, undecodable bytes replaced). */
function readHeadLines(file: string, count: number): string[] {
  const fd = openSync(file, "r");
  try {
    const buffer = Buffer.alloc(HEAD_BYTES);
    const read = readSync(fd, buffer, 0, HEAD_BYTES, 0);
    return buffer.subarray(0, read).toString("utf8").split("\n").slice(0, count);
  } finally {
    closeSync(fd);
  }
}

/** Does this jsonl's `session` header record `cwd` equal to `worktreeReal`? */
function sessionCwdMatches(file: string, worktreeReal: string): boolean {
  try {
    for (const line of readHeadLines(file, 6)) {
      if (line === "") break;
      const obj = JSON.parse(line) as { type?: unknown; cwd?: unknown };
      if (obj?.type === "session") {
        const cwd = typeof obj.cwd === "string" ? obj.cwd : "";
        return cwd !== "" && realpathOr(cwd) === worktreeReal;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export interface LocateInput {
  sessionFile: string;
  worktree: string;
  startedAt: number;
  home: string;
}

/**
 * The worker's session file: the one Tern reported when it exists, else the newest jsonl
 * (modified since the launch) in the per-worktree session folder of any profile, else a scan of
 * recently modified session folders whose header cwd is the worktree.
 */
export function locateWorkerSession(input: LocateInput): string | null {
  const { sessionFile, worktree, startedAt, home } = input;
  if (sessionFile && isFile(sessionFile)) return sessionFile;
  if (!worktree) return null;

  const realHome = realpathOr(home);
  const roots = sessionRoots(home);
  const worktreeReal = realpathOr(worktree);

  const dirs: string[] = [];
  for (const root of roots) {
    for (const p of [worktreeReal, worktree]) {
      const dir = join(root, encodeDir(p, realHome));
      if (!dirs.includes(dir) && isDirectory(dir)) dirs.push(dir);
    }
  }
  let latest: string | null = null;
  let bestMtime = -1;
  for (const dir of dirs) {
    const candidate = newestJsonlIn(dir, startedAt - 5);
    if (!candidate) continue;
    const mtime = mtimeSec(candidate);
    if (mtime !== null && mtime > bestMtime) {
      bestMtime = mtime;
      latest = candidate;
    }
  }
  if (latest) return latest;

  // Fallback: the folder encoding may differ, so look at recently touched folders.
  const recent: Array<[number, string]> = [];
  for (const root of roots) {
    let names: string[] = [];
    try {
      names = readdirSync(root);
    } catch {
      continue;
    }
    for (const name of names) {
      const dir = join(root, name);
      try {
        const st = statSync(dir);
        if (st.isDirectory() && st.mtimeMs / 1000 >= startedAt - 15) recent.push([st.mtimeMs, dir]);
      } catch {
        // Entry vanished.
      }
    }
  }
  recent.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? 1 : -1) : b[0] - a[0]));
  for (const [, dir] of recent.slice(0, 25)) {
    const candidate = newestJsonlIn(dir, startedAt - 5);
    if (candidate && sessionCwdMatches(candidate, worktreeReal)) return candidate;
  }
  return null;
}
