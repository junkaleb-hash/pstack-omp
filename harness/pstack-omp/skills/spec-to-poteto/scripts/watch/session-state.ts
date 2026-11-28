// Classify the tail of an OMP session jsonl: is the agent running, asking, or idle?
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import type { JsonlState } from "./types";

/** Record types that say nothing about whether a turn is in flight. */
const IGNORED_TYPES = new Set([
  "model_usage",
  "title",
  "label",
  "session",
  "thinking_level_change",
  "model_change",
  "branch_summary",
  "compaction",
]);

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Walk lines newest-first and decide from the first record that carries a signal. */
export function classifyLines(lines: string[]): JsonlState {
  for (let i = lines.length - 1; i >= 0; i--) {
    let obj: unknown;
    try {
      obj = JSON.parse(lines[i]);
    } catch {
      continue;
    }
    if (!isObject(obj)) continue;
    const type = obj.type;
    if (typeof type === "string" && IGNORED_TYPES.has(type)) continue;

    if (type === "custom") {
      if (obj.customType === "session_exit") return "exited_to_shell";
      if (obj.customType === "tool_execution_start") {
        const toolName = isObject(obj.data) ? obj.data.toolName : undefined;
        return toolName === "ask" ? "waiting_for_answer" : "running";
      }
      continue;
    }
    if (type === "custom_message") return "running";
    if (type === "message") {
      const message = isObject(obj.message) ? obj.message : {};
      const role = message.role;
      if (role === "assistant") {
        const stopReason = message.stopReason;
        const content = message.content;
        const hasToolCall =
          Array.isArray(content) && content.some((c) => isObject(c) && c.type === "toolCall");
        if (stopReason === "toolUse" || hasToolCall) return "running";
        if (stopReason === "error" || stopReason === "aborted") return "idle_error";
        return "idle_finished";
      }
      if (role === "user" || role === "toolResult") return "running";
    }
  }
  return "unknown";
}

const INITIAL_CHUNK = 65536;

/** Read the tail progressively (x4) so single records larger than 64 KiB are never dropped. */
export function readSessionState(file: string): JsonlState {
  let fd: number;
  try {
    fd = openSync(file, "r");
  } catch {
    return "unknown";
  }
  try {
    const size = fstatSync(fd).size;
    if (size === 0) return "unknown";
    let chunk = INITIAL_CHUNK;
    for (;;) {
      const readLen = Math.min(size, chunk);
      const buffer = Buffer.alloc(readLen);
      readSync(fd, buffer, 0, readLen, size - readLen);
      let lines = buffer.toString("utf8").split(/\r?\n/).filter((line) => line.trim() !== "");
      // The first line of a partial read is probably cut in half.
      if (readLen < size && lines.length > 0) lines = lines.slice(1);
      const state = classifyLines(lines);
      if (state !== "unknown" || readLen >= size) return state;
      chunk *= 4;
    }
  } catch {
    return "unknown";
  } finally {
    closeSync(fd);
  }
}
