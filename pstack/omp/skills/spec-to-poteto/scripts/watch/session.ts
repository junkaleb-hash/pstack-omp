// SessionReader backed by the real filesystem under a given home directory.
import { locateWorkerSession } from "./session-locate";
import { mainJsonlHasTag } from "./session-tag";
import { readSessionState } from "./session-state";
import type { SessionReader } from "./types";

export function createSessionReader(home: string): SessionReader {
  return {
    jsonlState(sessionFile, worktree, startedAt) {
      if (!sessionFile && !worktree) return "unknown";
      const file = locateWorkerSession({ sessionFile, worktree, startedAt, home });
      return file ? readSessionState(file) : "unknown";
    },
    mainJsonlHasTag(sessionFile, repoDir, tag) {
      return mainJsonlHasTag(sessionFile, repoDir, tag, home);
    },
  };
}
