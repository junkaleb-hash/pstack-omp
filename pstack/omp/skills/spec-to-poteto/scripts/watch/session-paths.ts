// OMP session directory discovery and the path encoding OMP uses for per-cwd session folders.
import { existsSync, readdirSync, realpathSync, statSync } from "node:fs";
import { join, resolve } from "node:path";

/** Python-style realpath: resolves what exists, never throws. */
export function realpathOr(path: string): string {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

export function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

export function isFile(path: string): boolean {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

/** Session roots: the default agent dir first, then every profile's `agent/sessions` (sorted). */
export function sessionRoots(home: string): string[] {
  const roots: string[] = [];
  const defaultRoot = join(home, ".omp", "agent", "sessions");
  if (isDirectory(defaultRoot)) roots.push(defaultRoot);
  const profilesDir = join(home, ".omp", "profiles");
  if (existsSync(profilesDir)) {
    let names: string[] = [];
    try {
      names = readdirSync(profilesDir).sort();
    } catch {
      names = [];
    }
    for (const profile of names) {
      const candidate = join(profilesDir, profile, "agent", "sessions");
      if (isDirectory(candidate) && !roots.includes(candidate)) roots.push(candidate);
    }
  }
  return roots;
}

/** Folder name OMP uses for sessions started in `path` (`realHome` is the resolved home directory). */
export function encodeDir(path: string, realHome: string): string {
  const p = path.replace(/\/+$/, "");
  if (!p) return "----";
  if (p === realHome) return "-";
  if (p.startsWith(`${realHome}/`)) return p.slice(realHome.length).replaceAll("/", "-");
  return `--${p.replace(/^\/+/, "").replaceAll("/", "-")}--`;
}

export function mtimeSec(path: string): number | null {
  try {
    return statSync(path).mtimeMs / 1000;
  } catch {
    return null;
  }
}

/** Newest `*.jsonl` in `dir` whose mtime is at least `minMtime`. */
export function newestJsonlIn(dir: string, minMtime: number): string | null {
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return null;
  }
  let best: string | null = null;
  let bestMtime = -Infinity;
  for (const name of names) {
    if (!name.endsWith(".jsonl") || name.startsWith(".")) continue;
    const file = join(dir, name);
    const mtime = mtimeSec(file);
    if (mtime === null || mtime < minMtime) continue;
    if (mtime > bestMtime) {
      best = file;
      bestMtime = mtime;
    }
  }
  return best;
}
