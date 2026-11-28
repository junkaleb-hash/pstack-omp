// Duplicate-wakeup check: is a wake-up tag already recorded in the main pane's session?
import { closeSync, fstatSync, openSync, readdirSync, readSync } from "node:fs";
import { join } from "node:path";
import { encodeDir, isDirectory, isFile, mtimeSec, realpathOr, sessionRoots } from "./session-paths";

const TAIL_BYTES = 262144;
const NEWEST_SESSIONS = 5;

/** Does the last 256 KiB of the file contain `tag`? */
export function fileHasTag(file: string, tag: string): boolean {
  let fd: number;
  try {
    fd = openSync(file, "r");
  } catch {
    return false;
  }
  try {
    const size = fstatSync(fd).size;
    const len = Math.min(size, TAIL_BYTES);
    const buffer = Buffer.alloc(len);
    readSync(fd, buffer, 0, len, size - len);
    return buffer.toString("utf8").includes(tag);
  } catch {
    return false;
  } finally {
    closeSync(fd);
  }
}

/**
 * The explicit session file first; otherwise the 5 newest session jsonl files of the repo's
 * session folders (every profile) are searched.
 */
export function mainJsonlHasTag(sessionFile: string, repoDir: string, tag: string, home: string): boolean {
  if (!sessionFile && !repoDir) return false;
  if (sessionFile && isFile(sessionFile) && fileHasTag(sessionFile, tag)) return true;
  if (!repoDir) return false;

  const realHome = realpathOr(home);
  const repoReal = realpathOr(repoDir);
  const seen = new Set<string>();
  const candidates: Array<[number, string]> = [];
  for (const root of sessionRoots(home)) {
    for (const p of [repoReal, repoDir]) {
      const dir = join(root, encodeDir(p, realHome));
      if (!isDirectory(dir)) continue;
      let names: string[] = [];
      try {
        names = readdirSync(dir);
      } catch {
        continue;
      }
      for (const name of names) {
        if (!name.endsWith(".jsonl") || name.startsWith(".")) continue;
        const file = join(dir, name);
        if (seen.has(file)) continue;
        seen.add(file);
        const mtime = mtimeSec(file);
        if (mtime !== null) candidates.push([mtime, file]);
      }
    }
  }
  candidates.sort((a, b) => (a[0] === b[0] ? (a[1] < b[1] ? 1 : -1) : b[0] - a[0]));
  return candidates.slice(0, NEWEST_SESSIONS).some(([, file]) => fileHasTag(file, tag));
}
